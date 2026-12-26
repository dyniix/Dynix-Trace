import type {
  BaselineState,
  CollectorProvenance,
  EmulatorBaselineCatalog,
  EmulatorDiscoveryResult,
  EmulatorDiscoverySource,
  EmulatorFamily,
  EmulatorFileEvidence,
  EmulatorFileHashState,
  EmulatorFilePathValidation,
  EmulatorFileVersionInfo,
  EmulatorInstallationEvidence,
  FileIntegrityAssessment,
  Finding,
  HistoryChange,
  HistoryComparison,
  ProcessEvidence,
  ScanAiAnalysis,
  ScanEvidenceCoverage,
  ScanGameProfile,
  ScanJob,
  ScanModuleStatusRecord,
  ScanRequest,
  ScanWarning,
  SecurityObservation,
  SecurityObservationCategory,
  SecurityObservationCompleteness,
  SecurityObservationValueStatus,
  SecurityPosture,
  SecuritySourceName,
  SecuritySourceStatus,
  SignatureMethod,
  SignatureStatus,
  StartupCollectionStatus,
  StartupEntry,
  StartupEntryCategory,
  StartupEntryType,
  StartupInspection,
  StartupParseStatus,
  StartupSourceName,
  StartupSourceStatus,
  StartupTargetScope,
} from "./contracts.ts";
import type { ScanEvent, ScanEventInput } from "./events.ts";
import type { InvestigationReport } from "./analysis/investigation-report.ts";
import type {
  Baseline,
  BaselineComparison,
  BaselineEntry,
} from "./analysis/baseline.ts";
import type { ScanLifecycleStatus } from "./lifecycle.ts";

export type CollectionContext = {
  readonly signal?: AbortSignal;
  readonly now?: () => string;
};

export const RAW_FIELD_ISSUES = [
  "ACCESS_DENIED",
  "UNAVAILABLE",
  "PROCESS_EXITED",
  "NOT_APPLICABLE",
  "UNKNOWN",
] as const;
export type RawFieldIssue = (typeof RAW_FIELD_ISSUES)[number];

export type RawProcessRecord = {
  processId: number;
  parentProcessId?: number | null;
  processName?: string | null;
  executablePath?: string | null;
  processStartTime?: string | null;
  fieldIssues?: Partial<
    Record<"parentProcessId" | "processName" | "executablePath" | "processStartTime", RawFieldIssue>
  >;
  executable?: RawExecutableMetadata | null;
};

export type RawExecutableMetadata = {
  fileSizeBytes?: number | null;
  createdAt?: string | null;
  modifiedAt?: string | null;
  sha256?: string | null;
  signatureStatus?: SignatureStatus;
  signatureMethod?: SignatureMethod;
  signerName?: string | null;
  fieldIssues?: Partial<
    Record<"fileSizeBytes" | "createdAt" | "modifiedAt" | "sha256", RawFieldIssue>
  >;
};

export type ProcessCollectionOutcome = {
  records: RawProcessRecord[];
  attempted: number;
  completed: number;
  complete: boolean;
  warnings: ScanWarning[];
  limitations: string[];
};

export type ExecutableCollectionOutcome = {
  metadata: RawExecutableMetadata | null;
  warnings: ScanWarning[];
  limitations: string[];
};

/**
 * OS boundary for process inventory. Implementations declare their
 * provenance, so evidence produced through a mocked collector can never be
 * presented as real Windows data.
 */
export interface ProcessInventoryCollector {
  readonly provenance: CollectorProvenance;
  readonly scannerVersion: string;
  collectProcesses(context: CollectionContext): Promise<ProcessCollectionOutcome>;
}

export interface ExecutableMetadataCollector {
  readonly provenance: CollectorProvenance;
  collectExecutableMetadata(input: {
    executablePath: string;
    context: CollectionContext;
  }): Promise<ExecutableCollectionOutcome>;
}

/**
 * Raw, source-level emulator observation. The collector assigns the family
 * and discovery source; merging into installations happens during
 * normalization so duplicate evidence is never stored twice.
 */
export type RawEmulatorObservation = {
  family: EmulatorFamily;
  source: EmulatorDiscoverySource;
  displayName?: string | null;
  observedVersion?: string | null;
  installPath?: string | null;
  registryKey?: string | null;
  /**
   * True when the install path was not stated by the source itself but
   * inferred from a vendor default directory that carries the product marker.
   * The evidence keeps this distinction so the path is never presented as
   * something the registry actually reported.
   */
  installPathInferred?: boolean;
};

export type RawEmulatorSourceStatus = {
  source: EmulatorDiscoverySource;
  available: boolean;
  detail?: string | null;
};

export type RawEmulatorDiscovery = {
  observations: RawEmulatorObservation[];
  sourceStatuses: RawEmulatorSourceStatus[];
  warnings: ScanWarning[];
};

/**
 * OS boundary for read-only emulator discovery. Implementations declare
 * their provenance, so mocked observations can never be presented as real
 * Windows registry data.
 */
export interface EmulatorDiscoveryCollector {
  readonly provenance: CollectorProvenance;
  readonly scannerVersion: string;
  discoverEmulators(context: CollectionContext): Promise<RawEmulatorDiscovery>;
}

export type RawEmulatorFileHash = {
  algorithm: "sha256";
  value?: string | null;
  state: EmulatorFileHashState;
  note?: string | null;
};

export type RawEmulatorFileSignature = {
  status: SignatureStatus;
  method: SignatureMethod;
  subject?: string | null;
  issuer?: string | null;
  thumbprint?: string | null;
  rawStatus?: string | null;
  checkedAt?: string;
};

export type RawEmulatorFileRecord = {
  installationEvidenceId: string;
  family: EmulatorFamily;
  relativePath: string;
  path?: string | null;
  pathValidation?: EmulatorFilePathValidation;
  exists?: boolean | null;
  isRegularFile: boolean;
  fileSizeBytes?: number | null;
  createdAt?: string | null;
  modifiedAt?: string | null;
  hash: RawEmulatorFileHash;
  signature: RawEmulatorFileSignature;
  versionInfo?: Partial<EmulatorFileVersionInfo>;
  collectedAt?: string;
  limitations?: string[];
};

export type RawEmulatorFileCollection = {
  records: RawEmulatorFileRecord[];
  installationsConsidered?: number;
  filesSelected?: number;
  filesInspected?: number;
  warnings: ScanWarning[];
  limitations: string[];
};

/**
 * OS boundary for read-only emulator file inspection. The collector selects
 * a small, configured set of files beneath each discovered installation
 * root; it never scans directories recursively or executes collected files.
 */
export interface EmulatorFileCollector {
  readonly provenance: CollectorProvenance;
  readonly scannerVersion: string;
  collectEmulatorFiles(input: {
    installations: readonly EmulatorInstallationEvidence[];
    context: CollectionContext;
  }): Promise<RawEmulatorFileCollection>;
}

export type RawSecurityObservation = {
  category: SecurityObservationCategory;
  label: string;
  value: string | null;
  valueStatus: SecurityObservationValueStatus;
  source: SecuritySourceName;
  completeness: SecurityObservationCompleteness;
  detail?: string | null;
  limitations?: string[];
};

export type RawSecuritySourceStatus = {
  source: SecuritySourceName;
  status: SecuritySourceStatus;
  detail?: string | null;
};

export type RawSecurityInspection = {
  observations: RawSecurityObservation[];
  sourceStatuses: RawSecuritySourceStatus[];
  warnings: ScanWarning[];
  limitations: string[];
};

/**
 * OS boundary for read-only Windows security posture inspection. It may read
 * Defender/provider status and exclusion metadata, but it must never modify
 * protection settings, execute collected strings, or require elevation.
 */
export interface SecurityPostureCollector {
  readonly provenance: CollectorProvenance;
  readonly scannerVersion: string;
  inspectSecurity(context: CollectionContext): Promise<RawSecurityInspection>;
}

export type RawStartupEntry = {
  source: StartupSourceName;
  category: StartupEntryCategory;
  entryType: StartupEntryType;
  name: string;
  location: string;
  command?: string | null;
  executablePath?: string | null;
  arguments?: string | null;
  workingDirectory?: string | null;
  targetScope?: StartupTargetScope;
  parseStatus?: StartupParseStatus;
  collectionStatus?: StartupCollectionStatus;
  enabled?: boolean | null;
  triggerSummary?: string | null;
  fileSizeBytes?: number | null;
  modifiedAt?: string | null;
  sourceApi?: string | null;
  collectedAt?: string | null;
  limitations?: string[];
};

export type RawStartupSourceStatus = {
  source: StartupSourceName;
  status: StartupSourceStatus;
  detail?: string | null;
};

export type RawStartupInspection = {
  entries: RawStartupEntry[];
  sourceStatuses: RawStartupSourceStatus[];
  warnings: ScanWarning[];
  limitations: string[];
};

/**
 * OS boundary for read-only startup and persistence inspection. It may read
 * bounded Run/RunOnce values, direct Startup-folder items and third-party task
 * metadata. It must never execute a collected command, follow a shortcut
 * target, modify the registry or tasks, or require elevation.
 */
export interface StartupPersistenceCollector {
  readonly provenance: CollectorProvenance;
  readonly scannerVersion: string;
  inspectStartup(context: CollectionContext): Promise<RawStartupInspection>;
}

export type BaselineLoadResult = {
  catalog: EmulatorBaselineCatalog;
  state: BaselineState;
  warnings: ScanWarning[];
};

/**
 * Read-only source of baseline references. Implementations must never create,
 * modify or automatically trust a reference; they only report what exists and
 * how it was verified.
 */
export interface BaselineProvider {
  loadBaselines(context: CollectionContext): Promise<BaselineLoadResult>;
}

export type ScannerFeatureAvailability = {
  available: boolean;
  reason: string | null;
};

export type ScannerCapabilities = {
  platform: string;
  osSupported: boolean;
  collectorProvenance: CollectorProvenance | null;
  scannerVersion: string | null;
  features: {
    processInventory: ScannerFeatureAvailability;
    executableMetadata: ScannerFeatureAvailability;
    sha256Hashing: ScannerFeatureAvailability;
    signatureVerification: ScannerFeatureAvailability;
    emulatorDiscovery: ScannerFeatureAvailability;
    emulatorFileIntegrity: ScannerFeatureAvailability;
    baselineComparison: ScannerFeatureAvailability;
    securityPosture: ScannerFeatureAvailability;
    startupPersistence: ScannerFeatureAvailability;
  };
  limitations: string[];
};

export interface ScannerCapabilityProvider {
  detectCapabilities(): Promise<ScannerCapabilities>;
}

export type NormalizedCollection = {
  processes: ProcessEvidence[];
  warnings: ScanWarning[];
  limitations: string[];
};

export type FindingEvaluationInput = {
  scanId: string;
  processes: readonly ProcessEvidence[];
};

export type FindingDraft = Omit<
  Finding,
  "findingId" | "scanId" | "ruleId" | "gameProfile" | "ruleSetVersion" | "createdAt"
>;

/**
 * Deterministic finding generation boundary. Rules only produce drafts from
 * normalized evidence; identity, scan linkage and timestamps are assigned by
 * the orchestrator. A scan with zero rules produced zero findings is valid.
 */
export interface FindingRule {
  readonly id: string;
  readonly category: Finding["category"];
  /**
   * Phase 3B — the version of the rule set this rule belongs to. It is
   * persisted with every finding so a result can always be explained by the
   * rule version that produced it.
   */
  readonly ruleSetVersion?: string;
  /**
   * Phase 3B — the game profiles this rule applies to. `null` means the rule
   * is shared and applies to every profile.
   */
  readonly applicableGameProfiles?: readonly ScanGameProfile[] | null;
  /** Phase 3B — the evidence categories the rule needs to run. */
  readonly requiredEvidenceCategories?: readonly string[];
  evaluate(input: FindingEvaluationInput): FindingDraft[];
}

export type StartScanResult = {
  scanId: string;
  status: ScanLifecycleStatus;
  /** Phase 3A: the validated game profile of the scan. */
  gameProfile: ScanGameProfile | null;
};

export interface ScanOrchestrator {
  startScan(request: ScanRequest): Promise<StartScanResult>;
  cancelScan(scanId: string): Promise<StartScanResult>;
}

/**
 * Persistence boundary for scan jobs and evidence. Implementations must be
 * idempotent for repeated appends of the same evidenceId/findingId and must
 * resolve only after the write is durable.
 */
export interface ScanPersistencePort {
  createJob(job: ScanJob): Promise<void>;
  updateJob(scanId: string, patch: Partial<ScanJob>): Promise<void>;
  getJob(scanId: string): Promise<ScanJob | null>;
  listJobs(input: { limit: number }): Promise<ScanJob[]>;
  /**
   * Finds the newest completed scan created before the supplied scan. Failed,
   * cancelled, queued and running scans are never used as ordinary baselines.
   */
  findPreviousCompletedScan(input: {
    scanId: string;
    createdAt: string;
  }): Promise<ScanJob | null>;
  appendProcessEvidence(scanId: string, processes: readonly ProcessEvidence[]): Promise<void>;
  appendFindings(scanId: string, findings: readonly Finding[]): Promise<void>;
  listProcessEvidence(scanId: string, input: { limit: number; offset: number }): Promise<ProcessEvidence[]>;
  listFindings(scanId: string): Promise<Finding[]>;
  /**
   * Emulator discovery is stored separately from process evidence so the
   * meaning of the process evidence count never changes. Appends are
   * idempotent by evidenceId; saving a discovery result is idempotent by
   * scanId.
   */
  appendEmulatorEvidence(scanId: string, installations: readonly EmulatorInstallationEvidence[]): Promise<void>;
  listEmulatorEvidence(scanId: string): Promise<EmulatorInstallationEvidence[]>;
  saveEmulatorDiscovery(scanId: string, discovery: EmulatorDiscoveryResult): Promise<void>;
  getEmulatorDiscovery(scanId: string): Promise<EmulatorDiscoveryResult | null>;
  /**
   * File evidence is stored in its own table so neither process evidence nor
   * emulator installation counts change meaning. Appends are idempotent by
   * evidenceId.
   */
  appendEmulatorFileEvidence(scanId: string, files: readonly EmulatorFileEvidence[]): Promise<void>;
  listEmulatorFileEvidence(
    scanId: string,
    input: { limit: number; offset: number; installationEvidenceId?: string | null },
  ): Promise<EmulatorFileEvidence[]>;
  /**
   * Baseline provenance is stored per scan so an assessment can always be
   * explained later, even if the local baseline file changes. Saving is
   * idempotent per scan; integrity assessment appends are idempotent by
   * assessmentId.
   */
  saveBaselineState(scanId: string, state: BaselineState): Promise<void>;
  getBaselineState(scanId: string): Promise<BaselineState | null>;
  appendIntegrityAssessments(
    scanId: string,
    assessments: readonly FileIntegrityAssessment[],
  ): Promise<void>;
  listIntegrityAssessments(
    scanId: string,
    input: { limit: number; offset: number },
  ): Promise<FileIntegrityAssessment[]>;
  /**
   * Security posture is stored separately from process/emulator evidence so
   * no existing count changes meaning. Saving is idempotent per scan;
   * observation appends are idempotent by observationId.
   */
  saveSecurityPosture(scanId: string, posture: SecurityPosture): Promise<void>;
  getSecurityPosture(scanId: string): Promise<SecurityPosture | null>;
  appendSecurityObservations(
    scanId: string,
    observations: readonly SecurityObservation[],
  ): Promise<void>;
  listSecurityObservations(
    scanId: string,
    input: { limit: number; offset: number },
  ): Promise<SecurityObservation[]>;
  /**
   * Startup evidence is stored separately from process/emulator/security
   * evidence so existing counts never change meaning. Saving is idempotent
   * per scan; entry appends are idempotent by entryId.
   */
  saveStartupInspection(scanId: string, inspection: StartupInspection): Promise<void>;
  getStartupInspection(scanId: string): Promise<StartupInspection | null>;
  appendStartupEntries(scanId: string, entries: readonly StartupEntry[]): Promise<void>;
  listStartupEntries(
    scanId: string,
    input: { limit: number; offset: number },
  ): Promise<StartupEntry[]>;
  /**
   * Historical comparison is stored separately from evidence. Saving is
   * idempotent per current scan and change appends are idempotent by
   * changeId; the comparison and its changes are written atomically.
   */
  saveHistoryComparison(
    scanId: string,
    comparison: HistoryComparison,
    changes: readonly HistoryChange[],
  ): Promise<void>;
  getHistoryComparison(scanId: string): Promise<HistoryComparison | null>;
  listHistoryChanges(
    scanId: string,
    input: { limit: number; offset: number },
  ): Promise<HistoryChange[]>;
  /**
   * Phase 2C.4 module status. One row per (scan, module) pair: the honest
   * outcome of that module, what it observed, why it was skipped and how long
   * it actually took. Writes are idempotent upserts, so a module can move
   * PENDING -> RUNNING -> terminal status without duplicating rows.
   */
  saveScanModuleStatus(status: ScanModuleStatusRecord): Promise<void>;
  listScanModuleStatuses(scanId: string): Promise<ScanModuleStatusRecord[]>;
  /**
   * Phase 2D.1 — AI analysis metadata. The scanner evidence is referenced by
   * evidence ID only; it is never copied into the analysis record.
   */
  saveScanAnalysis(analysis: ScanAiAnalysis): Promise<void>;
  getScanAnalysis(analysisId: string): Promise<ScanAiAnalysis | null>;
  listScanAnalyses(
    scanId: string,
    input: { limit: number; offset: number },
  ): Promise<ScanAiAnalysis[]>;
  /**
   * Phase 2D.3 — the investigation report. One report per (scan, schema
   * version); saving is an idempotent upsert so a repeated generation request
   * never duplicates a report.
   */
  saveInvestigationReport(report: InvestigationReport): Promise<void>;
  getInvestigationReport(
    scanId: string,
    schemaVersion: number,
  ): Promise<InvestigationReport | null>;
  /**
   * Phase 4A — the per-source evidence coverage of a scan. One row per
   * (scan, source); writing the same source again replaces its record.
   */
  saveEvidenceCoverage(records: readonly ScanEvidenceCoverage[]): Promise<void>;
  listEvidenceCoverage(scanId: string): Promise<ScanEvidenceCoverage[]>;
  /**
   * Phase 4C — the user baseline lifecycle. A baseline is created from a
   * completed scan after an explicit confirmation, and it is never replaced
   * silently.
   */
  saveBaseline(baseline: Baseline, entries: readonly BaselineEntry[]): Promise<void>;
  getBaseline(baselineId: string): Promise<Baseline | null>;
  getActiveBaseline(): Promise<Baseline | null>;
  listBaselineEntries(baselineId: string): Promise<BaselineEntry[]>;
  retireBaseline(baselineId: string, retiredAt: string): Promise<void>;
  saveBaselineComparison(comparison: BaselineComparison): Promise<void>;
  getBaselineComparison(
    scanId: string,
    baselineId: string,
  ): Promise<BaselineComparison | null>;
  /**
   * Appends console events to a scan. The sequence number is assigned by
   * the store, so concurrently appended events can never collide.
   */
  appendScanEvents(scanId: string, events: readonly ScanEventInput[]): Promise<void>;
  /** Returns events with seq greater than afterSeq, ordered ascending. */
  listScanEvents(scanId: string, input: { afterSeq: number; limit: number }): Promise<ScanEvent[]>;
}
