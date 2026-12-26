import { randomBytes } from "node:crypto";
import { AppError } from "../errors.ts";
import {
  SCAN_MODULE_NAMES,
  SCAN_PROGRESS_STAGES,
  type BaselineState,
  type EmulatorDiscoveryResult,
  type EmulatorFileEvidence,
  type EmulatorInstallationEvidence,
  type FileIntegrityAssessment,
  type Finding,
  type ScanJob,
  type ScanModuleName,
  type ScanModuleStatus,
  type ScanProgress,
  type ScanRequest,
  type ScanWarning,
  type SecurityObservation,
  type SecurityPosture,
  type StartupEntry,
  type StartupInspection,
} from "./contracts.ts";
import { evaluateFileIntegrity } from "./analysis/integrity.ts";
import { selectRuleSet } from "./analysis/game-rule-registry.ts";
import { buildEvidenceCoverage } from "./analysis/coverage.ts";
import { isCollectorApplicable } from "./game-profiles.ts";
import {
  compareHistoricalEvidence,
  HISTORY_SNAPSHOT_LIMIT,
  type HistorySnapshot,
} from "./analysis/history.ts";
import type { ScanEventKind } from "./events.ts";
import { ScannerEngineError } from "./engine-error.ts";
import {
  createFailedEmulatorDiscovery,
  normalizeEmulatorDiscovery,
} from "./emulator-normalize.ts";
import { normalizeEmulatorFiles } from "./emulator-file-normalize.ts";
import {
  createFailedSecurityPosture,
  normalizeSecurityInspection,
} from "./security-normalize.ts";
import {
  createFailedStartupInspection,
  normalizeStartupInspection,
} from "./startup-normalize.ts";
import { assertScanTransition, isTerminalScanStatus, type ScanLifecycleStatus } from "./lifecycle.ts";
import type {
  BaselineProvider,
  EmulatorDiscoveryCollector,
  EmulatorFileCollector,
  ExecutableMetadataCollector,
  FindingRule,
  ProcessInventoryCollector,
  ScanOrchestrator,
  ScanPersistencePort,
  SecurityPostureCollector,
  StartupPersistenceCollector,
} from "./ports.ts";
import { normalizeCollection } from "./normalize.ts";

export const SCAN_INTERRUPTED_CODE = "SCAN_INTERRUPTED";
export const DEFAULT_MAX_CONCURRENT_SCANS = 1;
export const DEFAULT_MAX_QUEUED_SCANS = 5;
export const MAX_SCAN_ID_LENGTH = 64;

/**
 * Phase 3E — bounded concurrency for the executable metadata collection.
 *
 * Every unique executable needs a SHA-256 pass and an Authenticode
 * verification (a PowerShell round trip). Collecting them one after another
 * dominated the scan duration; four workers cut it substantially while the
 * evidence order and the collected values stay identical.
 */
export const EXECUTABLE_METADATA_CONCURRENCY = 4;

export type ScanOrchestratorOptions = {
  persistence: ScanPersistencePort;
  processCollector: ProcessInventoryCollector | null;
  executableCollector?: ExecutableMetadataCollector | null;
  emulatorDiscoveryCollector?: EmulatorDiscoveryCollector | null;
  emulatorFileCollector?: EmulatorFileCollector | null;
  baselineProvider?: BaselineProvider | null;
  securityCollector?: SecurityPostureCollector | null;
  startupCollector?: StartupPersistenceCollector | null;
  rules?: readonly FindingRule[];
  platform?: string;
  maxConcurrentScans?: number;
  maxQueuedScans?: number;
  clock?: () => Date;
  generateScanId?: () => string;
};

export type ScannerOrchestrator = ScanOrchestrator & {
  /**
   * Fails every job that was left QUEUED or RUNNING by a previous process.
   * The in-memory queue never survives a restart, and SQLite is the
   * authoritative record, so an interrupted scan is reported as FAILED with
   * SCAN_INTERRUPTED instead of being silently resumed or left dangling.
   */
  recoverInterruptedScans(): Promise<number>;
  countActiveScans(): number;
};

function progress(stage: (typeof SCAN_PROGRESS_STAGES)[number]): ScanProgress {
  return {
    stage,
    stageIndex: SCAN_PROGRESS_STAGES.indexOf(stage),
    totalStages: SCAN_PROGRESS_STAGES.length,
  };
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof ScannerEngineError) {
    return error.message.slice(0, 300);
  }
  return "The scan failed for an unexpected reason; no partial result is being reported as complete.";
}

function errorCode(error: unknown): string {
  return error instanceof ScannerEngineError ? error.code : "SCAN_ENGINE_FAILURE";
}

export function createScanOrchestrator(options: ScanOrchestratorOptions): ScannerOrchestrator {
  const {
    persistence,
    processCollector,
    executableCollector = null,
    emulatorDiscoveryCollector = null,
    emulatorFileCollector = null,
    baselineProvider = null,
    securityCollector = null,
    startupCollector = null,
    rules = [],
    platform = process.platform,
    maxConcurrentScans = DEFAULT_MAX_CONCURRENT_SCANS,
    maxQueuedScans = DEFAULT_MAX_QUEUED_SCANS,
    clock = () => new Date(),
    generateScanId = () => `scan-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`,
  } = options;

  const now = (): string => clock().toISOString();

  async function loadHistorySnapshot(job: ScanJob): Promise<HistorySnapshot> {
    const [
      discovery,
      installations,
      files,
      startupInspection,
      startupEntries,
      securityPosture,
      securityObservations,
    ] = await Promise.all([
      persistence.getEmulatorDiscovery(job.scanId),
      persistence.listEmulatorEvidence(job.scanId),
      persistence.listEmulatorFileEvidence(job.scanId, {
        limit: HISTORY_SNAPSHOT_LIMIT,
        offset: 0,
      }),
      persistence.getStartupInspection(job.scanId),
      persistence.listStartupEntries(job.scanId, {
        limit: HISTORY_SNAPSHOT_LIMIT,
        offset: 0,
      }),
      persistence.getSecurityPosture(job.scanId),
      persistence.listSecurityObservations(job.scanId, {
        limit: HISTORY_SNAPSHOT_LIMIT,
        offset: 0,
      }),
    ]);
    return {
      job,
      discovery,
      installations,
      files,
      startupInspection,
      startupEntries,
      securityPosture,
      securityObservations,
    };
  }

  const queue: ScanJob[] = [];
  const controllers = new Map<string, { controller: AbortController; done: Promise<void> }>();
  let pumping = false;

  type ActiveScan = { controller: AbortController; done: Promise<void> };

  function activeScan(scanId: string): ActiveScan | undefined {
    return controllers.get(scanId);
  }

  function pump(): void {
    if (pumping) {
      return;
    }
    pumping = true;
    try {
      while (controllers.size < maxConcurrentScans && queue.length > 0) {
        const job = queue.shift();
        if (!job) {
          break;
        }
        const controller = new AbortController();
        const done = runScan(job, controller);
        controllers.set(job.scanId, { controller, done });
        void done
          .catch(() => {
            /* runScan finalizes its own failures; this only keeps the pump alive. */
          })
          .finally(() => {
            controllers.delete(job.scanId);
            pump();
          });
      }
    } finally {
      pumping = false;
    }
  }

  async function runScan(job: ScanJob, controller: AbortController): Promise<void> {
    const { scanId } = job;
    /**
     * Console feed writer. Every event describes a real engine step, a real
     * count or a real rule result; nothing here is embellishment.
     */
    const emit = async (kind: ScanEventKind, text: string): Promise<void> => {
      await persistence.appendScanEvents(scanId, [
        { kind, text: text.slice(0, 500), createdAt: now() },
      ]);
    };
    const emitSafe = async (kind: ScanEventKind, text: string): Promise<void> => {
      try {
        await emit(kind, text);
      } catch {
        // The scan outcome is already persisted; a failed feed write must
        // not replace the recorded failure reason.
      }
    };

    /**
     * Phase 2C.4 module-status recorder.
     *
     * Every module reports its own honest outcome: what it observed, why it
     * was skipped and how long it really took. A module that never ran is
     * recorded as not performed, never as a successful check. Status writes
     * are isolated: a failed status write never changes the scan outcome.
     */
    const moduleStartedAt = new Map<ScanModuleName, number>();
    const moduleTerminal = new Set<ScanModuleName>();
    let currentModule: ScanModuleName | null = null;
    const writeModule = async (
      module: ScanModuleName,
      status: ScanModuleStatus,
      options: {
        startedAt?: string | null;
        completedAt?: string | null;
        durationMs?: number | null;
        observedCount?: number;
        checkedCount?: number;
        skippedReason?: string | null;
        detail?: string | null;
        limitations?: readonly string[];
        warnings?: readonly string[];
      } = {},
    ): Promise<void> => {
      try {
        await persistence.saveScanModuleStatus({
          scanId,
          module,
          status,
          startedAt: options.startedAt ?? null,
          completedAt: options.completedAt ?? null,
          durationMs: options.durationMs ?? null,
          observedCount: options.observedCount ?? 0,
          checkedCount: options.checkedCount ?? 0,
          skippedReason: options.skippedReason ?? null,
          detail: options.detail ?? null,
          limitations: [...(options.limitations ?? [])].slice(0, 12),
          warnings: [...(options.warnings ?? [])].slice(0, 12),
        });
      } catch {
        await emitSafe("warn", `module status for ${module} could not be recorded`);
      }
    };
    const beginModule = async (module: ScanModuleName): Promise<void> => {
      const startedAtMs = Date.now();
      moduleStartedAt.set(module, startedAtMs);
      currentModule = module;
      await writeModule(module, "RUNNING", { startedAt: now() });
    };
    const endModule = async (
      module: ScanModuleName,
      status: ScanModuleStatus,
      options: Parameters<typeof writeModule>[2] = {},
    ): Promise<void> => {
      moduleTerminal.add(module);
      if (currentModule === module) currentModule = null;
      const startedAtMs = moduleStartedAt.get(module);
      const completedAt = now();
      const durationMs =
        startedAtMs === undefined ? null : Math.max(0, Date.now() - startedAtMs);
      await writeModule(module, status, {
        startedAt: moduleStartedAt.has(module) ? (options.startedAt ?? now()) : null,
        completedAt,
        durationMs,
        ...options,
      });
    };
    /**
     * Closes every module that never reached a terminal state. Used when a
     * scan is cancelled or fails: the module that was running is recorded with
     * that outcome, and the modules that never ran are recorded as not
     * performed instead of being left looking like they are still running.
     */
    const closeUnfinishedModules = async (
      status: "CANCELLED" | "FAILED",
      reason: string,
    ): Promise<void> => {
      for (const module of SCAN_MODULE_NAMES) {
        if (moduleTerminal.has(module)) continue;
        moduleTerminal.add(module);
        const wasRunning = currentModule === module;
        await writeModule(module, wasRunning ? status : "SKIPPED", {
          startedAt: moduleStartedAt.has(module) ? now() : null,
          completedAt: now(),
          durationMs: null,
          skippedReason: wasRunning ? reason : `${reason} The module was not performed.`,
          detail: wasRunning ? reason : `${reason} The module was not performed.`,
        });
      }
    };

    try {
      assertScanTransition("QUEUED", "RUNNING");
      await persistence.updateJob(scanId, {
        status: "RUNNING",
        startedAt: now(),
        progress: progress("INITIALIZING"),
      });
      await emit("command", `dynix-trace scan --profile=process-inventory --scan ${scanId}`);

      // Every module starts as PENDING so an interrupted scan never leaves a
      // module looking like it succeeded.
      for (const module of SCAN_MODULE_NAMES) {
        await writeModule(module, "PENDING");
      }

      const context = { signal: controller.signal };
      const collector = processCollector;
      if (collector === null) {
        throw new ScannerEngineError("SCANNER_UNAVAILABLE", "No process collector is registered.");
      }
      await emit(
        "info",
        `collector ${collector.provenance} · engine ${collector.scannerVersion} · platform ${platform}`,
      );
      if (collector.provenance === "mocked") {
        await emit(
          "warn",
          "collector is mocked — evidence produced by this scan is simulated test data",
        );
      }

      // Emulator discovery is a self-contained, read-only step: its failure
      // is recorded as a failed/partial discovery result and a warning, but
      // it never aborts the process inventory scan or produces findings.
      let emulatorDiscovery: EmulatorDiscoveryResult | null = null;
      let emulatorEvidence: readonly EmulatorInstallationEvidence[] = [];
      let emulatorFiles: readonly EmulatorFileEvidence[] = [];
      let baselineState: BaselineState | null = null;
      let integrityAssessments: readonly FileIntegrityAssessment[] = [];
      let integrityFindings: readonly Finding[] = [];
      let securityPosture: SecurityPosture | null = null;
      let securityObservations: readonly SecurityObservation[] = [];
      let startupInspection: StartupInspection | null = null;
      let startupEntries: readonly StartupEntry[] = [];
      const emulatorWarnings: ScanWarning[] = [];
      const emulatorLimitations: string[] = [];
      const securityWarnings: ScanWarning[] = [];
      const securityLimitations: string[] = [];
      const startupWarnings: ScanWarning[] = [];
      const startupLimitations: string[] = [];
      // Phase 4A: a collector only runs when it is applicable to the
      // validated game profile. A skipped collector is recorded in the
      // evidence coverage with its reason, never as a clean result.
      const emulatorCollectorsApplicable = isCollectorApplicable(
        job.gameProfile,
        "emulator-discovery",
      );
      if (emulatorDiscoveryCollector !== null && !emulatorCollectorsApplicable) {
        const skippedReason = `Emulator discovery is not applicable to the selected game profile (${job.gameProfile ?? "none"}).`;
        await emit("info", `${skippedReason} The module was not performed.`);
        await endModule("emulator-discovery", "SKIPPED", {
          skippedReason,
          detail: "Emulator discovery was skipped because the profile is not an Android-emulator target.",
        });
      } else if (emulatorDiscoveryCollector !== null) {
        await persistence.updateJob(scanId, { progress: progress("DISCOVERING_EMULATORS") });
        await beginModule("emulator-discovery");
        await emit(
          "command",
          emulatorDiscoveryCollector.provenance === "windows-native"
            ? "> registry: uninstall entries · HKLM 64/32-bit, HKCU · known install locations"
            : "> (mock) discover emulator installations",
        );
        if (emulatorDiscoveryCollector.provenance === "mocked") {
          await emit(
            "warn",
            "emulator discovery is mocked — results are simulated test data",
          );
        }
        try {
          const rawDiscovery = await emulatorDiscoveryCollector.discoverEmulators(context);
          const normalized = normalizeEmulatorDiscovery(rawDiscovery, {
            scanId,
            discoveryTimestamp: now(),
            source: emulatorDiscoveryCollector.provenance,
          });
          emulatorDiscovery = normalized.discovery;
          emulatorEvidence = normalized.installations;
          emulatorWarnings.push(...normalized.warnings);
          emulatorLimitations.push(...normalized.limitations);
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) {
            throw error;
          }
          const message =
            error instanceof ScannerEngineError
              ? error.message.slice(0, 200)
              : "The emulator discovery step failed unexpectedly.";
          emulatorDiscovery = createFailedEmulatorDiscovery(
            {
              scanId,
              discoveryTimestamp: now(),
              source: emulatorDiscoveryCollector.provenance,
            },
            message,
          );
          emulatorWarnings.push(...emulatorDiscovery.warnings);
          emulatorLimitations.push(
            "Emulator discovery failed; no emulator result is being reported for this scan.",
          );
        }
        if (emulatorDiscovery !== null) {
          await emit(
            emulatorDiscovery.status === "COMPLETED" ? "success" : "warn",
            `emulator discovery ${emulatorDiscovery.status} — ${emulatorDiscovery.installationsFound} installation${emulatorDiscovery.installationsFound === 1 ? "" : "s"} · ${emulatorDiscovery.unresolvedVersionCount} unresolved version${emulatorDiscovery.unresolvedVersionCount === 1 ? "" : "s"}`,
          );
          for (const installation of emulatorEvidence.slice(0, 8)) {
            await emit(
              "info",
              `${installation.productName} · ${installation.observedVersion ?? "version unresolved"} · ${installation.installPath ?? "location unknown"}`,
            );
          }
          if (emulatorDiscovery.status === "PARTIAL") {
            await emit(
              "warn",
              `emulator discovery partial — ${emulatorDiscovery.sourcesUnavailable.length} source${emulatorDiscovery.sourcesUnavailable.length === 1 ? "" : "s"} unavailable`,
            );
          }
          await endModule(
            "emulator-discovery",
            emulatorDiscovery.status === "COMPLETED"
              ? "COMPLETED"
              : emulatorDiscovery.status === "PARTIAL"
                ? "PARTIAL"
                : "FAILED",
            {
              observedCount: emulatorEvidence.length,
              checkedCount:
                emulatorDiscovery.sourcesChecked.length + emulatorDiscovery.sourcesUnavailable.length,
              detail: `${emulatorDiscovery.installationsFound} installation(s) found; ${emulatorDiscovery.sourcesUnavailable.length} source(s) unavailable.`,
              limitations: emulatorDiscovery.sourcesUnavailable.map(
                (source) => `Discovery source ${source.source} was unavailable: ${source.reason}`,
              ),
              warnings: emulatorDiscovery.warnings.map((warning) => warning.message),
            },
          );
        }
      } else {
        await endModule("emulator-discovery", "SKIPPED", {
          skippedReason:
            "No emulator discovery collector is registered on this platform, so no discovery was performed.",
          detail: "Emulator discovery is unavailable on this platform.",
        });
      }

      await persistence.updateJob(scanId, { progress: progress("ENUMERATING_PROCESSES") });
      await emit(
        "command",
        collector.provenance === "windows-native"
          ? "> Get-CimInstance -ClassName Win32_Process"
          : "> (mock) enumerate process inventory",
      );
      await beginModule("process-inventory");
      const outcome = await collector.collectProcesses(context);
      await emit("success", `enumerated ${outcome.records.length} processes`);
      if (!outcome.complete) {
        await emit("warn", "partial inventory — some processes could not be fully inspected");
      }

      await persistence.updateJob(scanId, { progress: progress("COLLECTING_PROCESS_METADATA") });
      const warnings: ScanWarning[] = [];
      let failedExecutableFiles = 0;
      let inspectedExecutableFiles = 0;
      if (executableCollector !== null) {
        const uniquePaths = new Set<string>();
        for (const record of outcome.records) {
          const path = record.executablePath;
          if (typeof path === "string" && path.length > 0) {
            uniquePaths.add(path);
          }
        }
        if (uniquePaths.size > 0) {
          await emit(
            "command",
            `> Get-AuthenticodeSignature + SHA-256 · ${uniquePaths.size} unique executables`,
          );
        }
        let inspectedFiles = 0;
        let failedFiles = 0;
        // Phase 3E: the metadata of the unique executables is collected with
        // bounded concurrency. Each file needs a SHA-256 pass and an
        // Authenticode verification (a PowerShell round trip), which dominated
        // the scan duration. The evidence order stays deterministic: the
        // metadata is cached per path and attached to the records in their
        // original process order.
        const pathsToInspect = [...uniquePaths];
        const collected = new Map<
          string,
          {
            metadata: (typeof outcome.records)[number]["executable"];
            warnings: ScanWarning[];
            failed: boolean;
          }
        >();
        const workerCount = Math.max(
          1,
          Math.min(EXECUTABLE_METADATA_CONCURRENCY, pathsToInspect.length),
        );
        let nextIndex = 0;
        const workers = Array.from({ length: workerCount }, async () => {
          for (;;) {
            const index = nextIndex;
            nextIndex += 1;
            if (index >= pathsToInspect.length) return;
            const path = pathsToInspect[index];
            if (path === undefined) return;
            if (controller.signal.aborted) {
              const abort = new Error("The scan was cancelled.");
              abort.name = "AbortError";
              throw abort;
            }
            try {
              const metadata = await executableCollector.collectExecutableMetadata({
                executablePath: path,
                context,
              });
              collected.set(path, {
                metadata: metadata.metadata,
                warnings: metadata.warnings,
                failed: false,
              });
            } catch (error) {
              if (isAbortError(error) || controller.signal.aborted) {
                throw error;
              }
              collected.set(path, {
                metadata: null,
                warnings: [
                  {
                    code: "EXECUTABLE_METADATA_UNAVAILABLE",
                    message: `Executable metadata for "${path}" could not be collected.`,
                    occurrences: 1,
                  },
                ],
                failed: true,
              });
            }
            inspectedFiles += 1;
            if (inspectedFiles % 25 === 0) {
              await emit("info", `metadata ${inspectedFiles}/${uniquePaths.size} files inspected`);
            }
          }
        });
        await Promise.all(workers);
        // Deterministic warning order, independent of the completion order.
        let inconclusiveSignatures = 0;
        for (const path of pathsToInspect) {
          const entry = collected.get(path);
          if (entry === undefined) continue;
          if (entry.failed) failedFiles += 1;
          // A signature status that could not be determined is not evidence
          // either way, but it is a blind spot for the signature-based rules.
          // It is reported once, with the count, so the scan cannot silently
          // look complete while a whole evidence source was unusable.
          const signatureStatus = entry.metadata?.signatureStatus;
          if (signatureStatus === "UNKNOWN" || signatureStatus === "UNAVAILABLE") {
            inconclusiveSignatures += 1;
          }
          warnings.push(...entry.warnings);
        }
        if (inconclusiveSignatures > 0) {
          warnings.push({
            code: "SIGNATURE_CHECK_UNAVAILABLE",
            message:
              `The digital signature of ${inconclusiveSignatures} executable(s) could not be determined; ` +
              "signature-based detection was limited for those files.",
            occurrences: inconclusiveSignatures,
          });
        }
        for (const record of outcome.records) {
          const path = record.executablePath;
          if (typeof path !== "string" || path.length === 0) {
            continue;
          }
          record.executable = collected.get(path)?.metadata ?? null;
        }
        failedExecutableFiles = failedFiles;
        inspectedExecutableFiles = inspectedFiles;
        await emit(
          "success",
          `metadata collected for ${inspectedFiles} files${failedFiles > 0 ? ` · ${failedFiles} failed` : ""}`,
        );
      }

      await persistence.updateJob(scanId, { progress: progress("INSPECTING_EXECUTABLES") });
      const normalized = normalizeCollection(outcome, {
        scanId,
        collectionTimestamp: now(),
        source: collector.provenance,
      });
      await emit("info", `normalized ${normalized.processes.length} evidence records`);
      await endModule(
        "process-inventory",
        outcome.complete && failedExecutableFiles === 0 ? "COMPLETED" : "PARTIAL",
        {
          observedCount: normalized.processes.length,
          checkedCount: outcome.attempted,
          detail: `${normalized.processes.length} process record(s) collected; ${inspectedExecutableFiles} executable(s) inspected, ${failedExecutableFiles} failed.`,
          limitations: normalized.limitations,
          warnings: normalized.warnings.map((warning) => warning.message),
        },
      );

      // Emulator file inspection reuses the installations found by 2B.1. It
      // is read-only, bounded and failure-isolated: a file problem never
      // aborts the process inventory scan or creates a finding.
      if (
        emulatorFileCollector !== null &&
        emulatorDiscovery !== null &&
        emulatorEvidence.length > 0 &&
        isCollectorApplicable(job.gameProfile, "emulator-file-integrity")
      ) {
        await beginModule("emulator-file-integrity");
        await emit(
          "command",
          emulatorFileCollector.provenance === "windows-native"
            ? "> Get-AuthenticodeSignature + SHA-256 · configured emulator files"
            : "> (mock) inspect configured emulator files",
        );
        if (emulatorFileCollector.provenance === "mocked") {
          await emit("warn", "emulator file inspection is mocked — results are simulated test data");
        }
        try {
          const rawFiles = await emulatorFileCollector.collectEmulatorFiles({
            installations: emulatorEvidence,
            context,
          });
          const normalizedFiles = normalizeEmulatorFiles(rawFiles, {
            scanId,
            collectionTimestamp: now(),
            source: emulatorFileCollector.provenance,
            installations: emulatorEvidence,
          });
          emulatorFiles = normalizedFiles.files;
          emulatorWarnings.push(...normalizedFiles.warnings);
          emulatorLimitations.push(...normalizedFiles.limitations);
          const hashed = normalizedFiles.files.filter(
            (file) => file.hash.state === "COMPUTED",
          ).length;
          if (normalizedFiles.files.length > 0) {
            await emit(
              normalizedFiles.warnings.length === 0 ? "success" : "warn",
              `emulator files ${normalizedFiles.files.length} inspected — ${hashed} hashed`,
            );
          } else {
            await emit("info", "no emulator files were inspected");
          }
          await endModule(
            "emulator-file-integrity",
            normalizedFiles.files.length === 0
              ? "PARTIAL"
              : normalizedFiles.warnings.length === 0
                ? "COMPLETED"
                : "PARTIAL",
            {
              observedCount: normalizedFiles.files.length,
              checkedCount: rawFiles.records.length,
              detail:
                normalizedFiles.files.length === 0
                  ? "No emulator file was inspected because no installation had a confirmed path."
                  : `${normalizedFiles.files.length} file record(s) inspected, ${hashed} hashed.`,
              limitations:
                normalizedFiles.files.length === 0
                  ? [
                      "No emulator file was inspected in this scan, so file integrity could not be assessed.",
                    ]
                  : normalizedFiles.limitations,
              warnings: normalizedFiles.warnings.map((warning) => warning.message),
            },
          );
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) {
            throw error;
          }
          const message =
            error instanceof ScannerEngineError
              ? error.message.slice(0, 200)
              : "The emulator file inspection step failed unexpectedly.";
          emulatorWarnings.push({
            code: "EMULATOR_FILE_COLLECTION_FAILED",
            message: `Emulator file inspection did not complete: ${message}`.slice(0, 300),
            occurrences: 1,
          });
          emulatorLimitations.push(
            "Emulator file inspection failed; no file integrity evidence is being reported for this scan.",
          );
          await endModule("emulator-file-integrity", "FAILED", {
            skippedReason: "Emulator file inspection failed, so no file evidence is reported.",
            detail: message,
            limitations: [
              "Emulator file inspection failed; no file integrity evidence is being reported for this scan.",
            ],
          });
        }
      } else if (
        emulatorFileCollector !== null &&
        emulatorDiscovery !== null &&
        emulatorEvidence.length === 0
      ) {
        await emit("info", "no supported emulator detected — file inspection skipped");
        await endModule("emulator-file-integrity", "SKIPPED", {
          skippedReason:
            "No supported emulator installation was detected, so no emulator file was inspected.",
          detail: "File inspection was skipped because no supported emulator was detected.",
        });
      } else if (emulatorFileCollector === null) {
        await endModule("emulator-file-integrity", "SKIPPED", {
          skippedReason:
            "No emulator file collector is registered on this platform, so no emulator file was inspected.",
          detail: "Emulator file inspection is unavailable on this platform.",
        });
      } else {
        await endModule("emulator-file-integrity", "SKIPPED", {
          skippedReason:
            "Emulator discovery did not complete, so no emulator file was inspected.",
          detail: "File inspection was skipped because discovery produced no installation.",
        });
      }

      // Baseline comparison is deterministic and independent of AI. It only
      // compares the files actually collected above and never manufactures a
      // trusted reference when none exists.
      if (baselineProvider !== null && emulatorFiles.length > 0) {
        await beginModule("baseline-comparison");
        await emit("command", "> compare file hashes with version-aware baseline references");
        try {
          const baseline = await baselineProvider.loadBaselines(context);
          baselineState = baseline.state;
          emulatorWarnings.push(...baseline.warnings);
          emulatorLimitations.push(...baseline.state.limitations);
          const evaluation = evaluateFileIntegrity({
            scanId,
            files: emulatorFiles,
            installations: emulatorEvidence,
            catalog: baseline.catalog,
            baselineState: baseline.state,
            createdAt: now(),
          });
          integrityAssessments = evaluation.assessments;
          integrityFindings = evaluation.findings;
          emulatorWarnings.push(...evaluation.warnings);
          emulatorLimitations.push(...evaluation.limitations);
          const { summary } = evaluation;
          if (baseline.state.status === "VERIFIED_AVAILABLE") {
            await emit(
              "success",
              `baseline catalog: ${baseline.state.verifiedEntries} verified reference${baseline.state.verifiedEntries === 1 ? "" : "s"} available`,
            );
          } else if (baseline.state.status === "NO_VERIFIED_BASELINE_AVAILABLE") {
            await emit(
              "info",
              "baseline catalog: no verified reference available — comparisons are informational only",
            );
          } else {
            await emit("warn", "baseline catalog unavailable — integrity comparison is inconclusive");
          }
          await emit(
            "info",
            `integrity: ${summary.filesAssessed} file${summary.filesAssessed === 1 ? "" : "s"} assessed · ${summary.matches} verified match${summary.matches === 1 ? "" : "es"} · ${summary.unverified} unverified · ${summary.mismatches + summary.updateMismatches} mismatch${summary.mismatches + summary.updateMismatches === 1 ? "" : "es"}`,
          );
          await endModule(
            "baseline-comparison",
            baseline.state.status === "VERIFIED_AVAILABLE"
              ? "COMPLETED"
              : baseline.state.status === "NO_VERIFIED_BASELINE_AVAILABLE"
                ? "UNAVAILABLE"
                : "PARTIAL",
            {
              observedCount: summary.filesAssessed,
              checkedCount: emulatorFiles.length,
              skippedReason:
                baseline.state.status === "NO_VERIFIED_BASELINE_AVAILABLE"
                  ? "No verified baseline reference is available, so no trusted comparison was performed."
                  : null,
              detail:
                baseline.state.status === "VERIFIED_AVAILABLE"
                  ? `${baseline.state.verifiedEntries} verified reference(s); ${summary.matches} verified match(es).`
                  : "No verified baseline reference is available; file comparisons stay informational.",
              limitations: baseline.state.limitations,
              warnings: evaluation.warnings.map((warning) => warning.message),
            },
          );
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) {
            throw error;
          }
          emulatorWarnings.push({
            code: "BASELINE_LOAD_FAILED",
            message:
              "The baseline comparison step failed unexpectedly; no integrity verdict is being reported.",
            occurrences: 1,
          });
          emulatorLimitations.push(
            "Baseline comparison did not complete; file hashes and signatures remain informational only.",
          );
          await endModule("baseline-comparison", "FAILED", {
            skippedReason:
              "Baseline comparison failed, so no trusted comparison is reported for this scan.",
            detail: "The baseline comparison step failed unexpectedly.",
            limitations: [
              "Baseline comparison did not complete; file hashes and signatures remain informational only.",
            ],
          });
        }
      } else if (baselineProvider !== null && emulatorFileCollector !== null) {
        await emit("info", "no emulator file evidence — integrity comparison skipped");
        await endModule("baseline-comparison", "SKIPPED", {
          skippedReason:
            "No emulator file evidence was collected, so no baseline comparison was performed.",
          detail: "Baseline comparison was skipped because no emulator file evidence exists.",
        });
      } else {
        await endModule("baseline-comparison", "SKIPPED", {
          skippedReason:
            "No baseline provider is registered, so no trusted comparison was performed.",
          detail: "Baseline comparison is unavailable in this configuration.",
        });
      }

      // Windows startup inspection is read-only and failure-isolated. It
      // reads bounded autorun metadata, never executes a collected command,
      // never follows shortcut targets and never creates a finding.
      if (startupCollector !== null) {
        await beginModule("startup-persistence");
        await emit(
          "command",
          startupCollector.provenance === "windows-native"
            ? "> registry: HKCU/HKLM Run + RunOnce · Startup folders · bounded task metadata (read-only)"
            : "> (mock) inspect Windows startup and persistence entries",
        );
        if (startupCollector.provenance === "mocked") {
          await emit("warn", "startup inspection is mocked — results are simulated test data");
        }
        try {
          const rawStartup = await startupCollector.inspectStartup(context);
          const normalizedStartup = normalizeStartupInspection(rawStartup, {
            scanId,
            source: startupCollector.provenance,
            platform,
            scannerVersion: startupCollector.scannerVersion,
            inspectedAt: now(),
          });
          startupInspection = normalizedStartup.inspection;
          startupEntries = normalizedStartup.entries;
          startupWarnings.push(...startupInspection.warnings);
          startupLimitations.push(...startupInspection.limitations);
          await emit(
            startupInspection.status === "COMPLETED" ? "success" : "warn",
            `startup inspection ${startupInspection.status} — ${startupInspection.entryCount} entr${startupInspection.entryCount === 1 ? "y" : "ies"} collected`,
          );
          for (const source of startupInspection.sources) {
            if (source.status !== "AVAILABLE") {
              await emit("info", `startup source ${source.source}: ${source.status}`);
            }
          }
          for (const entry of startupEntries.slice(0, 8)) {
            await emit("info", `${entry.source} · ${entry.name} · ${entry.collectionStatus}`);
          }
          await endModule(
            "startup-persistence",
            startupInspection.status === "COMPLETED"
              ? "COMPLETED"
              : startupInspection.status === "PARTIAL"
                ? "PARTIAL"
                : startupInspection.status === "CANCELLED"
                  ? "CANCELLED"
                  : startupInspection.status === "UNAVAILABLE"
                    ? "UNAVAILABLE"
                    : "FAILED",
            {
              observedCount: startupEntries.length,
              checkedCount: startupInspection.sources.length,
              detail: `${startupInspection.entryCount} startup entr(ies) from ${startupInspection.sources.length} source(s).`,
              limitations: startupInspection.limitations,
              warnings: startupInspection.warnings.map((warning) => warning.message),
            },
          );
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) {
            throw error;
          }
          const message =
            error instanceof ScannerEngineError
              ? error.message.slice(0, 200)
              : "The Windows startup inspection failed unexpectedly.";
          startupInspection = createFailedStartupInspection({
            scanId,
            platform,
            source: startupCollector.provenance,
            scannerVersion: startupCollector.scannerVersion,
            inspectedAt: now(),
            message,
          });
          startupEntries = [];
          startupWarnings.push(...startupInspection.warnings);
          startupLimitations.push(...startupInspection.limitations);
          await emit("warn", "startup inspection FAILED — no persistence conclusion is available");
          await endModule("startup-persistence", "FAILED", {
            skippedReason:
              "The startup inspection failed, so no persistence conclusion is reported for this scan.",
            detail: message,
            limitations: startupInspection.limitations,
          });
        }
      } else {
        await endModule("startup-persistence", "SKIPPED", {
          skippedReason:
            "No startup collector is registered on this platform, so no persistence inspection was performed.",
          detail: "Startup and persistence inspection is unavailable on this platform.",
        });
      }

      // Windows security posture is a read-only, failure-isolated observation
      // step. It never changes protection settings, never creates a finding
      // from Defender state, and never runs during AI analysis.
      if (securityCollector !== null) {
        await beginModule("security-posture");
        await emit(
          "command",
          securityCollector.provenance === "windows-native"
            ? "> Get-MpComputerStatus + Get-MpPreference + SecurityCenter2 (read-only)"
            : "> (mock) inspect Windows security posture",
        );
        if (securityCollector.provenance === "mocked") {
          await emit("warn", "security posture inspection is mocked — results are simulated test data");
        }
        try {
          const rawSecurity = await securityCollector.inspectSecurity(context);
          const normalizedSecurity = normalizeSecurityInspection(rawSecurity, {
            scanId,
            source: securityCollector.provenance,
            platform,
            scannerVersion: securityCollector.scannerVersion,
            inspectedAt: now(),
          });
          securityPosture = normalizedSecurity.posture;
          securityObservations = normalizedSecurity.observations;
          securityWarnings.push(...securityPosture.warnings);
          securityLimitations.push(...securityPosture.limitations);
          await emit(
            securityPosture.status === "COMPLETED" ? "success" : "warn",
            `security posture ${securityPosture.status} — ${securityPosture.observationsCount} observation${securityPosture.observationsCount === 1 ? "" : "s"} · ${securityPosture.exclusionCount} exclusion${securityPosture.exclusionCount === 1 ? "" : "s"}`,
          );
          for (const source of securityPosture.sources) {
            if (source.status !== "AVAILABLE") {
              await emit("info", `security source ${source.source}: ${source.status}`);
            }
          }
          await endModule(
            "security-posture",
            securityPosture.status === "COMPLETED"
              ? "COMPLETED"
              : securityPosture.status === "PARTIAL"
                ? "PARTIAL"
                : securityPosture.status === "CANCELLED"
                  ? "CANCELLED"
                  : securityPosture.status === "UNAVAILABLE"
                    ? "UNAVAILABLE"
                    : "FAILED",
            {
              observedCount: securityObservations.length,
              checkedCount: securityPosture.sources.length,
              detail: `${securityPosture.observationsCount} observation(s), ${securityPosture.exclusionCount} exclusion(s) from ${securityPosture.sources.length} source(s).`,
              limitations: securityPosture.limitations,
              warnings: securityPosture.warnings.map((warning) => warning.message),
            },
          );
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) {
            throw error;
          }
          const message =
            error instanceof ScannerEngineError
              ? error.message.slice(0, 200)
              : "The Windows security posture inspection failed unexpectedly.";
          securityPosture = createFailedSecurityPosture({
            scanId,
            platform,
            source: securityCollector.provenance,
            scannerVersion: securityCollector.scannerVersion,
            inspectedAt: now(),
            message,
          });
          securityObservations = [];
          securityWarnings.push(...securityPosture.warnings);
          securityLimitations.push(...securityPosture.limitations);
          await emit("warn", "security posture FAILED — no protection-state conclusion is available");
          await endModule("security-posture", "FAILED", {
            skippedReason:
              "The security posture inspection failed, so no protection-state conclusion is reported for this scan.",
            detail: message,
            limitations: securityPosture.limitations,
          });
        }
      } else {
        await endModule("security-posture", "SKIPPED", {
          skippedReason:
            "No security collector is registered on this platform, so no protection-state observation was performed.",
          detail: "Security posture inspection is unavailable on this platform.",
        });
      }

      const allWarnings = [
        ...warnings,
        ...normalized.warnings,
        ...emulatorWarnings,
        ...startupWarnings,
        ...securityWarnings,
      ];
      const limitations = [
        ...normalized.limitations,
        ...emulatorLimitations,
        ...startupLimitations,
        ...securityLimitations,
      ];

      const findings: Finding[] = [];
      const createdAt = now();
      // Phase 3B: the rule set is selected for the scan's validated game
      // profile. A rule that does not apply to the profile, or whose required
      // evidence was not collected, is never evaluated.
      const collectedCategories = new Set<string>(["processes"]);
      if (emulatorDiscovery !== null) collectedCategories.add("emulator-discovery");
      if (emulatorFiles.length > 0) collectedCategories.add("emulator-files");
      if (baselineState !== null) collectedCategories.add("baseline");
      if (securityPosture !== null) collectedCategories.add("security");
      if (startupInspection !== null) collectedCategories.add("startup");
      const selectedRules = selectRuleSet(rules, job.gameProfile, collectedCategories);
      for (const rule of selectedRules.rules) {
        const drafts = rule.evaluate({ scanId, processes: normalized.processes });
        for (const draft of drafts) {
          findings.push({
            ...draft,
            findingId: `${scanId}:finding:${findings.length}`,
            scanId,
            ruleId: rule.id,
            gameProfile: job.gameProfile,
            ruleSetVersion: rule.ruleSetVersion ?? selectedRules.ruleSetVersion,
            createdAt,
          });
        }
      }
      // Phase 3B: integrity findings carry the same profile and rule-set
      // version as every other finding of the scan.
      for (const finding of integrityFindings) {
        findings.push({
          ...finding,
          gameProfile: job.gameProfile,
          ruleSetVersion: selectedRules.ruleSetVersion,
        });
      }
      // High-severity findings are the "high-probability evidence" the
      // console renders in red; medium findings are amber warnings.
      for (const finding of findings.slice(0, 60)) {
        const kind: ScanEventKind =
          finding.severity === "high" ? "risk" : finding.severity === "medium" ? "warn" : "info";
        const label = finding.evidenceReferences[0]?.label ?? "";
        await emit(
          kind,
          `${finding.severity.toUpperCase()} · ${finding.title}${label.length > 0 ? ` — ${label}` : ""}`,
        );
      }

      await persistence.updateJob(scanId, { progress: progress("PERSISTING_EVIDENCE") });
      await emit("info", `persisting ${normalized.processes.length} evidence records`);
      await persistence.appendProcessEvidence(scanId, normalized.processes);
      await emit("success", "evidence stored");
      if (emulatorDiscovery !== null) {
        await persistence.appendEmulatorEvidence(scanId, emulatorEvidence);
        await persistence.saveEmulatorDiscovery(scanId, emulatorDiscovery);
        await emit(
          "info",
          `emulator result stored — ${emulatorDiscovery.installationsFound} installation${emulatorDiscovery.installationsFound === 1 ? "" : "s"}`,
        );
      }
      if (emulatorFiles.length > 0) {
        await persistence.appendEmulatorFileEvidence(scanId, emulatorFiles);
        await emit(
          "info",
          `emulator file evidence stored — ${emulatorFiles.length} record${emulatorFiles.length === 1 ? "" : "s"}`,
        );
      }
      if (baselineState !== null) {
        await persistence.saveBaselineState(scanId, baselineState);
        await emit("info", "baseline provenance stored");
      }
      if (integrityAssessments.length > 0) {
        await persistence.appendIntegrityAssessments(scanId, integrityAssessments);
        await emit(
          "info",
          `integrity assessments stored — ${integrityAssessments.length} record${integrityAssessments.length === 1 ? "" : "s"}`,
        );
      }
      if (startupInspection !== null) {
        await persistence.saveStartupInspection(scanId, startupInspection);
        await persistence.appendStartupEntries(scanId, startupEntries);
        await emit(
          "info",
          `startup evidence stored — ${startupInspection.status} · ${startupEntries.length} entr${startupEntries.length === 1 ? "y" : "ies"}`,
        );
      }
      if (securityPosture !== null) {
        await persistence.saveSecurityPosture(scanId, securityPosture);
        await persistence.appendSecurityObservations(scanId, securityObservations);
        await emit(
          "info",
          `security posture stored — ${securityPosture.status} · ${securityObservations.length} observation${securityObservations.length === 1 ? "" : "s"}`,
        );
      }
      await persistence.appendFindings(scanId, findings);
      if (findings.length > 0) {
        await emit("info", `findings stored (${findings.length})`);
      }

      // Phase 4A: the per-source evidence coverage of this scan. A source that
      // did not run is recorded with the reason, never as a clean result.
      const coverage = buildEvidenceCoverage({
        scanId,
        profile: job.gameProfile,
        processCount: normalized.processes.length,
        inspectionCount: outcome.attempted,
        discovery: emulatorDiscovery,
        installations: emulatorEvidence,
        fileCount: emulatorFiles.length,
        baselineStatus: baselineState?.status ?? null,
        securityStatus: securityPosture?.status ?? null,
        securityObservations: securityObservations.length,
        startupStatus: startupInspection?.status ?? null,
        startupEntries: startupEntries.length,
        historyStatus: null,
        warnings: allWarnings.map((warning) => warning.message),
      });
      await persistence.saveEvidenceCoverage(coverage);
      const missingRequired = coverage.filter(
        (record) => record.required && record.status !== "COMPLETE",
      );
      if (missingRequired.length > 0) {
        await emit(
          "warn",
          `coverage incomplete — ${missingRequired.length} required source(s) did not complete: ${missingRequired
            .map((record) => record.sourceId)
            .join(", ")}`,
        );
      }

      await persistence.updateJob(scanId, { progress: progress("FINALIZING") });

      const currentHistorySnapshot: HistorySnapshot = {
        job,
        discovery: emulatorDiscovery,
        installations: emulatorEvidence,
        files: emulatorFiles,
        startupInspection,
        startupEntries,
        securityPosture,
        securityObservations,
      };
      try {
        await beginModule("historical-comparison");
        const previousJob = await persistence.findPreviousCompletedScan({
          scanId,
          createdAt: job.createdAt,
        });
        const previousSnapshot =
          previousJob === null ? null : await loadHistorySnapshot(previousJob);
        const history = compareHistoricalEvidence({
          current: currentHistorySnapshot,
          previous: previousSnapshot,
          now: now(),
        });
        await persistence.saveHistoryComparison(scanId, history.comparison, history.changes);

        if (history.comparison.status === "NO_HISTORY") {
          await emit("info", "no previous completed scan - historical comparison unavailable");
        } else if (history.comparison.status === "INCOMPATIBLE") {
          await emit(
            "warn",
            `historical comparison unavailable - incompatible scope with ${history.comparison.previousScanId ?? "previous scan"}`,
          );
        } else {
          await emit(
            "info",
            `history compared with ${history.comparison.previousScanId ?? "previous scan"} - ${history.comparison.status} - ${history.comparison.changeCount} change${history.comparison.changeCount === 1 ? "" : "s"}`,
          );
        }
        await endModule(
          "historical-comparison",
          history.comparison.status === "NO_HISTORY"
            ? "UNAVAILABLE"
            : history.comparison.status === "INCOMPATIBLE"
              ? "UNAVAILABLE"
              : history.comparison.status === "COMPLETE"
                ? "COMPLETED"
                : "PARTIAL",
          {
            observedCount: history.comparison.changeCount,
            checkedCount: history.comparison.domains.length,
            skippedReason:
              history.comparison.status === "NO_HISTORY"
                ? "No previous completed scan is available, so no historical comparison was performed."
                : history.comparison.status === "INCOMPATIBLE"
                  ? "The previous scan is not compatible with this scan, so no comparison was performed."
                  : null,
            detail:
              history.comparison.status === "NO_HISTORY"
                ? "This is the first completed scan, so there is nothing to compare against yet."
                : history.comparison.status === "INCOMPATIBLE"
                  ? "The previous scan used an incompatible platform, collector scope or scanner version."
                  : `Compared with ${history.comparison.previousScanId ?? "the previous scan"}: ${history.comparison.changeCount} change(s).`,
            limitations: history.comparison.limitations,
          },
        );
      } catch {
        allWarnings.push({
          code: "HISTORY_COMPARISON_FAILED",
          message:
            "Historical evidence comparison failed; the current scan evidence remains available.",
          occurrences: 1,
        });
        await emitSafe(
          "warn",
          "historical comparison FAILED - current evidence remains available",
        );
      }

      const terminal: ScanLifecycleStatus =
        allWarnings.length > 0 ? "COMPLETED_WITH_WARNINGS" : "COMPLETED";
      assertScanTransition("RUNNING", terminal);
      await persistence.updateJob(scanId, {
        status: terminal,
        checksAttempted: outcome.attempted,
        checksCompleted: outcome.completed,
        processCount: normalized.processes.length,
        findingsCount: findings.length,
        warnings: allWarnings.slice(0, 50),
        limitations: limitations.slice(0, 20),
        completedAt: now(),
      });
      await emit(
        "success",
        `scan ${terminal} — ${normalized.processes.length} processes · ${findings.length} findings`,
      );
      await emit("success", "trace complete — report ready");
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        await closeUnfinishedModules(
          "CANCELLED",
          "The scan was cancelled before this module completed.",
        );
        await persistence.updateJob(scanId, {
          status: "CANCELLED",
          completedAt: now(),
        });
        await emitSafe("warn", "scan cancelled by operator");
        return;
      }
      await closeUnfinishedModules(
        "FAILED",
        "The scan did not reach this module because an earlier step failed.",
      );
      await persistence.updateJob(scanId, {
        status: "FAILED",
        error: { code: errorCode(error), message: safeErrorMessage(error) },
        completedAt: now(),
      });
      await emitSafe("error", `scan FAILED · ${errorCode(error)} — ${safeErrorMessage(error)}`);
    }
  }

  return {
    async startScan(request: ScanRequest) {
      if (processCollector === null) {
        throw new AppError(
          "SCANNER_UNAVAILABLE",
          503,
          "The process inventory scanner is not available on this platform.",
        );
      }
      if (queue.length >= maxQueuedScans && controllers.size >= maxConcurrentScans) {
        throw new AppError(
          "SCAN_QUEUE_FULL",
          429,
          `The scan queue is full (${maxQueuedScans} jobs waiting). Wait for a queued scan to start.`,
        );
      }
      const scanId = generateScanId();
      if (scanId.length < 1 || scanId.length > MAX_SCAN_ID_LENGTH) {
        throw new AppError("SCAN_ID_INVALID", 500, "Generated scan id is not usable.");
      }
      const job: ScanJob = {
        scanId,
        status: "QUEUED",
        platform,
        scannerVersion: processCollector.scannerVersion,
        collectorProvenance: processCollector.provenance,
        // Phase 3A: the validated game profile travels with the scan.
        gameProfile: request.gameProfile,
        progress: null,
        checksAttempted: 0,
        checksCompleted: 0,
        processCount: 0,
        findingsCount: 0,
        warnings: [],
        limitations: [],
        error: null,
        createdAt: now(),
        startedAt: null,
        completedAt: null,
      };
      await persistence.createJob(job);
      queue.push(job);
      pump();
      return { scanId, status: "QUEUED" as const, gameProfile: job.gameProfile };
    },

    async cancelScan(scanId: string) {
      const job = await persistence.getJob(scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${scanId}" does not exist.`);
      }
      if (isTerminalScanStatus(job.status)) {
        throw new AppError(
          "INVALID_TRANSITION",
          409,
          `Scan "${scanId}" is already ${job.status} and cannot be cancelled.`,
        );
      }

      if (job.status === "QUEUED") {
        const index = queue.findIndex((queued) => queued.scanId === scanId);
        if (index >= 0) {
          queue.splice(index, 1);
        }
      }

      const refreshed = await persistence.getJob(scanId);
      if (refreshed === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${scanId}" does not exist.`);
      }
      if (refreshed.status === "QUEUED") {
        assertScanTransition("QUEUED", "CANCELLED");
        await persistence.updateJob(scanId, { status: "CANCELLED", completedAt: now() });
        return { scanId, status: "CANCELLED" as const, gameProfile: refreshed.gameProfile };
      }
      if (!isTerminalScanStatus(refreshed.status)) {
        const active = activeScan(scanId);
        if (active) {
          active.controller.abort();
          try {
            await active.done;
          } catch {
            /* The failure is already persisted on the job itself. */
          }
        }
      }
      const finalJob = await persistence.getJob(scanId);
      return {
        scanId,
        status: (finalJob?.status ?? "CANCELLED") as ScanLifecycleStatus,
        gameProfile: finalJob?.gameProfile ?? refreshed.gameProfile,
      };
    },

    async recoverInterruptedScans() {
      const interrupted = await persistence.listJobs({ limit: 1000 });
      let recovered = 0;
      for (const job of interrupted) {
        if (job.status === "QUEUED" || job.status === "RUNNING") {
          await persistence.updateJob(job.scanId, {
            status: "FAILED",
            error: {
              code: SCAN_INTERRUPTED_CODE,
              message: "The backend restarted while this scan was in progress, so it did not finish.",
            },
            completedAt: now(),
          });
          recovered += 1;
        }
      }
      return recovered;
    },

    countActiveScans() {
      return controllers.size + queue.length;
    },
  };
}
