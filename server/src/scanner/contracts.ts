import { z } from "zod";
import { FINDING_CATEGORIES, FINDING_SEVERITIES } from "../domain.ts";
import { AppError } from "../errors.ts";
import { SCAN_LIFECYCLE_STATUSES } from "./lifecycle.ts";

export const COLLECTOR_PROVENANCE = ["windows-native", "mocked"] as const;
export type CollectorProvenance = (typeof COLLECTOR_PROVENANCE)[number];

/* ------------------------------------------------------------------ *
 * Phase 2B.3 — trusted baseline & deterministic integrity vocabulary
 * ------------------------------------------------------------------ */

export const BASELINE_SCHEMA_VERSION = 1 as const;

export const BASELINE_TRUST_STATES = [
  "VERIFIED_REFERENCE",
  "LOCALLY_OBSERVED_UNVERIFIED",
  "USER_IMPORTED_UNVERIFIED",
  "INVALID_INCOMPLETE",
] as const;
export type BaselineTrustState = (typeof BASELINE_TRUST_STATES)[number];

export const BASELINE_REFERENCE_PROVENANCES = [
  "vendor-publication",
  "independent-verification",
  "administrator-import",
  "test-fixture",
] as const;
export type BaselineReferenceProvenance = (typeof BASELINE_REFERENCE_PROVENANCES)[number];

export const BASELINE_VERIFICATION_METHODS = [
  "vendor-published-hash",
  "reproducible-hash-check",
  "administrator-import",
  "test-fixture",
  "none",
] as const;
export type BaselineVerificationMethod = (typeof BASELINE_VERIFICATION_METHODS)[number];

export const BASELINE_CONFIDENCES = ["HIGH", "MEDIUM", "LOW", "UNKNOWN"] as const;
export type BaselineConfidence = (typeof BASELINE_CONFIDENCES)[number];

export const BASELINE_CATALOG_PROVENANCES = ["builtin-empty", "local-import"] as const;
export type BaselineCatalogProvenance = (typeof BASELINE_CATALOG_PROVENANCES)[number];

export const BASELINE_AVAILABILITY_STATUSES = [
  "VERIFIED_AVAILABLE",
  "NO_VERIFIED_BASELINE_AVAILABLE",
  "UNAVAILABLE",
] as const;
export type BaselineAvailabilityStatus = (typeof BASELINE_AVAILABILITY_STATUSES)[number];

export const INTEGRITY_CLASSIFICATIONS = [
  "INTEGRITY_MATCH",
  "INTEGRITY_MISMATCH",
  "LEGITIMATE_UPDATE_MISMATCH",
  "UNVERIFIED_FILE",
  "SIGNATURE_ANOMALY",
  "MISSING_EXPECTED_FILE",
  "BASELINE_CONFLICT",
  "INSUFFICIENT_EVIDENCE",
  "COLLECTION_WARNING",
] as const;
export type IntegrityClassification = (typeof INTEGRITY_CLASSIFICATIONS)[number];

export const INTEGRITY_COMPARISON_STATUSES = [
  "MATCHED_VERIFIED",
  "MISMATCHED_VERIFIED",
  "MATCHED_UNVERIFIED",
  "MISMATCHED_UNVERIFIED",
  "NO_REFERENCE",
  "INCOMPLETE",
  "MISSING",
  "CONFLICT",
] as const;
export type IntegrityComparisonStatus = (typeof INTEGRITY_COMPARISON_STATUSES)[number];

/**
 * How confidently a piece of evidence is known. UNKNOWN and the access
 * statuses below must never be reported as a known value.
 *
 * - OBSERVED: read directly from the operating system during collection.
 * - VERIFIED: confirmed through an authoritative source (for example an OS
 *   signature API) rather than a single field read.
 * - INFERRED: derived from other observed data; the derivation must be
 *   stated, it is not a direct observation.
 * - UNKNOWN: could not be determined.
 */
export const EVIDENCE_INFORMATION_LEVELS = [
  "OBSERVED",
  "VERIFIED",
  "INFERRED",
  "UNKNOWN",
] as const;
export type EvidenceInformationLevel = (typeof EVIDENCE_INFORMATION_LEVELS)[number];

/**
 * Field-level verification/access status. Beyond the information levels:
 *
 * - UNAVAILABLE: the platform or engine cannot provide this field at all.
 * - ACCESS_DENIED: the operating system refused access for this field.
 * - NOT_APPLICABLE: the field does not apply to this record.
 * - PROCESS_EXITED: the process disappeared during collection, so the field
 *   could not be read while it was alive.
 */
export const EVIDENCE_FIELD_STATUSES = [
  ...EVIDENCE_INFORMATION_LEVELS,
  "UNAVAILABLE",
  "ACCESS_DENIED",
  "NOT_APPLICABLE",
  "PROCESS_EXITED",
] as const;
export type EvidenceFieldStatus = (typeof EVIDENCE_FIELD_STATUSES)[number];

const VALUE_BEARING_STATUSES: readonly EvidenceFieldStatus[] = [
  "OBSERVED",
  "VERIFIED",
  "INFERRED",
];

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const isoUtc = z.string().regex(ISO_UTC_PATTERN, "Expected an ISO-8601 UTC timestamp.");

export const SCAN_PROGRESS_STAGES = [
  "INITIALIZING",
  "DISCOVERING_EMULATORS",
  "ENUMERATING_PROCESSES",
  "COLLECTING_PROCESS_METADATA",
  "INSPECTING_EXECUTABLES",
  "PERSISTING_EVIDENCE",
  "FINALIZING",
] as const;
export type ScanProgressStage = (typeof SCAN_PROGRESS_STAGES)[number];

export const scanProgressSchema = z
  .strictObject({
    stage: z.enum(SCAN_PROGRESS_STAGES),
    stageIndex: z.number().int().min(0).max(SCAN_PROGRESS_STAGES.length - 1),
    totalStages: z.literal(SCAN_PROGRESS_STAGES.length),
  })
  .superRefine((progress, ctx) => {
    if (progress.stageIndex !== SCAN_PROGRESS_STAGES.indexOf(progress.stage)) {
      ctx.addIssue({
        code: "custom",
        path: ["stageIndex"],
        message: "stageIndex must match the position of stage.",
      });
    }
  });
export type ScanProgress = z.infer<typeof scanProgressSchema>;

export const SCAN_WARNING_CODES = [
  "PROCESS_ACCESS_DENIED",
  "PROCESS_EXITED_DURING_COLLECTION",
  "EXECUTABLE_PATH_UNAVAILABLE",
  "EXECUTABLE_METADATA_UNAVAILABLE",
  "HASH_FAILED",
  "HASH_UNAVAILABLE",
  "SIGNATURE_CHECK_UNAVAILABLE",
  "SIGNATURE_CHECK_UNSUPPORTED",
  "RAW_RECORD_INVALID",
  "PARTIAL_INVENTORY",
  "EMULATOR_DISCOVERY_FAILED",
  "EMULATOR_DISCOVERY_PARTIAL",
  "EMULATOR_SOURCE_UNAVAILABLE",
  "EMULATOR_VERSION_CONFLICT",
  "EMULATOR_VERSION_UNRESOLVED",
  "EMULATOR_PATH_INVALID",
  "EMULATOR_FILE_COLLECTION_FAILED",
  "EMULATOR_FILE_PATH_REJECTED",
  "EMULATOR_FILE_UNAVAILABLE",
  "EMULATOR_FILE_ACCESS_DENIED",
  "EMULATOR_FILE_HASH_FAILED",
  "EMULATOR_FILE_CHANGED",
  "EMULATOR_FILE_SIZE_LIMIT",
  "EMULATOR_FILE_SIGNATURE_UNAVAILABLE",
  "EMULATOR_FILE_TIMEOUT",
  "EMULATOR_FILE_DUPLICATE",
  "BASELINE_LOAD_FAILED",
  "BASELINE_SCHEMA_INVALID",
  "BASELINE_ENTRY_INVALID",
  "BASELINE_CONFLICT_DETECTED",
  "SECURITY_INSPECTION_FAILED",
  "SECURITY_SOURCE_UNAVAILABLE",
  "SECURITY_SOURCE_ACCESS_DENIED",
  "SECURITY_QUERY_INVALID",
  "SECURITY_EXCLUSION_LIMIT",
  "SECURITY_OBSERVATION_LIMIT",
  "STARTUP_INSPECTION_FAILED",
  "STARTUP_SOURCE_UNAVAILABLE",
  "STARTUP_SOURCE_ACCESS_DENIED",
  "STARTUP_QUERY_INVALID",
  "STARTUP_ENTRY_LIMIT",
  "STARTUP_ENTRY_INVALID",
  "STARTUP_SHORTCUT_BROKEN",
  "STARTUP_SHORTCUT_UNRESOLVED",
  "STARTUP_TASK_LIMIT",
  "STARTUP_COMMAND_REDACTED",
  "STARTUP_PARSE_UNRESOLVED",
  "HISTORY_COMPARISON_FAILED",
] as const;
export type ScanWarningCode = (typeof SCAN_WARNING_CODES)[number];

export const scanWarningSchema = z.strictObject({
  code: z.enum(SCAN_WARNING_CODES),
  message: z.string().min(1).max(300),
  occurrences: z.number().int().min(1),
});
export type ScanWarning = z.infer<typeof scanWarningSchema>;

type EvidenceFieldShape = {
  value: unknown;
  status: EvidenceFieldStatus;
  note?: string | undefined;
};

function checkEvidenceFieldConsistency(
  field: EvidenceFieldShape,
  ctx: z.RefinementCtx,
): void {
  const hasValue = field.value !== null && field.value !== undefined;
  const expectsValue = VALUE_BEARING_STATUSES.includes(field.status);
  if (expectsValue && !hasValue) {
    ctx.addIssue({
      code: "custom",
      path: ["value"],
      message: "A value is required when the status is OBSERVED, VERIFIED or INFERRED.",
    });
  }
  if (!expectsValue && hasValue) {
    ctx.addIssue({
      code: "custom",
      path: ["value"],
      message: "A value must not be present when the status carries no known value.",
    });
  }
}

export const EVIDENCE_VALUE_KINDS = ["string", "number", "timestamp", "hash"] as const;
export type EvidenceValueKind = (typeof EVIDENCE_VALUE_KINDS)[number];

function valueSchemaFor(kind: EvidenceValueKind) {
  switch (kind) {
    case "string":
      return z.string().min(1).max(600).nullable();
    case "number":
      return z.number().int().min(0).nullable();
    case "timestamp":
      return isoUtc.nullable();
    case "hash":
      return z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable();
  }
}

export function evidenceFieldSchema(kind: EvidenceValueKind) {
  return z
    .strictObject({
      value: valueSchemaFor(kind),
      status: z.enum(EVIDENCE_FIELD_STATUSES),
      note: z.string().min(1).max(300).optional(),
    })
    .superRefine(checkEvidenceFieldConsistency);
}

export type EvidenceField<T> = {
  value: T;
  status: EvidenceFieldStatus;
  note?: string;
};

export const SIGNATURE_STATUSES = [
  "VALID",
  "INVALID",
  "UNSIGNED",
  "UNKNOWN",
  "UNAVAILABLE",
  "ACCESS_DENIED",
  "FILE_MISSING",
] as const;
export type SignatureStatus = (typeof SIGNATURE_STATUSES)[number];

export const SIGNATURE_METHODS = ["windows-authenticode", "mock", "none"] as const;
export type SignatureMethod = (typeof SIGNATURE_METHODS)[number];

export const executableSignatureSchema = z
  .strictObject({
    status: z.enum(SIGNATURE_STATUSES),
    method: z.enum(SIGNATURE_METHODS),
    signerName: z.string().min(1).max(200).nullable(),
  })
  .superRefine((signature, ctx) => {
    if (signature.method === "none" && (signature.status === "VALID" || signature.status === "INVALID" || signature.status === "UNSIGNED")) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "A signature result requires a verification method other than none.",
      });
    }
    if (signature.status === "UNSIGNED" && signature.signerName !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["signerName"],
        message: "An unsigned executable has no signer name.",
      });
    }
    if (
      (signature.status === "UNKNOWN" ||
        signature.status === "UNAVAILABLE" ||
        signature.status === "ACCESS_DENIED" ||
        signature.status === "FILE_MISSING") &&
      signature.signerName !== null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["signerName"],
        message: "A signer name must not be claimed when the signature status is " + signature.status + ".",
      });
    }
  });
export type ExecutableSignature = z.infer<typeof executableSignatureSchema>;

export const executableEvidenceSchema = z.strictObject({
  evidenceId: z.string().min(1).max(120),
  path: z.string().min(1).max(600).nullable(),
  fileSizeBytes: evidenceFieldSchema("number"),
  createdAt: evidenceFieldSchema("timestamp"),
  modifiedAt: evidenceFieldSchema("timestamp"),
  sha256: evidenceFieldSchema("hash"),
  signature: executableSignatureSchema,
  limitations: z.array(z.string().min(1).max(300)).max(12),
});
export type ExecutableEvidence = z.infer<typeof executableEvidenceSchema>;

export const processEvidenceSchema = z.strictObject({
  evidenceId: z.string().min(1).max(120),
  scanId: z.string().min(1).max(64),
  processId: z.number().int().min(0),
  parentProcessId: evidenceFieldSchema("number"),
  processName: evidenceFieldSchema("string"),
  executablePath: evidenceFieldSchema("string"),
  processStartTime: evidenceFieldSchema("timestamp"),
  collectionTimestamp: isoUtc,
  executable: executableEvidenceSchema.nullable(),
  source: z.enum(COLLECTOR_PROVENANCE),
  limitations: z.array(z.string().min(1).max(300)).max(12),
});
export type ProcessEvidence = z.infer<typeof processEvidenceSchema>;

export const findingEvidenceReferenceSchema = z.strictObject({
  kind: z.enum(["process", "executable", "emulator-file", "scan"]),
  refId: z.string().min(1).max(120),
  label: z.string().min(1).max(200),
});
export type FindingEvidenceReference = z.infer<typeof findingEvidenceReferenceSchema>;

/**
 * Optional deterministic integrity detail attached to findings produced by the
 * baseline comparison engine. Existing process-rule findings simply omit it.
 * Classification, severity and confidence are deliberately separate fields.
 */
export const findingIntegritySchema = z.strictObject({
  classification: z.enum(INTEGRITY_CLASSIFICATIONS),
  confidence: z.enum(BASELINE_CONFIDENCES),
  baselineReferenceId: z.string().min(1).max(120).nullable(),
  observedFacts: z.array(z.string().min(1).max(300)).max(12),
  referenceFacts: z.array(z.string().min(1).max(300)).max(12),
  recommendedNextStep: z.string().min(1).max(500),
  updatePossible: z.boolean(),
});
export type FindingIntegrity = z.infer<typeof findingIntegritySchema>;

/**
 * Phase 3A — the per-scan game profile.
 *
 * The profile is the validated identity of the target a scan was requested
 * for. It is a strict allowlist: an unknown identifier is rejected, never
 * guessed from a file name, a process name or a heuristic.
 */
export const SCAN_GAME_PROFILES = [
  "minecraft_java",
  "call_of_duty_mobile",
  "free_fire",
  "bgmi",
  "valorant",
] as const;
export type ScanGameProfile = (typeof SCAN_GAME_PROFILES)[number];

/**
 * How a game runs on the target machine. Android-emulator games and desktop
 * games have different execution environments and must never share
 * incompatible detection assumptions.
 */
export const SCAN_GAME_CATEGORIES = ["android-emulator", "desktop"] as const;
export type ScanGameCategory = (typeof SCAN_GAME_CATEGORIES)[number];

export const scanGameProfileSchema = z.enum(SCAN_GAME_PROFILES);
export const scanGameCategorySchema = z.enum(SCAN_GAME_CATEGORIES);

export const scanRequestSchema = z.strictObject({
  gameProfile: scanGameProfileSchema,
});
export type ScanRequest = z.infer<typeof scanRequestSchema>;

export const findingSchema = z.strictObject({
  findingId: z.string().min(1).max(64),
  scanId: z.string().min(1).max(64),
  ruleId: z.string().min(1).max(80),
  category: z.enum(FINDING_CATEGORIES),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(2000),
  severity: z.enum(FINDING_SEVERITIES),
  verificationStatus: z.enum(EVIDENCE_INFORMATION_LEVELS),
  evidenceReferences: z.array(findingEvidenceReferenceSchema).min(1).max(50),
  limitations: z.array(z.string().min(1).max(300)).max(12),
  alternativeExplanations: z.array(z.string().min(1).max(500)).max(8),
  integrity: findingIntegritySchema.optional(),
  /**
   * Phase 3B — the game profile of the scan that produced the finding, and
   * the version of the rule set that produced it. `null` means unknown (a
   * scan without a profile or a historical finding).
   */
  gameProfile: z.enum(SCAN_GAME_PROFILES).nullable().optional(),
  ruleSetVersion: z.string().min(1).max(40).nullable().optional(),
  createdAt: isoUtc,
});
export type Finding = z.infer<typeof findingSchema>;

/* ------------------------------------------------------------------ *
 * Phase 2B.1 — Android emulator discovery (read-only)
 * ------------------------------------------------------------------ */

export const EMULATOR_FAMILIES = ["bluestacks-5", "bluestacks-4", "msi-app-player"] as const;
export type EmulatorFamily = (typeof EMULATOR_FAMILIES)[number];

export type EmulatorTargetConfig = {
  family: EmulatorFamily;
  displayName: string;
  targetVersion: string;
};

/**
 * Configured emulator products this phase targets. BlueStacks 5 and
 * BlueStacks 4 are separate major versions; MSI App Player is a separate
 * product whose supported versions are not pinned to a BlueStacks major.
 *
 * A target of "5" or "4" matches the whole major line (5.x / 4.x). "any"
 * accepts any readable installed version for products supported at product
 * level. Anything else is preserved and reported as a mismatch or unresolved
 * instead of guessed.
 */
export const EMULATOR_TARGETS: readonly EmulatorTargetConfig[] = [
  { family: "bluestacks-5", displayName: "BlueStacks 5", targetVersion: "5" },
  { family: "bluestacks-4", displayName: "BlueStacks 4", targetVersion: "4" },
  { family: "msi-app-player", displayName: "MSI App Player", targetVersion: "any" },
];

export const EMULATOR_REGISTRY_SOURCES = [
  "registry-hklm-64",
  "registry-hklm-32",
  "registry-hkcu",
  "registry-hkcu-32",
] as const;

export const EMULATOR_DISCOVERY_SOURCES = [
  ...EMULATOR_REGISTRY_SOURCES,
  "known-install-location",
  "mocked",
] as const;
export type EmulatorDiscoverySource = (typeof EMULATOR_DISCOVERY_SOURCES)[number];

export const EMULATOR_DISCOVERY_STATUSES = ["COMPLETED", "PARTIAL", "FAILED"] as const;
export type EmulatorDiscoveryStatus = (typeof EMULATOR_DISCOVERY_STATUSES)[number];

export const EMULATOR_INSTALLATION_CATEGORIES = [
  "CONFIRMED",
  "VERSION_UNRESOLVED",
  "VERSION_MISMATCH",
] as const;
export type EmulatorInstallationCategory = (typeof EMULATOR_INSTALLATION_CATEGORIES)[number];

export const EMULATOR_VERSION_MATCHES = ["MATCH", "MISMATCH", "UNRESOLVED"] as const;
export type EmulatorVersionMatch = (typeof EMULATOR_VERSION_MATCHES)[number];

export const EMULATOR_TARGET_OUTCOMES = [
  "CONFIRMED",
  "VERSION_UNRESOLVED",
  "VERSION_MISMATCH",
  "NOT_DETECTED",
  "UNKNOWN",
] as const;
export type EmulatorTargetOutcome = (typeof EMULATOR_TARGET_OUTCOMES)[number];

export const emulatorNormalizedVersionSchema = z.strictObject({
  major: z.number().int().min(0).max(99999),
  minor: z.number().int().min(0).max(99999),
  build: z.number().int().min(0).max(99999).nullable(),
  revision: z.number().int().min(0).max(99999).nullable(),
});
export type EmulatorNormalizedVersion = z.infer<typeof emulatorNormalizedVersionSchema>;

export const emulatorObservationSchema = z.strictObject({
  source: z.enum(EMULATOR_DISCOVERY_SOURCES),
  displayName: z.string().min(1).max(200).nullable(),
  observedVersion: z.string().min(1).max(120).nullable(),
  installPath: z.string().min(1).max(600).nullable(),
  registryKey: z.string().min(1).max(200).nullable(),
  observedAt: isoUtc,
});
export type EmulatorObservation = z.infer<typeof emulatorObservationSchema>;

export const emulatorVersionConflictSchema = z.strictObject({
  source: z.enum(EMULATOR_DISCOVERY_SOURCES),
  observedVersion: z.string().min(1).max(120),
});
export type EmulatorVersionConflict = z.infer<typeof emulatorVersionConflictSchema>;

export const emulatorInstallationEvidenceSchema = z
  .strictObject({
    evidenceId: z.string().min(1).max(120),
    scanId: z.string().min(1).max(64),
    family: z.enum(EMULATOR_FAMILIES),
    productName: z.string().min(1).max(200),
    observedVersion: z.string().min(1).max(120).nullable(),
    normalizedVersion: emulatorNormalizedVersionSchema.nullable(),
    versionMatch: z.enum(EMULATOR_VERSION_MATCHES),
    targetVersion: z.string().min(1).max(40),
    installPath: z.string().min(1).max(600).nullable(),
    category: z.enum(EMULATOR_INSTALLATION_CATEGORIES),
    confidence: z.enum(EVIDENCE_INFORMATION_LEVELS),
    observations: z.array(emulatorObservationSchema).min(1).max(20),
    conflicts: z.array(emulatorVersionConflictSchema).max(20),
    registryKey: z.string().min(1).max(200).nullable(),
    discoveredAt: isoUtc,
    source: z.enum(COLLECTOR_PROVENANCE),
    limitations: z.array(z.string().min(1).max(300)).max(12),
  })
  .superRefine((installation, ctx) => {
    const expectedMatch: EmulatorVersionMatch =
      installation.category === "CONFIRMED"
        ? "MATCH"
        : installation.category === "VERSION_MISMATCH"
          ? "MISMATCH"
          : "UNRESOLVED";
    if (installation.versionMatch !== expectedMatch) {
      ctx.addIssue({
        code: "custom",
        path: ["versionMatch"],
        message: `versionMatch must be "${expectedMatch}" for category "${installation.category}".`,
      });
    }
    if (installation.observedVersion === null && installation.versionMatch !== "UNRESOLVED") {
      ctx.addIssue({
        code: "custom",
        path: ["versionMatch"],
        message: "Without an observed version the match status cannot be known.",
      });
    }
    if (installation.normalizedVersion !== null && installation.observedVersion === null) {
      ctx.addIssue({
        code: "custom",
        path: ["normalizedVersion"],
        message: "A normalized version requires an observed version string.",
      });
    }
    if (installation.normalizedVersion === null && installation.versionMatch === "MATCH") {
      ctx.addIssue({
        code: "custom",
        path: ["normalizedVersion"],
        message: "A version match requires a safely normalized version.",
      });
    }
  });
export type EmulatorInstallationEvidence = z.infer<typeof emulatorInstallationEvidenceSchema>;

export const emulatorTargetOutcomeSchema = z.strictObject({
  family: z.enum(EMULATOR_FAMILIES),
  displayName: z.string().min(1).max(120),
  targetVersion: z.string().min(1).max(40),
  outcome: z.enum(EMULATOR_TARGET_OUTCOMES),
  installationCount: z.number().int().min(0).max(100),
});
export type EmulatorTargetOutcomeEntry = z.infer<typeof emulatorTargetOutcomeSchema>;

export const emulatorDiscoveryConflictSchema = z.strictObject({
  family: z.enum(EMULATOR_FAMILIES),
  evidenceId: z.string().min(1).max(120),
  source: z.enum(EMULATOR_DISCOVERY_SOURCES),
  observedVersion: z.string().min(1).max(120),
});
export type EmulatorDiscoveryConflict = z.infer<typeof emulatorDiscoveryConflictSchema>;

export const emulatorDiscoveryResultSchema = z.strictObject({
  discoveryId: z.string().min(1).max(120),
  scanId: z.string().min(1).max(64),
  status: z.enum(EMULATOR_DISCOVERY_STATUSES),
  targets: z.array(emulatorTargetOutcomeSchema).min(1).max(10),
  installationsFound: z.number().int().min(0).max(1000),
  unresolvedVersionCount: z.number().int().min(0).max(1000),
  conflictingObservations: z.array(emulatorDiscoveryConflictSchema).max(50),
  sourcesChecked: z.array(z.enum(EMULATOR_DISCOVERY_SOURCES)).max(10),
  sourcesUnavailable: z
    .array(
      z.strictObject({
        source: z.enum(EMULATOR_DISCOVERY_SOURCES),
        reason: z.string().min(1).max(300),
      }),
    )
    .max(10),
  warnings: z.array(scanWarningSchema).max(50),
  provenance: z.enum(COLLECTOR_PROVENANCE),
  startedAt: isoUtc,
  completedAt: isoUtc,
});
export type EmulatorDiscoveryResult = z.infer<typeof emulatorDiscoveryResultSchema>;

/* ------------------------------------------------------------------ *
 * Phase 2B.2 — emulator file integrity and metadata (read-only)
 * ------------------------------------------------------------------ */

export const EMULATOR_FILE_HASH_STATES = [
  "COMPUTED",
  "FILE_UNAVAILABLE",
  "ACCESS_DENIED",
  "TIMED_OUT",
  "CANCELLED",
  "CHANGED_DURING_COLLECTION",
  "SIZE_LIMIT_EXCEEDED",
  "FAILED",
] as const;
export type EmulatorFileHashState = (typeof EMULATOR_FILE_HASH_STATES)[number];

export const EMULATOR_FILE_PATH_VALIDATIONS = [
  "WITHIN_ROOT",
  "MALFORMED",
  "OUTSIDE_ROOT",
  "NETWORK_PATH",
  "REPARSE_POINT",
  "ROOT_UNAVAILABLE",
] as const;
export type EmulatorFilePathValidation = (typeof EMULATOR_FILE_PATH_VALIDATIONS)[number];

export const EMULATOR_FILE_COLLECTION_METHODS = ["windows-authenticode-sha256", "mock"] as const;
export type EmulatorFileCollectionMethod = (typeof EMULATOR_FILE_COLLECTION_METHODS)[number];

const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/);

export const emulatorFileHashSchema = z
  .strictObject({
    algorithm: z.literal("sha256"),
    value: sha256Hex.nullable(),
    state: z.enum(EMULATOR_FILE_HASH_STATES),
    note: z.string().min(1).max(300).optional(),
  })
  .superRefine((hash, ctx) => {
    if (hash.state === "COMPUTED" && hash.value === null) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: "A completed hash requires the full SHA-256 value.",
      });
    }
    if (hash.state !== "COMPUTED" && hash.value !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: "A SHA-256 value must only be reported when hashing completed successfully.",
      });
    }
  });
export type EmulatorFileHash = z.infer<typeof emulatorFileHashSchema>;

export const emulatorFileVersionInfoSchema = z.strictObject({
  fileVersion: z.string().min(1).max(120).nullable(),
  productVersion: z.string().min(1).max(120).nullable(),
  productName: z.string().min(1).max(200).nullable(),
  companyName: z.string().min(1).max(200).nullable(),
});
export type EmulatorFileVersionInfo = z.infer<typeof emulatorFileVersionInfoSchema>;

/**
 * File-level Authenticode result. Certificate fields are reported only when
 * they were actually returned by Windows; a valid signature is still not a
 * statement about file appropriateness or trustworthiness.
 */
export const emulatorFileSignatureSchema = z
  .strictObject({
    status: z.enum(SIGNATURE_STATUSES),
    method: z.enum(SIGNATURE_METHODS),
    subject: z.string().min(1).max(300).nullable(),
    issuer: z.string().min(1).max(300).nullable(),
    thumbprint: z.string().min(1).max(128).nullable(),
    rawStatus: z.string().min(1).max(80).nullable(),
    checkedAt: isoUtc,
  })
  .superRefine((signature, ctx) => {
    if (
      signature.method === "none" &&
      (signature.status === "VALID" || signature.status === "INVALID" || signature.status === "UNSIGNED")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "A verification result requires a verification method other than none.",
      });
    }
    if (
      (signature.status === "ACCESS_DENIED" || signature.status === "FILE_MISSING") &&
      signature.method !== "none"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["method"],
        message: "No verification method applies when the file was inaccessible or missing.",
      });
    }
    if (
      (signature.status === "UNSIGNED" || signature.status === "ACCESS_DENIED" || signature.status === "FILE_MISSING") &&
      (signature.subject !== null || signature.issuer !== null || signature.thumbprint !== null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["subject"],
        message: "Certificate fields must be null when no certificate was verified.",
      });
    }
  });
export type EmulatorFileSignature = z.infer<typeof emulatorFileSignatureSchema>;

export const emulatorFileEvidenceSchema = z
  .strictObject({
    evidenceId: z.string().min(1).max(120),
    scanId: z.string().min(1).max(64),
    installationEvidenceId: z.string().min(1).max(120),
    family: z.enum(EMULATOR_FAMILIES),
    relativePath: z.string().min(1).max(300),
    fileName: z.string().min(1).max(260),
    fileExtension: z.string().min(1).max(20).nullable(),
    path: z.string().min(1).max(600).nullable(),
    pathValidation: z.enum(EMULATOR_FILE_PATH_VALIDATIONS),
    exists: z.boolean().nullable(),
    isRegularFile: z.boolean(),
    fileSizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
    createdAt: isoUtc.nullable(),
    modifiedAt: isoUtc.nullable(),
    hash: emulatorFileHashSchema,
    signature: emulatorFileSignatureSchema,
    versionInfo: emulatorFileVersionInfoSchema,
    collectedAt: isoUtc,
    collectionMethod: z.enum(EMULATOR_FILE_COLLECTION_METHODS),
    source: z.enum(COLLECTOR_PROVENANCE),
    limitations: z.array(z.string().min(1).max(300)).max(12),
  })
  .superRefine((file, ctx) => {
    const inspected = file.pathValidation === "WITHIN_ROOT";
    const verifiedStatus =
      file.signature.status === "VALID" ||
      file.signature.status === "INVALID" ||
      file.signature.status === "UNSIGNED";
    if (
      file.hash.state === "COMPUTED" &&
      (!inspected || file.exists !== true || !file.isRegularFile)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["hash", "state"],
        message: "A completed hash requires a regular file read within the approved installation root.",
      });
    }
    if (verifiedStatus && (!inspected || file.exists !== true || !file.isRegularFile)) {
      ctx.addIssue({
        code: "custom",
        path: ["signature", "status"],
        message: "A verification result requires a regular file read within the approved installation root.",
      });
    }
    if (file.signature.status === "FILE_MISSING" && file.exists !== false) {
      ctx.addIssue({
        code: "custom",
        path: ["signature", "status"],
        message: "A missing-file signature result requires exists to be false.",
      });
    }
    if (!inspected && file.path !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["path"],
        message: "A rejected path must not be stored as an inspected file path.",
      });
    }
  });
export type EmulatorFileEvidence = z.infer<typeof emulatorFileEvidenceSchema>;

/* ------------------------------------------------------------------ *
 * Phase 2B.3 — trusted baseline contracts
 * ------------------------------------------------------------------ */

const baselineVersionString = z.string().regex(/^\d+(\.\d+){0,3}$/);

export const baselineFileVersionConstraintSchema = z
  .strictObject({
    minimum: baselineVersionString.nullable(),
    maximum: baselineVersionString.nullable(),
  })
  .refine((value) => value.minimum !== null || value.maximum !== null, {
    message: "A file-version constraint needs at least one bound.",
  });
export type BaselineFileVersionConstraint = z.infer<typeof baselineFileVersionConstraintSchema>;

const UNSAFE_BASELINE_PATH = /(^[\\/])|(^[A-Za-z]:)|((^|[\\/])\.\.([\\/]|$))|[\u0000-\u001f]/;

export const emulatorBaselineEntrySchema = z
  .strictObject({
    schemaVersion: z.literal(BASELINE_SCHEMA_VERSION),
    baselineEntryId: z.string().min(1).max(120),
    family: z.enum(EMULATOR_FAMILIES),
    applicableVersion: z.strictObject({
      major: z.number().int().min(1).max(999),
      minor: z.number().int().min(0).max(999),
    }),
    relativePath: z.string().min(1).max(300),
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
    expectedPublisher: z.string().min(1).max(300).nullable(),
    expectedSignatureStatus: z.enum(["VALID", "UNSIGNED", "UNKNOWN"]).nullable(),
    fileVersionConstraint: baselineFileVersionConstraintSchema.nullable(),
    referenceSource: z.string().min(1).max(300),
    referenceProvenance: z.enum(BASELINE_REFERENCE_PROVENANCES),
    referenceCreatedAt: isoUtc,
    verifiedAt: isoUtc.nullable(),
    verificationMethod: z.enum(BASELINE_VERIFICATION_METHODS),
    trustState: z.enum(BASELINE_TRUST_STATES),
    confidence: z.enum(BASELINE_CONFIDENCES),
    notes: z.string().min(1).max(500).nullable(),
    limitations: z.array(z.string().min(1).max(300)).max(8),
  })
  .superRefine((entry, ctx) => {
    if (UNSAFE_BASELINE_PATH.test(entry.relativePath)) {
      ctx.addIssue({
        code: "custom",
        path: ["relativePath"],
        message: "A baseline path must stay a plain relative path.",
      });
    }
    if (entry.trustState === "VERIFIED_REFERENCE") {
      if (entry.expectedSha256 === null) {
        ctx.addIssue({
          code: "custom",
          path: ["expectedSha256"],
          message: "A verified reference requires a complete SHA-256 hash.",
        });
      }
      if (entry.verifiedAt === null) {
        ctx.addIssue({
          code: "custom",
          path: ["verifiedAt"],
          message: "A verified reference requires a verification timestamp.",
        });
      }
      if (entry.verificationMethod === "none") {
        ctx.addIssue({
          code: "custom",
          path: ["verificationMethod"],
          message: "A verified reference requires an explicit verification method.",
        });
      }
      if (entry.confidence === "UNKNOWN") {
        ctx.addIssue({
          code: "custom",
          path: ["confidence"],
          message: "A verified reference cannot have unknown confidence.",
        });
      }
    }
    if (
      entry.trustState === "USER_IMPORTED_UNVERIFIED" &&
      entry.verificationMethod !== "administrator-import"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["verificationMethod"],
        message: "An imported reference must be labelled as an administrator import.",
      });
    }
    if (
      entry.trustState === "INVALID_INCOMPLETE" &&
      entry.notes === null &&
      entry.limitations.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["limitations"],
        message: "An incomplete baseline entry must explain why it is incomplete.",
      });
    }
  });
export type EmulatorBaselineEntry = z.infer<typeof emulatorBaselineEntrySchema>;

export const emulatorBaselineCatalogSchema = z.strictObject({
  schemaVersion: z.literal(BASELINE_SCHEMA_VERSION),
  catalogId: z.string().min(1).max(120),
  generatedAt: isoUtc,
  provenance: z.enum(BASELINE_CATALOG_PROVENANCES),
  entries: z.array(emulatorBaselineEntrySchema).max(5000),
  limitations: z.array(z.string().min(1).max(300)).max(12),
});
export type EmulatorBaselineCatalog = z.infer<typeof emulatorBaselineCatalogSchema>;

export const baselineStateSchema = z.strictObject({
  schemaVersion: z.literal(BASELINE_SCHEMA_VERSION),
  catalogId: z.string().min(1).max(120),
  provenance: z.enum(BASELINE_CATALOG_PROVENANCES),
  status: z.enum(BASELINE_AVAILABILITY_STATUSES),
  totalEntries: z.number().int().min(0),
  verifiedEntries: z.number().int().min(0),
  unverifiedEntries: z.number().int().min(0),
  invalidEntries: z.number().int().min(0),
  referenceSources: z.array(z.string().min(1).max(300)).max(20),
  limitations: z.array(z.string().min(1).max(300)).max(12),
  loadedAt: isoUtc,
});
export type BaselineState = z.infer<typeof baselineStateSchema>;

export const fileIntegrityAssessmentSchema = z.strictObject({
  assessmentId: z.string().min(1).max(180),
  scanId: z.string().min(1).max(64),
  fileEvidenceId: z.string().min(1).max(120),
  installationEvidenceId: z.string().min(1).max(120),
  family: z.enum(EMULATOR_FAMILIES),
  relativePath: z.string().min(1).max(300),
  classification: z.enum(INTEGRITY_CLASSIFICATIONS),
  comparisonStatus: z.enum(INTEGRITY_COMPARISON_STATUSES),
  confidence: z.enum(BASELINE_CONFIDENCES),
  baselineReferenceIds: z.array(z.string().min(1).max(120)).max(20),
  observedFacts: z.array(z.string().min(1).max(300)).min(1).max(16),
  referenceFacts: z.array(z.string().min(1).max(300)).max(16),
  limitations: z.array(z.string().min(1).max(300)).max(12),
  alternativeExplanations: z.array(z.string().min(1).max(500)).max(8),
  recommendedNextStep: z.string().min(1).max(500),
  updatePossible: z.boolean(),
  signatureAnomaly: z.boolean(),
  createdAt: isoUtc,
});
export type FileIntegrityAssessment = z.infer<typeof fileIntegrityAssessmentSchema>;

/* ------------------------------------------------------------------ *
 * Phase 2C.1 — read-only Windows security posture observations
 * ------------------------------------------------------------------ */

export const SECURITY_POSTURE_STATUSES = [
  "COMPLETED",
  "PARTIAL",
  "UNAVAILABLE",
  "FAILED",
  "CANCELLED",
] as const;
export type SecurityPostureStatus = (typeof SECURITY_POSTURE_STATUSES)[number];

export const SECURITY_SOURCE_NAMES = [
  "defender-status",
  "defender-preferences",
  "security-center",
] as const;
export type SecuritySourceName = (typeof SECURITY_SOURCE_NAMES)[number];

export const SECURITY_SOURCE_STATUSES = [
  "AVAILABLE",
  "UNAVAILABLE",
  "ACCESS_DENIED",
  "NOT_SUPPORTED",
  "FAILED",
] as const;
export type SecuritySourceStatus = (typeof SECURITY_SOURCE_STATUSES)[number];

export const SECURITY_OBSERVATION_CATEGORIES = [
  "DEFENDER_AVAILABILITY",
  "DEFENDER_REAL_TIME_PROTECTION",
  "DEFENDER_ANTIVIRUS_PROTECTION",
  "DEFENDER_ANTISPYWARE_PROTECTION",
  "DEFENDER_TAMPER_PROTECTION",
  "DEFENDER_SIGNATURE",
  "DEFENDER_ENGINE",
  "DEFENDER_PLATFORM",
  "DEFENDER_EXCLUSION",
  "ANTIVIRUS_PRODUCT",
  "SECURITY_QUERY",
] as const;
export type SecurityObservationCategory = (typeof SECURITY_OBSERVATION_CATEGORIES)[number];

export const SECURITY_OBSERVATION_VALUE_STATUSES = [
  "OBSERVED",
  "VERIFIED",
  "INFERRED",
  "UNKNOWN",
  "UNAVAILABLE",
  "ACCESS_DENIED",
  "NOT_APPLICABLE",
] as const;
export type SecurityObservationValueStatus =
  (typeof SECURITY_OBSERVATION_VALUE_STATUSES)[number];

export const SECURITY_OBSERVATION_COMPLETENESS = ["COMPLETE", "PARTIAL", "UNAVAILABLE"] as const;
export type SecurityObservationCompleteness =
  (typeof SECURITY_OBSERVATION_COMPLETENESS)[number];

export const securitySourceStatusSchema = z.strictObject({
  source: z.enum(SECURITY_SOURCE_NAMES),
  status: z.enum(SECURITY_SOURCE_STATUSES),
  detail: z.string().min(1).max(300).nullable(),
});
export type SecuritySourceStatusEntry = z.infer<typeof securitySourceStatusSchema>;

export const securityObservationSchema = z
  .strictObject({
    observationId: z.string().min(1).max(120),
    scanId: z.string().min(1).max(64),
    category: z.enum(SECURITY_OBSERVATION_CATEGORIES),
    label: z.string().min(1).max(200),
    value: z.string().min(1).max(600).nullable(),
    valueStatus: z.enum(SECURITY_OBSERVATION_VALUE_STATUSES),
    source: z.enum(SECURITY_SOURCE_NAMES),
    completeness: z.enum(SECURITY_OBSERVATION_COMPLETENESS),
    collectedAt: isoUtc,
    detail: z.string().min(1).max(300).nullable(),
    limitations: z.array(z.string().min(1).max(300)).max(12),
  })
  .superRefine((observation, ctx) => {
    const valueBearing =
      observation.valueStatus === "OBSERVED" ||
      observation.valueStatus === "VERIFIED" ||
      observation.valueStatus === "INFERRED";
    if (valueBearing && observation.value === null) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: "A value is required when the observation status is OBSERVED, VERIFIED or INFERRED.",
      });
    }
    if (!valueBearing && observation.value !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: "A value must not be claimed when the observation status carries no known value.",
      });
    }
  });
export type SecurityObservation = z.infer<typeof securityObservationSchema>;

export const securityPostureSchema = z.strictObject({
  scanId: z.string().min(1).max(64),
  status: z.enum(SECURITY_POSTURE_STATUSES),
  platform: z.string().min(1).max(32),
  source: z.enum(COLLECTOR_PROVENANCE),
  scannerVersion: z.string().min(1).max(40),
  inspectedAt: isoUtc,
  sources: z.array(securitySourceStatusSchema).max(SECURITY_SOURCE_NAMES.length),
  observationsCount: z.number().int().min(0).max(1000),
  exclusionCount: z.number().int().min(0).max(10000),
  warnings: z.array(scanWarningSchema).max(50),
  limitations: z.array(z.string().min(1).max(300)).max(20),
});
export type SecurityPosture = z.infer<typeof securityPostureSchema>;

/* ------------------------------------------------------------------ *
 * Phase 2C.2 — read-only Windows startup and persistence evidence
 * ------------------------------------------------------------------ */

export const STARTUP_INSPECTION_STATUSES = [
  "COMPLETED",
  "PARTIAL",
  "UNAVAILABLE",
  "FAILED",
  "CANCELLED",
] as const;
export type StartupInspectionStatus = (typeof STARTUP_INSPECTION_STATUSES)[number];

export const STARTUP_SOURCE_NAMES = [
  "registry-hkcu-run",
  "registry-hkcu-runonce",
  "registry-hklm-run",
  "registry-hklm-runonce",
  "registry-hklm-wow64-run",
  "registry-hklm-wow64-runonce",
  "startup-folder-user",
  "startup-folder-common",
  "scheduled-tasks",
] as const;
export type StartupSourceName = (typeof STARTUP_SOURCE_NAMES)[number];

export const STARTUP_SOURCE_STATUSES = [
  "AVAILABLE",
  "UNAVAILABLE",
  "ACCESS_DENIED",
  "NOT_SUPPORTED",
  "NOT_CHECKED",
  "FAILED",
] as const;
export type StartupSourceStatus = (typeof STARTUP_SOURCE_STATUSES)[number];

export const STARTUP_ENTRY_CATEGORIES = [
  "REGISTRY_RUN",
  "REGISTRY_RUNONCE",
  "STARTUP_FOLDER",
  "SCHEDULED_TASK",
] as const;
export type StartupEntryCategory = (typeof STARTUP_ENTRY_CATEGORIES)[number];

export const STARTUP_ENTRY_TYPES = [
  "REGISTRY_VALUE",
  "SHORTCUT",
  "FILE",
  "TASK",
] as const;
export type StartupEntryType = (typeof STARTUP_ENTRY_TYPES)[number];

export const STARTUP_COLLECTION_STATUSES = [
  "COLLECTED",
  "PARTIAL",
  "UNREADABLE",
  "BROKEN",
  "CANCELLED",
] as const;
export type StartupCollectionStatus = (typeof STARTUP_COLLECTION_STATUSES)[number];

export const STARTUP_PARSE_STATUSES = [
  "PARSED",
  "UNRESOLVED",
  "UNSAFE",
  "NOT_APPLICABLE",
] as const;
export type StartupParseStatus = (typeof STARTUP_PARSE_STATUSES)[number];

export const STARTUP_TARGET_SCOPES = [
  "LOCAL_ABSOLUTE",
  "OUTSIDE_SCOPE",
  "UNRESOLVED",
  "NOT_APPLICABLE",
] as const;
export type StartupTargetScope = (typeof STARTUP_TARGET_SCOPES)[number];

export const startupSourceStatusSchema = z.strictObject({
  source: z.enum(STARTUP_SOURCE_NAMES),
  status: z.enum(STARTUP_SOURCE_STATUSES),
  detail: z.string().min(1).max(300).nullable(),
});
export type StartupSourceStatusEntry = z.infer<typeof startupSourceStatusSchema>;

export const startupEntrySchema = z.strictObject({
  entryId: z.string().min(1).max(120),
  scanId: z.string().min(1).max(64),
  source: z.enum(STARTUP_SOURCE_NAMES),
  category: z.enum(STARTUP_ENTRY_CATEGORIES),
  entryType: z.enum(STARTUP_ENTRY_TYPES),
  name: z.string().min(1).max(260),
  location: z.string().min(1).max(300),
  command: z.string().min(1).max(1000).nullable(),
  executablePath: z.string().min(1).max(500).nullable(),
  arguments: z.string().min(1).max(600).nullable(),
  workingDirectory: z.string().min(1).max(500).nullable(),
  targetScope: z.enum(STARTUP_TARGET_SCOPES),
  parseStatus: z.enum(STARTUP_PARSE_STATUSES),
  collectionStatus: z.enum(STARTUP_COLLECTION_STATUSES),
  enabled: z.boolean().nullable(),
  triggerSummary: z.string().min(1).max(300).nullable(),
  fileSizeBytes: z.number().int().min(0).max(1_000_000_000_000).nullable(),
  modifiedAt: isoUtc.nullable(),
  sourceApi: z.string().min(1).max(80),
  collectedAt: isoUtc,
  limitations: z.array(z.string().min(1).max(300)).max(12),
});
export type StartupEntry = z.infer<typeof startupEntrySchema>;

export const startupInspectionSchema = z.strictObject({
  scanId: z.string().min(1).max(64),
  status: z.enum(STARTUP_INSPECTION_STATUSES),
  platform: z.string().min(1).max(32),
  source: z.enum(COLLECTOR_PROVENANCE),
  scannerVersion: z.string().min(1).max(40),
  inspectedAt: isoUtc,
  sources: z.array(startupSourceStatusSchema).max(STARTUP_SOURCE_NAMES.length),
  entryCount: z.number().int().min(0).max(1000),
  warnings: z.array(scanWarningSchema).max(50),
  limitations: z.array(z.string().min(1).max(300)).max(20),
});
export type StartupInspection = z.infer<typeof startupInspectionSchema>;

/* ------------------------------------------------------------------ *
 * Phase 2C.3 - historical evidence comparison and change tracking
 * ------------------------------------------------------------------ */

export const HISTORY_COMPARISON_STATUSES = [
  "NO_HISTORY",
  "COMPLETE",
  "PARTIAL",
  "INCOMPLETE",
  "INCOMPATIBLE",
] as const;
export type HistoryComparisonStatus = (typeof HISTORY_COMPARISON_STATUSES)[number];

export const HISTORY_DOMAIN_NAMES = [
  "emulator-installations",
  "emulator-files",
  "startup-entries",
  "security-observations",
] as const;
export type HistoryDomainName = (typeof HISTORY_DOMAIN_NAMES)[number];

export const HISTORY_DOMAIN_STATUSES = [
  "COMPLETE",
  "PARTIAL",
  "NOT_COLLECTED",
  "INCOMPLETE",
  "INCOMPATIBLE",
  "AMBIGUOUS",
] as const;
export type HistoryDomainStatus = (typeof HISTORY_DOMAIN_STATUSES)[number];

export const HISTORY_CHANGE_CATEGORIES = [
  "FIRST_OBSERVATION",
  "FILE_HASH_CHANGED",
  "FILE_METADATA_CHANGED",
  "SIGNATURE_STATUS_CHANGED",
  "EMULATOR_VERSION_CHANGED",
  "INSTALLATION_APPEARED",
  "INSTALLATION_DISAPPEARED",
  "STARTUP_ENTRY_ADDED",
  "STARTUP_ENTRY_REMOVED",
  "STARTUP_ENTRY_CHANGED",
  "SECURITY_CONFIGURATION_CHANGED",
  "OBSERVATION_RECOVERED",
  "OBSERVATION_UNAVAILABLE",
  "INSUFFICIENT_HISTORY",
  "AMBIGUOUS_MATCH",
  "COLLECTION_SCOPE_CHANGED",
] as const;
export type HistoryChangeCategory = (typeof HISTORY_CHANGE_CATEGORIES)[number];

export const HISTORY_EVIDENCE_KINDS = [
  "emulator-installation",
  "emulator-file",
  "startup-entry",
  "security-observation",
] as const;
export type HistoryEvidenceKind = (typeof HISTORY_EVIDENCE_KINDS)[number];

export const HISTORY_MATCH_STATUSES = ["MATCHED", "UNMATCHED", "AMBIGUOUS"] as const;
export type HistoryMatchStatus = (typeof HISTORY_MATCH_STATUSES)[number];

export const historyDomainComparisonSchema = z.strictObject({
  domain: z.enum(HISTORY_DOMAIN_NAMES),
  status: z.enum(HISTORY_DOMAIN_STATUSES),
  comparedItems: z.number().int().min(0).max(100000),
  changeCount: z.number().int().min(0).max(100000),
  detail: z.string().min(1).max(300).nullable(),
  limitations: z.array(z.string().min(1).max(300)).max(8),
});
export type HistoryDomainComparison = z.infer<typeof historyDomainComparisonSchema>;

export const historyChangeSchema = z.strictObject({
  changeId: z.string().min(1).max(160),
  scanId: z.string().min(1).max(64),
  previousScanId: z.string().min(1).max(64).nullable(),
  category: z.enum(HISTORY_CHANGE_CATEGORIES),
  domain: z.enum(HISTORY_DOMAIN_NAMES),
  evidenceKind: z.enum(HISTORY_EVIDENCE_KINDS),
  matchStatus: z.enum(HISTORY_MATCH_STATUSES),
  itemKey: z.string().min(1).max(500),
  itemLabel: z.string().min(1).max(300),
  source: z.string().min(1).max(160),
  previousEvidenceId: z.string().min(1).max(120).nullable(),
  currentEvidenceId: z.string().min(1).max(120).nullable(),
  previousValue: z.string().min(1).max(600).nullable(),
  currentValue: z.string().min(1).max(600).nullable(),
  explanation: z.string().min(1).max(600),
  alternativeExplanations: z.array(z.string().min(1).max(500)).max(6),
  limitations: z.array(z.string().min(1).max(300)).max(8),
  previousObservedAt: isoUtc.nullable(),
  currentObservedAt: isoUtc.nullable(),
  createdAt: isoUtc,
});
export type HistoryChange = z.infer<typeof historyChangeSchema>;

export const historyComparisonSchema = z.strictObject({
  comparisonId: z.string().min(1).max(160),
  scanId: z.string().min(1).max(64),
  previousScanId: z.string().min(1).max(64).nullable(),
  status: z.enum(HISTORY_COMPARISON_STATUSES),
  previousPlatform: z.string().min(1).max(32).nullable(),
  previousScannerVersion: z.string().min(1).max(40).nullable(),
  previousCollectorProvenance: z.enum(COLLECTOR_PROVENANCE).nullable(),
  previousCompletedAt: isoUtc.nullable(),
  domains: z.array(historyDomainComparisonSchema).max(HISTORY_DOMAIN_NAMES.length),
  changeCount: z.number().int().min(0).max(100000),
  changesTruncated: z.boolean(),
  limitations: z.array(z.string().min(1).max(300)).max(20),
  comparedAt: isoUtc,
  createdAt: isoUtc,
});
export type HistoryComparison = z.infer<typeof historyComparisonSchema>;



export const scanJobSchema = z
  .strictObject({
    scanId: z.string().min(1).max(64),
    status: z.enum(SCAN_LIFECYCLE_STATUSES),
    platform: z.string().min(1).max(32),
    scannerVersion: z.string().min(1).max(40),
    collectorProvenance: z.enum(COLLECTOR_PROVENANCE),
    /**
     * Phase 3A: the validated game profile of the scan. `null` means the
     * profile is unknown — the honest state for every scan created before the
     * profile dimension existed. It is never guessed.
     */
    gameProfile: scanGameProfileSchema.nullable().default(null),
    progress: scanProgressSchema.nullable(),
    checksAttempted: z.number().int().min(0).max(100000),
    checksCompleted: z.number().int().min(0).max(100000),
    processCount: z.number().int().min(0).max(100000),
    findingsCount: z.number().int().min(0).max(100000),
    warnings: z.array(scanWarningSchema).max(50),
    limitations: z.array(z.string().min(1).max(300)).max(20),
    error: z
      .strictObject({
        code: z.string().min(1).max(80),
        message: z.string().min(1).max(300),
      })
      .nullable(),
    createdAt: isoUtc,
    startedAt: isoUtc.nullable(),
    completedAt: isoUtc.nullable(),
  })
  .superRefine((job, ctx) => {
    if (job.checksCompleted > job.checksAttempted) {
      ctx.addIssue({
        code: "custom",
        path: ["checksCompleted"],
        message: "checksCompleted must not exceed checksAttempted.",
      });
    }
    if (job.status === "QUEUED" && (job.startedAt !== null || job.completedAt !== null)) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "A QUEUED scan has no start or completion timestamp.",
      });
    }
    if (job.status === "QUEUED" && job.progress !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["progress"],
        message: "A QUEUED scan reports no progress yet.",
      });
    }
    if (job.status === "RUNNING" && job.startedAt === null) {
      ctx.addIssue({
        code: "custom",
        path: ["startedAt"],
        message: "A RUNNING scan requires a start timestamp.",
      });
    }
    if (job.status === "RUNNING" && job.completedAt !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["completedAt"],
        message: "A RUNNING scan has no completion timestamp.",
      });
    }
    if (
      (job.status === "COMPLETED" || job.status === "COMPLETED_WITH_WARNINGS" || job.status === "FAILED" || job.status === "CANCELLED") &&
      job.completedAt === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["completedAt"],
        message: "A terminal scan requires a completion timestamp.",
      });
    }
    if (job.status === "FAILED" && job.error === null) {
      ctx.addIssue({
        code: "custom",
        path: ["error"],
        message: "A FAILED scan must record a safe error reason.",
      });
    }
  });
export type ScanJob = z.infer<typeof scanJobSchema>;

/**
 * Phase 2C.4 module-status model.
 *
 * Every scan module reports its own honest status so a skipped, unavailable or
 * failed check is never displayed as a successful one. Durations are measured
 * values, never estimates.
 */
export const SCAN_MODULE_NAMES = [
  "process-inventory",
  "emulator-discovery",
  "emulator-file-integrity",
  "baseline-comparison",
  "security-posture",
  "startup-persistence",
  "historical-comparison",
] as const;
export type ScanModuleName = (typeof SCAN_MODULE_NAMES)[number];

export const SCAN_MODULE_STATUSES = [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "PARTIAL",
  "SKIPPED",
  "UNAVAILABLE",
  "FAILED",
  "CANCELLED",
] as const;
export type ScanModuleStatus = (typeof SCAN_MODULE_STATUSES)[number];

export const scanModuleStatusSchema = z
  .strictObject({
    scanId: z.string().min(1).max(64),
    module: z.enum(SCAN_MODULE_NAMES),
    status: z.enum(SCAN_MODULE_STATUSES),
    startedAt: isoUtc.nullable(),
    completedAt: isoUtc.nullable(),
    durationMs: z.number().int().min(0).max(86_400_000).nullable(),
    observedCount: z.number().int().min(0).max(1_000_000),
    checkedCount: z.number().int().min(0).max(1_000_000),
    skippedReason: z.string().min(1).max(300).nullable(),
    detail: z.string().min(1).max(300).nullable(),
    limitations: z.array(z.string().min(1).max(300)).max(12),
    warnings: z.array(z.string().min(1).max(300)).max(12),
  })
  .superRefine((status, ctx) => {
    if (status.status === "SKIPPED" && status.skippedReason === null) {
      ctx.addIssue({
        code: "custom",
        path: ["skippedReason"],
        message: "A skipped module must state why it was not performed.",
      });
    }
    if (status.status === "RUNNING" && status.completedAt !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["completedAt"],
        message: "A running module has no completion timestamp.",
      });
    }
    if (
      status.status !== "PENDING" &&
      status.status !== "RUNNING" &&
      status.startedAt === null &&
      status.completedAt === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["completedAt"],
        message: "A finished module records when it ran.",
      });
    }
  });
export type ScanModuleStatusRecord = z.infer<typeof scanModuleStatusSchema>;

export function parseScanModuleStatusContract(input: unknown): ScanModuleStatusRecord {
  const parsed = scanModuleStatusSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_SCAN_MODULE_STATUS_CONTRACT",
      500,
      "Scan module status does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

/**
 * Phase 2D.1 — stored AI analysis metadata.
 *
 * Only metadata and the validated model result are stored; the scanner
 * evidence itself is never copied into the analysis record.
 */
export const SCAN_AI_ANALYSIS_STATUSES = ["COMPLETED", "FAILED"] as const;
export type ScanAiAnalysisStatus = (typeof SCAN_AI_ANALYSIS_STATUSES)[number];

export const scanAiAnalysisSchema = z.strictObject({
  analysisId: z.string().min(1).max(120),
  scanId: z.string().min(1).max(64),
  analysisType: z.string().min(1).max(64),
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(120),
  promptVersion: z.number().int().min(1).max(100000),
  schemaVersion: z.number().int().min(1).max(1000),
  evidenceIds: z.array(z.string().min(1).max(200)).max(2000),
  status: z.enum(SCAN_AI_ANALYSIS_STATUSES),
  result: z.unknown().nullable(),
  errorCode: z.string().min(1).max(80).nullable(),
  errorMessage: z.string().min(1).max(300).nullable(),
  createdAt: isoUtc,
  completedAt: isoUtc.nullable(),
});
export type ScanAiAnalysis = z.infer<typeof scanAiAnalysisSchema>;

/**
 * Phase 4A — the per-source evidence coverage record.
 */
export const scanEvidenceCoverageSchema = z.strictObject({
  scanId: z.string().min(1).max(64),
  sourceId: z.string().min(1).max(80),
  label: z.string().min(1).max(200),
  status: z.enum([
    "COMPLETE",
    "PARTIAL",
    "NOT_IMPLEMENTED",
    "UNSUPPORTED",
    "UNAVAILABLE",
    "PERMISSION_DENIED",
    "FAILED",
    "SKIPPED",
  ]),
  required: z.boolean(),
  startedAt: isoUtc.nullable(),
  completedAt: isoUtc.nullable(),
  durationMs: z.number().int().min(0).max(86_400_000).nullable(),
  evidenceCount: z.number().int().min(0).max(1_000_000),
  failureReason: z.string().min(1).max(500).nullable(),
  limitations: z.array(z.string().min(1).max(500)).max(20),
  details: z.record(z.string().max(80), z.union([z.string().max(500), z.number(), z.boolean(), z.null()])),
});
export type ScanEvidenceCoverage = z.infer<typeof scanEvidenceCoverageSchema>;

export function parseScanEvidenceCoverageContract(input: unknown): ScanEvidenceCoverage {
  const parsed = scanEvidenceCoverageSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_SCAN_EVIDENCE_COVERAGE_CONTRACT",
      500,
      "Stored evidence coverage does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseScanAiAnalysisContract(input: unknown): ScanAiAnalysis {
  const parsed = scanAiAnalysisSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_SCAN_AI_ANALYSIS_CONTRACT",
      500,
      "Stored AI analysis does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

function issuesOf(error: z.ZodError): unknown {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export function parseScanJobContract(input: unknown): ScanJob {
  const parsed = scanJobSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_SCAN_JOB_CONTRACT",
      500,
      "Scan job does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseProcessEvidenceContract(input: unknown): ProcessEvidence {
  const parsed = processEvidenceSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_PROCESS_EVIDENCE_CONTRACT",
      500,
      "Process evidence does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseFindingContract(input: unknown): Finding {
  const parsed = findingSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_FINDING_CONTRACT",
      500,
      "Finding does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseEmulatorInstallationContract(input: unknown): EmulatorInstallationEvidence {
  const parsed = emulatorInstallationEvidenceSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_EMULATOR_EVIDENCE_CONTRACT",
      500,
      "Emulator evidence does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseEmulatorDiscoveryContract(input: unknown): EmulatorDiscoveryResult {
  const parsed = emulatorDiscoveryResultSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_EMULATOR_DISCOVERY_CONTRACT",
      500,
      "Emulator discovery result does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseEmulatorFileEvidenceContract(input: unknown): EmulatorFileEvidence {
  const parsed = emulatorFileEvidenceSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_EMULATOR_FILE_EVIDENCE_CONTRACT",
      500,
      "Emulator file evidence does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseEmulatorBaselineEntryContract(input: unknown): EmulatorBaselineEntry {
  const parsed = emulatorBaselineEntrySchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_BASELINE_ENTRY_CONTRACT",
      500,
      "Baseline entry does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseSecurityPostureContract(input: unknown): SecurityPosture {
  const parsed = securityPostureSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_SECURITY_POSTURE_CONTRACT",
      500,
      "Security posture does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseSecurityObservationContract(input: unknown): SecurityObservation {
  const parsed = securityObservationSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_SECURITY_OBSERVATION_CONTRACT",
      500,
      "Security observation does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseStartupInspectionContract(input: unknown): StartupInspection {
  const parsed = startupInspectionSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_STARTUP_INSPECTION_CONTRACT",
      500,
      "Startup inspection does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseStartupEntryContract(input: unknown): StartupEntry {
  const parsed = startupEntrySchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_STARTUP_ENTRY_CONTRACT",
      500,
      "Startup entry does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseBaselineCatalogContract(input: unknown): EmulatorBaselineCatalog {
  const parsed = emulatorBaselineCatalogSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_BASELINE_CATALOG_CONTRACT",
      500,
      "Baseline catalog does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseBaselineStateContract(input: unknown): BaselineState {
  const parsed = baselineStateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_BASELINE_STATE_CONTRACT",
      500,
      "Baseline state does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseFileIntegrityAssessmentContract(input: unknown): FileIntegrityAssessment {
  const parsed = fileIntegrityAssessmentSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_INTEGRITY_ASSESSMENT_CONTRACT",
      500,
      "File integrity assessment does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseHistoryComparisonContract(input: unknown): HistoryComparison {
  const parsed = historyComparisonSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_HISTORY_COMPARISON_CONTRACT",
      500,
      "History comparison does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseHistoryChangeContract(input: unknown): HistoryChange {
  const parsed = historyChangeSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_HISTORY_CHANGE_CONTRACT",
      500,
      "History change does not match the scanner contract.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}
