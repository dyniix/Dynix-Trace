import type {
  EmulatorDiscoveryResult,
  EmulatorInstallationEvidence,
  ScanGameProfile,
} from "../contracts.ts";
import { EMULATOR_TARGETS } from "../contracts.ts";
import {
  gameProfileDefinition,
  isCollectorApplicable,
  type CoverageStatus,
  type EmulatorCompatibilityStatus,
} from "../game-profiles.ts";

/**
 * Phase 4A — the evidence coverage model.
 *
 * Coverage is recorded per *evidence source*, not per module: every source
 * states whether it was collected, when, how long it took, how many records
 * it produced, why it failed (when it did) and whether it was required for
 * the selected profile. A missing source is never reported as a clean
 * result.
 */

export type EvidenceCoverageRecord = {
  scanId: string;
  sourceId: string;
  label: string;
  status: CoverageStatus;
  required: boolean;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  evidenceCount: number;
  failureReason: string | null;
  limitations: string[];
  /** Free-form, profile-specific facts (for example the emulator facts). */
  details: Record<string, string | number | boolean | null>;
};

export type CoverageSummary = {
  total: number;
  complete: number;
  partial: number;
  missing: number;
  failed: number;
  requiredMissing: number;
};

const MISSING_STATUSES: ReadonlySet<CoverageStatus> = new Set([
  "NOT_IMPLEMENTED",
  "UNSUPPORTED",
  "UNAVAILABLE",
  "PERMISSION_DENIED",
  "FAILED",
  "SKIPPED",
]);

export function summarizeCoverage(records: readonly EvidenceCoverageRecord[]): CoverageSummary {
  const summary: CoverageSummary = {
    total: records.length,
    complete: 0,
    partial: 0,
    missing: 0,
    failed: 0,
    requiredMissing: 0,
  };
  for (const record of records) {
    if (record.status === "COMPLETE") summary.complete += 1;
    else if (record.status === "PARTIAL") summary.partial += 1;
    else if (record.status === "FAILED") summary.failed += 1;
    if (MISSING_STATUSES.has(record.status)) {
      summary.missing += 1;
      if (record.required) summary.requiredMissing += 1;
    }
  }
  return summary;
}

/**
 * Derives the emulator facts of one installation: what was found, how it was
 * found, whether it is a supported target and what evidence is missing.
 */
export function emulatorCoverageDetails(
  installation: EmulatorInstallationEvidence,
  targetVersion: string,
): {
  compatibilityStatus: EmulatorCompatibilityStatus;
  details: Record<string, string | number | boolean | null>;
  missingEvidence: string[];
} {
  const observed = installation.observedVersion;
  const path = installation.installPath;
  const details: Record<string, string | number | boolean | null> = {
    product: installation.productName,
    family: installation.family,
    observedVersion: observed,
    targetVersion,
    installPath: path,
    registryKey: installation.registryKey,
    detectionMethod: installation.observations[0]?.source ?? "unknown",
    installationCategory: installation.category,
  };
  const missingEvidence: string[] = [];
  if (observed === null) {
    missingEvidence.push("The installed version could not be read.");
  }
  if (path === null) {
    missingEvidence.push("No confirmed installation path is available.");
  }
  let compatibilityStatus: EmulatorCompatibilityStatus = "UNVERIFIED";
  if (observed !== null) {
    const observedParts = observed.split(".");
    const targetParts = targetVersion.split(".");
    const targetMajor = Number(targetParts[0]);
    const matches =
      targetVersion === "any" ||
      (Number.isInteger(targetMajor) && Number(observedParts[0]) === targetMajor);
    compatibilityStatus = matches ? "SUPPORTED_TARGET" : "VERSION_MISMATCH";
    if (compatibilityStatus === "VERSION_MISMATCH") {
      missingEvidence.push(
        `The installed version (${observed}) is not the supported target (${targetVersion}).`,
      );
    }
  }
  details.compatibilityStatus = compatibilityStatus;
  return { compatibilityStatus, details, missingEvidence };
}

export type CoverageInputs = {
  scanId: string;
  profile: ScanGameProfile | null;
  processCount: number;
  inspectionCount: number;
  discovery: EmulatorDiscoveryResult | null;
  installations: readonly EmulatorInstallationEvidence[];
  fileCount: number;
  baselineStatus: string | null;
  securityStatus: string | null;
  securityObservations: number;
  startupStatus: string | null;
  startupEntries: number;
  historyStatus: string | null;
  warnings: readonly string[];
};

function statusOf(value: string | null): CoverageStatus {
  if (value === null) return "UNAVAILABLE";
  if (value === "COMPLETED") return "COMPLETE";
  if (value === "PARTIAL") return "PARTIAL";
  if (value === "UNAVAILABLE") return "UNAVAILABLE";
  if (value === "CANCELLED") return "SKIPPED";
  if (value === "FAILED") return "FAILED";
  return "PARTIAL";
}

function targetVersionFor(family: string): string {
  const target = EMULATOR_TARGETS.find((entry) => entry.family === family);
  return target?.targetVersion ?? "unknown";
}

/**
 * Builds the per-source coverage of one scan.
 *
 * The result is honest by construction: a source that was not applicable to
 * the profile is `UNSUPPORTED`, a source that could not run is `UNAVAILABLE`
 * or `SKIPPED`, a source that failed is `FAILED`, and only a source that
 * actually produced its evidence is `COMPLETE`.
 */
export function buildEvidenceCoverage(inputs: CoverageInputs): EvidenceCoverageRecord[] {
  const records: EvidenceCoverageRecord[] = [];
  const definition = inputs.profile === null ? null : gameProfileDefinition(inputs.profile);
  const requiredIds = new Set(
    (definition?.requiredEvidenceSources ?? []).map((source) => source.id),
  );

  // 1. Process inventory — always collected, never profile specific.
  records.push({
    scanId: inputs.scanId,
    sourceId: "process-inventory",
    label: "Windows process inventory",
    status: inputs.processCount > 0 ? "COMPLETE" : "PARTIAL",
    required: true,
    startedAt: null,
    completedAt: null,
    durationMs: null,
    evidenceCount: inputs.processCount,
    failureReason:
      inputs.processCount > 0
        ? null
        : "No process evidence was collected during this scan.",
    limitations: [
      "Process metadata is a point-in-time observation; processes that exit before the inventory are not represented.",
    ],
    details: { inspectionCount: inputs.inspectionCount },
  });

  // 2. Emulator discovery — only for the emulator profiles.
  const emulatorApplicable = isCollectorApplicable(inputs.profile, "emulator-discovery");
  if (!emulatorApplicable) {
    records.push({
      scanId: inputs.scanId,
      sourceId: "emulator-installation",
      label: "Emulator installation discovery",
      status: "UNSUPPORTED",
      required: requiredIds.has("emulator-installation"),
      startedAt: null,
      completedAt: null,
      durationMs: null,
      evidenceCount: 0,
      failureReason:
        "This profile does not use an Android emulator, so emulator discovery was not run.",
      limitations: ["Emulator evidence is not collected for desktop game profiles."],
      details: { profile: inputs.profile },
    });
  } else {
    const discoveryStatus =
      inputs.discovery === null
        ? "UNAVAILABLE"
        : inputs.discovery.status === "COMPLETED"
          ? "COMPLETE"
          : inputs.discovery.status === "PARTIAL"
            ? "PARTIAL"
            : "FAILED";
    records.push({
      scanId: inputs.scanId,
      sourceId: "emulator-installation",
      label: "Emulator installation discovery",
      status: discoveryStatus,
      required: requiredIds.has("emulator-installation"),
      startedAt: inputs.discovery?.startedAt ?? null,
      completedAt: inputs.discovery?.completedAt ?? null,
      durationMs: null,
      evidenceCount: inputs.installations.length,
      failureReason:
        discoveryStatus === "COMPLETE"
          ? null
          : "The emulator discovery did not complete for this scan.",
      limitations:
        discoveryStatus === "COMPLETE"
          ? ["An emulator installation is normal software and is never a finding by itself."]
          : [],
      details: {
        discoveredProducts: inputs.installations
          .map((installation) => installation.productName)
          .join(", "),
        sourcesUnavailable: inputs.discovery?.sourcesUnavailable.length ?? 0,
      },
    });

    // 2b. Per-installation compatibility facts.
    for (const installation of inputs.installations) {
      const facts = emulatorCoverageDetails(
        installation,
        targetVersionFor(installation.family),
      );
      records.push({
        scanId: inputs.scanId,
        sourceId: `emulator-installation:${installation.family}`,
        label: `Emulator ${installation.productName}`,
        status: facts.compatibilityStatus === "SUPPORTED_TARGET" ? "COMPLETE" : "PARTIAL",
        required: requiredIds.has("emulator-installation"),
        startedAt: installation.discoveredAt,
        completedAt: installation.discoveredAt,
        durationMs: null,
        evidenceCount: 1,
        failureReason:
          facts.missingEvidence.length > 0 ? facts.missingEvidence.join(" ") : null,
        limitations:
          facts.compatibilityStatus === "VERSION_MISMATCH"
            ? [
                "The installed emulator version is not the supported target, so the file inspection for this installation is not comparable.",
              ]
            : [],
        details: facts.details,
      });
    }
  }

  // 3. Emulator file integrity.
  const fileApplicable = isCollectorApplicable(inputs.profile, "emulator-file-integrity");
  const confirmedPath = inputs.installations.some(
    (installation) => installation.installPath !== null,
  );
  records.push({
    scanId: inputs.scanId,
    sourceId: "emulator-file-integrity",
    label: "Emulator core file integrity",
    status: !fileApplicable
      ? "UNSUPPORTED"
      : inputs.fileCount > 0
        ? "COMPLETE"
        : confirmedPath
          ? "PARTIAL"
          : "UNAVAILABLE",
    required: false,
    startedAt: null,
    completedAt: null,
    durationMs: null,
    evidenceCount: inputs.fileCount,
    failureReason:
      !fileApplicable
        ? "This profile does not use an Android emulator, so no emulator file was inspected."
        : inputs.fileCount === 0
          ? "No emulator file could be inspected because no installation has a confirmed path."
          : null,
    limitations:
      inputs.fileCount === 0
        ? ["No file conclusion can be drawn when no file was inspected."]
        : [],
    details: { inspectedFiles: inputs.fileCount },
  });

  // 4. Trusted baseline comparison.
  const baselineApplicable = isCollectorApplicable(inputs.profile, "trusted-baseline");
  records.push({
    scanId: inputs.scanId,
    sourceId: "trusted-baseline",
    label: "Trusted baseline comparison",
    status: !baselineApplicable
      ? "UNSUPPORTED"
      : inputs.baselineStatus === null
        ? "SKIPPED"
        : inputs.baselineStatus === "VERIFIED_AVAILABLE"
          ? "COMPLETE"
          : inputs.baselineStatus === "NO_VERIFIED_BASELINE_AVAILABLE"
            ? "UNAVAILABLE"
            : "FAILED",
    required: false,
    startedAt: null,
    completedAt: null,
    durationMs: null,
    evidenceCount: 0,
    failureReason:
      inputs.baselineStatus === null
        ? "No file evidence was collected, so no baseline comparison was performed."
        : inputs.baselineStatus === "NO_VERIFIED_BASELINE_AVAILABLE"
          ? "No verified baseline reference is available; the comparison stays informational."
          : null,
    limitations: [
      "A missing or unverified baseline never proves that a file is unmodified.",
    ],
    details: { baselineStatus: inputs.baselineStatus },
  });

  // 5. Windows security posture.
  const securityApplicable = isCollectorApplicable(inputs.profile, "security-posture");
  records.push({
    scanId: inputs.scanId,
    sourceId: "security-posture",
    label: "Windows Defender posture",
    status: !securityApplicable ? "UNSUPPORTED" : statusOf(inputs.securityStatus),
    required: false,
    startedAt: null,
    completedAt: null,
    durationMs: null,
    evidenceCount: inputs.securityObservations,
    failureReason:
      !securityApplicable
        ? "This profile does not use the security posture collector."
        : inputs.securityStatus === null
          ? "The security posture collector did not run for this scan."
          : null,
    limitations: [
      "A Defender exclusion is configuration, never evidence of cheating.",
    ],
    details: { postureStatus: inputs.securityStatus },
  });

  // 6. Startup inventory.
  const startupApplicable = isCollectorApplicable(inputs.profile, "startup-persistence");
  records.push({
    scanId: inputs.scanId,
    sourceId: "startup-inventory",
    label: "Startup and persistence inventory",
    status: !startupApplicable ? "UNSUPPORTED" : statusOf(inputs.startupStatus),
    required: false,
    startedAt: null,
    completedAt: null,
    durationMs: null,
    evidenceCount: inputs.startupEntries,
    failureReason:
      !startupApplicable
        ? "This profile does not use the startup collector."
        : inputs.startupStatus === null
          ? "The startup collector did not run for this scan."
          : null,
    limitations: [
      "A startup entry is normal on Windows and is never evidence of cheating by itself.",
      "Startup coverage is bounded to the documented autorun sources.",
    ],
    details: { inspectionStatus: inputs.startupStatus },
  });

  return records;
}
