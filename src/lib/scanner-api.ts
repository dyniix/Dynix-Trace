export const DEFAULT_SCANNER_API_URL = "http://127.0.0.1:3001";

export const SCAN_LIFECYCLE_STATUSES = [
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "COMPLETED_WITH_WARNINGS",
  "FAILED",
  "CANCELLED",
] as const;
export type ScanLifecycleStatus = (typeof SCAN_LIFECYCLE_STATUSES)[number];

export const TERMINAL_SCAN_STATUSES: readonly ScanLifecycleStatus[] = [
  "COMPLETED",
  "COMPLETED_WITH_WARNINGS",
  "FAILED",
  "CANCELLED",
];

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

export const EVIDENCE_FIELD_STATUSES = [
  "OBSERVED",
  "VERIFIED",
  "INFERRED",
  "UNKNOWN",
  "ACCESS_DENIED",
  "UNAVAILABLE",
  "PROCESS_EXITED",
  "NOT_APPLICABLE",
] as const;
export type EvidenceFieldStatus = (typeof EVIDENCE_FIELD_STATUSES)[number];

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

export type EvidenceField<T> = {
  value: T;
  status: EvidenceFieldStatus;
  note?: string;
};

export type ScanProgress = {
  stage: ScanProgressStage;
  stageIndex: number;
  totalStages: number;
};

export type ScanWarning = {
  code: string;
  message: string;
  occurrences: number;
};

export type ScanJob = {
  scanId: string;
  status: ScanLifecycleStatus;
  platform: string;
  scannerVersion: string;
  collectorProvenance: "windows-native" | "mocked";
  /**
   * Phase 3A — the validated game profile of the scan. `null` means the
   * profile is unknown (a scan created before the profile dimension existed).
   */
  gameProfile: ScanGameProfile | null;
  progress: ScanProgress | null;
  checksAttempted: number;
  checksCompleted: number;
  processCount: number;
  findingsCount: number;
  warnings: ScanWarning[];
  limitations: string[];
  error: { code: string; message: string } | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

/** Phase 3A — the canonical, validated game-profile identifiers. */
export const SCAN_GAME_PROFILES = [
  "minecraft_java",
  "call_of_duty_mobile",
  "free_fire",
  "bgmi",
  "valorant",
] as const;
export type ScanGameProfile = (typeof SCAN_GAME_PROFILES)[number];

export const EMULATOR_FAMILIES = ["bluestacks-5", "bluestacks-4", "msi-app-player"] as const;
export type EmulatorFamily = (typeof EMULATOR_FAMILIES)[number];

export const EMULATOR_DISCOVERY_STATUSES = ["COMPLETED", "PARTIAL", "FAILED"] as const;
export type EmulatorDiscoveryStatus = (typeof EMULATOR_DISCOVERY_STATUSES)[number];

export const EMULATOR_INSTALLATION_CATEGORIES = [
  "CONFIRMED",
  "VERSION_UNRESOLVED",
  "VERSION_MISMATCH",
] as const;
export type EmulatorInstallationCategory =
  (typeof EMULATOR_INSTALLATION_CATEGORIES)[number];

export type EmulatorObservation = {
  source: string;
  displayName: string | null;
  observedVersion: string | null;
  installPath: string | null;
  registryKey: string | null;
  observedAt: string;
};

export type EmulatorInstallation = {
  evidenceId: string;
  scanId: string;
  family: EmulatorFamily;
  productName: string;
  observedVersion: string | null;
  normalizedVersion: {
    major: number;
    minor: number;
    build: number | null;
    revision: number | null;
  } | null;
  versionMatch: "MATCH" | "MISMATCH" | "UNRESOLVED";
  targetVersion: string;
  installPath: string | null;
  category: EmulatorInstallationCategory;
  confidence: string;
  observations: EmulatorObservation[];
  conflicts: { source: string; observedVersion: string }[];
  registryKey: string | null;
  discoveredAt: string;
  source: "windows-native" | "mocked";
  limitations: string[];
};

export type EmulatorDiscovery = {
  discoveryId: string;
  scanId: string;
  status: EmulatorDiscoveryStatus;
  targets: {
    family: EmulatorFamily;
    displayName: string;
    targetVersion: string;
    outcome: string;
    installationCount: number;
  }[];
  installationsFound: number;
  unresolvedVersionCount: number;
  conflictingObservations: { family: EmulatorFamily; evidenceId: string; source: string; observedVersion: string }[];
  sourcesChecked: string[];
  sourcesUnavailable: { source: string; reason: string }[];
  warnings: ScanWarning[];
  provenance: "windows-native" | "mocked";
  startedAt: string;
  completedAt: string;
};

export type EmulatorOverview = {
  discovery: EmulatorDiscovery | null;
  installations: EmulatorInstallation[];
  count: number;
};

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

export type EmulatorFileHash = {
  algorithm: "sha256";
  value: string | null;
  state: EmulatorFileHashState;
  note?: string;
};

export type EmulatorFileSignature = {
  status: SignatureStatus;
  method: SignatureMethod;
  subject: string | null;
  issuer: string | null;
  thumbprint: string | null;
  rawStatus: string | null;
  checkedAt: string;
};

export type EmulatorFileEvidence = {
  evidenceId: string;
  scanId: string;
  installationEvidenceId: string;
  family: EmulatorFamily;
  relativePath: string;
  fileName: string;
  fileExtension: string | null;
  path: string | null;
  pathValidation: string;
  exists: boolean | null;
  isRegularFile: boolean;
  fileSizeBytes: number | null;
  createdAt: string | null;
  modifiedAt: string | null;
  hash: EmulatorFileHash;
  signature: EmulatorFileSignature;
  versionInfo: {
    fileVersion: string | null;
    productVersion: string | null;
    productName: string | null;
    companyName: string | null;
  };
  collectedAt: string;
  collectionMethod: "windows-authenticode-sha256" | "mock";
  source: "windows-native" | "mocked";
  limitations: string[];
};

export type EmulatorFilePage = {
  files: EmulatorFileEvidence[];
  count: number;
  limit: number;
  offset: number;
};

export type ScannerFeatureAvailability = {
  available: boolean;
  reason: string | null;
};

export type ScannerCapabilities = {
  platform: string;
  osSupported: boolean;
  collectorProvenance: "windows-native" | "mocked" | null;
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

export type BaselineState = {
  schemaVersion: number;
  catalogId: string;
  provenance: string;
  status: BaselineAvailabilityStatus;
  totalEntries: number;
  verifiedEntries: number;
  unverifiedEntries: number;
  invalidEntries: number;
  referenceSources: string[];
  limitations: string[];
  loadedAt: string;
};

export type FileIntegrityAssessment = {
  assessmentId: string;
  scanId: string;
  fileEvidenceId: string;
  installationEvidenceId: string;
  family: string;
  relativePath: string;
  classification: IntegrityClassification;
  comparisonStatus: IntegrityComparisonStatus;
  confidence: string;
  baselineReferenceIds: string[];
  observedFacts: string[];
  referenceFacts: string[];
  limitations: string[];
  alternativeExplanations: string[];
  recommendedNextStep: string;
  updatePossible: boolean;
  signatureAnomaly: boolean;
  createdAt: string;
};

export type IntegritySummary = {
  filesAssessed: number;
  matches: number;
  mismatches: number;
  updateMismatches: number;
  unverified: number;
  signatureAnomalies: number;
  missingExpected: number;
  conflicts: number;
  insufficientEvidence: number;
  collectionWarnings: number;
};

export type IntegrityOverview = {
  baseline: BaselineState | null;
  assessments: FileIntegrityAssessment[];
  count: number;
  limit: number;
  offset: number;
  summary: IntegritySummary;
};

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

export type SecuritySourceStatusEntry = {
  source: SecuritySourceName;
  status: SecuritySourceStatus;
  detail: string | null;
};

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

export type SecurityObservation = {
  observationId: string;
  scanId: string;
  category: SecurityObservationCategory;
  label: string;
  value: string | null;
  valueStatus: string;
  source: SecuritySourceName;
  completeness: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
  collectedAt: string;
  detail: string | null;
  limitations: string[];
};

export type SecurityPosture = {
  scanId: string;
  status: SecurityPostureStatus;
  platform: string;
  source: "windows-native" | "mocked";
  scannerVersion: string;
  inspectedAt: string;
  sources: SecuritySourceStatusEntry[];
  observationsCount: number;
  exclusionCount: number;
  warnings: ScanWarning[];
  limitations: string[];
};

export type SecurityOverview = {
  posture: SecurityPosture | null;
  observations: SecurityObservation[];
  count: number;
  limit: number;
  offset: number;
};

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

export type StartupSourceStatus =
  | "AVAILABLE"
  | "UNAVAILABLE"
  | "ACCESS_DENIED"
  | "NOT_SUPPORTED"
  | "NOT_CHECKED"
  | "FAILED";

export type StartupSourceStatusEntry = {
  source: StartupSourceName;
  status: StartupSourceStatus;
  detail: string | null;
};

export type StartupEntry = {
  entryId: string;
  scanId: string;
  source: StartupSourceName;
  category: "REGISTRY_RUN" | "REGISTRY_RUNONCE" | "STARTUP_FOLDER" | "SCHEDULED_TASK";
  entryType: "REGISTRY_VALUE" | "SHORTCUT" | "FILE" | "TASK";
  name: string;
  location: string;
  command: string | null;
  executablePath: string | null;
  arguments: string | null;
  workingDirectory: string | null;
  targetScope: "LOCAL_ABSOLUTE" | "OUTSIDE_SCOPE" | "UNRESOLVED" | "NOT_APPLICABLE";
  parseStatus: "PARSED" | "UNRESOLVED" | "UNSAFE" | "NOT_APPLICABLE";
  collectionStatus: "COLLECTED" | "PARTIAL" | "UNREADABLE" | "BROKEN" | "CANCELLED";
  enabled: boolean | null;
  triggerSummary: string | null;
  fileSizeBytes: number | null;
  modifiedAt: string | null;
  sourceApi: string;
  collectedAt: string;
  limitations: string[];
};

export type StartupInspection = {
  scanId: string;
  status: StartupInspectionStatus;
  platform: string;
  source: "windows-native" | "mocked";
  scannerVersion: string;
  inspectedAt: string;
  sources: StartupSourceStatusEntry[];
  entryCount: number;
  warnings: ScanWarning[];
  limitations: string[];
};

export type StartupOverview = {
  inspection: StartupInspection | null;
  entries: StartupEntry[];
  count: number;
  limit: number;
  offset: number;
};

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

export type HistoryEvidenceKind =
  | "emulator-installation"
  | "emulator-file"
  | "startup-entry"
  | "security-observation";
export type HistoryMatchStatus = "MATCHED" | "UNMATCHED" | "AMBIGUOUS";

export type HistoryDomainComparison = {
  domain: HistoryDomainName;
  status: HistoryDomainStatus;
  comparedItems: number;
  changeCount: number;
  detail: string | null;
  limitations: string[];
};

export type HistoryChange = {
  changeId: string;
  scanId: string;
  previousScanId: string | null;
  category: HistoryChangeCategory;
  domain: HistoryDomainName;
  evidenceKind: HistoryEvidenceKind;
  matchStatus: HistoryMatchStatus;
  itemKey: string;
  itemLabel: string;
  source: string;
  previousEvidenceId: string | null;
  currentEvidenceId: string | null;
  previousValue: string | null;
  currentValue: string | null;
  explanation: string;
  alternativeExplanations: string[];
  limitations: string[];
  previousObservedAt: string | null;
  currentObservedAt: string | null;
  createdAt: string;
};

export type HistoryComparison = {
  comparisonId: string;
  scanId: string;
  previousScanId: string | null;
  status: HistoryComparisonStatus;
  previousPlatform: string | null;
  previousScannerVersion: string | null;
  previousCollectorProvenance: "windows-native" | "mocked" | null;
  previousCompletedAt: string | null;
  domains: HistoryDomainComparison[];
  changeCount: number;
  changesTruncated: boolean;
  limitations: string[];
  comparedAt: string;
  createdAt: string;
};

export type HistoryOverview = {
  comparison: HistoryComparison | null;
  changes: HistoryChange[];
  count: number;
  limit: number;
  offset: number;
};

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

export type ScanModuleStatusRecord = {
  scanId: string;
  module: ScanModuleName;
  status: ScanModuleStatus;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  observedCount: number;
  checkedCount: number;
  skippedReason: string | null;
  detail: string | null;
  limitations: string[];
  warnings: string[];
};

export type ScanModuleSummary = {
  total: number;
  completed: number;
  partial: number;
  skipped: number;
  unavailable: number;
  failed: number;
  pending: number;
  running: number;
  cancelled: number;
};

export type ScanModuleOverview = {
  modules: ScanModuleStatusRecord[];
  summary: ScanModuleSummary;
};

/* Phase 2D.1 / 2D.2 — advisory AI analysis over persisted scanner evidence. */

export const AI_ANALYSIS_TYPES = ["evidence-summary", "finding-review", "finding-analysis"] as const;
export type AiAnalysisType = (typeof AI_ANALYSIS_TYPES)[number];

export const AI_INTERPRETATION_CERTAINTY = [
  "LOW",
  "MODERATE",
  "HIGH",
  "INSUFFICIENT_EVIDENCE",
] as const;
export type AiInterpretationCertainty = (typeof AI_INTERPRETATION_CERTAINTY)[number];

export const AI_ANALYSIS_STATEMENT_KINDS = [
  "FACT",
  "CLASSIFICATION",
  "INTERPRETATION",
  "QUESTION",
] as const;
export type AiAnalysisStatementKind = (typeof AI_ANALYSIS_STATEMENT_KINDS)[number];

export type AiAnalysisStatement = {
  kind: AiAnalysisStatementKind;
  statement: string;
  evidenceIds: string[];
  findingId?: string | null;
  generalAdvice?: boolean;
};

export type AiNextStep = {
  action: string;
  resolves: string;
};

export type AiDisagreement = {
  findingId: string;
  aiStatement: string;
};

export type AiFindingAnalysisResult = {
  advisory: true;
  summary: string;
  interpretationCertainty: AiInterpretationCertainty;
  /** Phase 3C — the profile the analysis was produced for. */
  gameProfile?: string | null;
  /** Legitimate explanations the analyst should keep in mind. */
  potentialFalsePositives?: string[];
  statements: AiAnalysisStatement[];
  possibleExplanations: string[];
  alternativeLegitimateExplanations: string[];
  uncertainties: string[];
  missingInformation: string[];
  evidenceIds: string[];
  findingIds: string[];
  nextSteps: AiNextStep[];
  coverageLimitations: string[];
  disagreements: AiDisagreement[];
};

export type AiAnalysisResult = {
  advisory: true;
  summary: string;
  observations: { statement: string; evidenceIds: string[] }[];
  possibleExplanations: string[];
  uncertainties: string[];
  evidenceIds: string[];
  nextSteps: string[];
  limitations: string[];
  confidence: "LOW" | "MEDIUM" | "HIGH";
};

export type ScanAiAnalysis = {
  analysisId: string;
  scanId: string;
  analysisType: string;
  provider: string;
  model: string;
  promptVersion: number;
  schemaVersion: number;
  evidenceIds: string[];
  status: "COMPLETED" | "FAILED";
  result: AiFindingAnalysisResult | AiAnalysisResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type ScanAiAnalysisPage = {
  analyses: ScanAiAnalysis[];
  count: number;
  limit: number;
  offset: number;
};

/* Phase 4D — the investigation dashboard. */

export type CoverageStatus =
  | "COMPLETE"
  | "PARTIAL"
  | "NOT_IMPLEMENTED"
  | "UNSUPPORTED"
  | "UNAVAILABLE"
  | "PERMISSION_DENIED"
  | "FAILED"
  | "SKIPPED";

export type EvidenceCoverageRecord = {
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

export type BaselineChange = {
  changeId: string;
  key: string;
  kind:
    | "ADDED"
    | "REMOVED"
    | "MODIFIED"
    | "UNCHANGED"
    | "NEWLY_OBSERVED"
    | "NO_LONGER_OBSERVABLE"
    | "UNABLE_TO_COMPARE"
    | "COLLECTOR_OR_SCHEMA_CHANGED";
  label: string;
  baselineValue: string | null;
  currentValue: string | null;
  explanation: string;
  alternativeExplanations: string[];
  limitations: string[];
};

export type BaselineComparison = {
  comparisonId: string;
  baselineId: string;
  baselineScanId: string;
  scanId: string;
  gameProfile: string | null;
  compatible: boolean;
  compatibilityReason: string;
  createdAt: string;
  changes: BaselineChange[];
  summary: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
    newlyObserved: number;
    noLongerObservable: number;
    unableToCompare: number;
  };
  limitations: string[];
};

export type ScannerOverview = {
  latestScan: ScanJob | null;
  coverage: CoverageSummary;
  findingsBySeverity: Record<string, number>;
  findingsTotal: number;
  incompleteChecks: number;
  collectionFailures: number;
  baselineComparison: BaselineComparison | null;
  recentScans: {
    scanId: string;
    status: ScanLifecycleStatus;
    gameProfile: ScanGameProfile | null;
    startedAt: string | null;
    completedAt: string | null;
    processCount: number;
    findingsCount: number;
  }[];
};

export type ScanListFilters = {
  limit?: number;
  profile?: ScanGameProfile;
  status?: ScanLifecycleStatus;
  search?: string;
};

/* Phase 2D.3 — the investigation report. */

export type InvestigationReport = {
  reportId: string;
  scanId: string;
  reportSchemaVersion: number;
  status: "COMPLETE" | "PARTIAL" | "INCOMPLETE" | "UNAVAILABLE";
  createdAt: string;
  scanStartedAt: string | null;
  scanCompletedAt: string | null;
  scanStatus: string;
  executiveSummary: {
    summary: string;
    completeness: "COMPLETE" | "PARTIAL" | "INCOMPLETE" | "UNAVAILABLE";
    majorLimitations: string[];
    aiAnalysisAvailable: boolean;
    deterministicFindingCount: number;
  };
  scanCoverage: {
    modulesAttempted: string[];
    modulesCompleted: string[];
    modulesPartiallyCompleted: string[];
    modulesSkipped: string[];
    modulesUnavailable: string[];
    modulesFailed: string[];
    modulesCancelled: string[];
    unavailableSources: string[];
    aiOmittedCategories: string[];
    aiOmittedEvidenceCount: number;
  };
  deterministicFindings: {
    findingId: string;
    category: string;
    ruleId: string;
    severity: string;
    classification: string;
    title: string;
    summary: string;
    evidenceReferences: string[];
    alternativeExplanations: string[];
    limitations: string[];
  }[];
  integrityAnalysis: {
    baselineAvailable: boolean;
    baselineStatus: string | null;
    baselineReferenceCount: number;
    verifiedMatches: number;
    verifiedMismatches: number;
    unverifiedFiles: number;
    inconclusiveComparisons: number;
    conflictingReferences: number;
    limitations: string[];
  };
  historicalChanges: {
    previousScanId: string | null;
    previousCompletedAt: string | null;
    comparisonStatus: string;
    comparisonAvailable: boolean;
    changes: {
      changeId: string;
      category: string;
      domain: string;
      itemLabel: string;
      previousEvidenceId: string | null;
      currentEvidenceId: string | null;
      explanation: string;
      alternativeExplanations: string[];
    }[];
    changesNotEvaluated: string[];
    scopeDifferences: string[];
    missingHistoricalEvidence: string[];
  };
  aiInterpretations: {
    analysisId: string;
    analysisType: string;
    status: string;
    provider: string;
    model: string;
    promptVersion: number;
    summary: string;
    evidenceIds: string[];
    observations: string[];
    alternativeExplanations: string[];
    uncertainties: string[];
    nextSteps: string[];
    advisory: true;
  }[];
  unresolvedQuestions: string[];
  methodology: {
    collectionMethods: string[];
    detectionCoverage: string[];
    unsupportedChecks: string[];
    evidenceSelectionLimitations: string[];
    aiProvider: string | null;
    aiModel: string | null;
    aiPromptVersion: number | null;
  };
  finalSummary: {
    established: string[];
    uncertain: string[];
    investigateNext: string[];
  };
};

export type FindingIntegrity = {
  classification: IntegrityClassification;
  confidence: string;
  baselineReferenceId: string | null;
  observedFacts: string[];
  referenceFacts: string[];
  recommendedNextStep: string;
  updatePossible: boolean;
};

export type ExecutableEvidence = {
  evidenceId: string;
  path: string | null;
  fileSizeBytes: EvidenceField<number | null>;
  createdAt: EvidenceField<string | null>;
  modifiedAt: EvidenceField<string | null>;
  sha256: EvidenceField<string | null>;
  signature: {
    status: SignatureStatus;
    method: SignatureMethod;
    signerName: string | null;
  };
  limitations: string[];
};

export type ProcessEvidence = {
  evidenceId: string;
  scanId: string;
  processId: number;
  parentProcessId: EvidenceField<number | null>;
  processName: EvidenceField<string | null>;
  executablePath: EvidenceField<string | null>;
  processStartTime: EvidenceField<string | null>;
  collectionTimestamp: string;
  executable: ExecutableEvidence | null;
  source: "windows-native" | "mocked";
  limitations: string[];
};

export type Finding = {
  findingId: string;
  scanId: string;
  ruleId: string;
  category: string;
  title: string;
  description: string;
  severity: string;
  verificationStatus: string;
  evidenceReferences: { kind: string; refId: string; label: string }[];
  limitations: string[];
  alternativeExplanations: string[];
  integrity?: FindingIntegrity;
  createdAt: string;
};

export const SCAN_EVENT_KINDS = ["command", "info", "success", "warn", "risk", "error"] as const;
export type ScanEventKind = (typeof SCAN_EVENT_KINDS)[number];

export type ScanEvent = {
  seq: number;
  kind: ScanEventKind;
  text: string;
  createdAt: string;
};

export type ScanEventsPage = {
  events: ScanEvent[];
  nextAfter: number | null;
};

export const RISK_BANDS = ["LOW", "MODERATE", "ELEVATED", "HIGH"] as const;
export type RiskBand = (typeof RISK_BANDS)[number];

export type RiskFactor = {
  id: string;
  label: string;
  occurrences: number;
  points: number;
};

export type IntegrityRisk = {
  basis: "heuristic";
  score: number;
  band: RiskBand;
  factors: RiskFactor[];
};

export type ScanReportStats = {
  evidenceRecords: number;
  evidenceTruncated: boolean;
  signatures: {
    valid: number;
    unsigned: number;
    invalid: number;
    unknown: number;
    unavailable: number;
    notChecked: number;
  };
  hashes: {
    present: number;
    missing: number;
  };
  paths: {
    withPath: number;
    withoutPath: number;
    system: number;
    userWritable: number;
    temp: number;
    other: number;
  };
};

export type ScanReport = {
  generatedAt: string;
  job: ScanJob;
  findings: Finding[];
  risk: IntegrityRisk;
  stats: ScanReportStats;
};

export type StartScanResult = {
  scanId: string;
  status: ScanLifecycleStatus;
  /** Phase 3A — the validated game profile the scan was started for. */
  gameProfile: ScanGameProfile | null;
};

export type EvidencePage = {
  evidence: ProcessEvidence[];
  count: number;
  limit: number;
  offset: number;
};

export class ScannerApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "ScannerApiError";
    this.code = code;
    this.status = status;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

type DynixTraceRuntimeBridge = {
  apiBaseUrl?: unknown;
  desktop?: boolean;
  platform?: string;
};

const RUNTIME_LOOPBACK_BASE_URL = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/i;

function resolveRuntimeBaseUrl(): string | null {
  // The installed desktop shell injects the actual ephemeral backend origin
  // through its context-isolated preload bridge. Only a loopback HTTP origin
  // is accepted, so an unexpected value can never redirect API traffic off
  // the local machine.
  const bridge = (globalThis as { dynixTrace?: DynixTraceRuntimeBridge }).dynixTrace;
  const candidate = bridge?.apiBaseUrl;
  if (typeof candidate !== "string") return null;
  const normalized = candidate.trim().replace(/\/+$/, "");
  if (!RUNTIME_LOOPBACK_BASE_URL.test(normalized)) return null;
  const port = Number.parseInt(normalized.slice(normalized.lastIndexOf(":") + 1), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const host = normalized.slice("http://".length, normalized.lastIndexOf(":"));
  return `http://${host.toLowerCase()}:${port}`;
}

function resolveDefaultBaseUrl(): string {
  const runtimeBaseUrl = resolveRuntimeBaseUrl();
  if (runtimeBaseUrl !== null) return runtimeBaseUrl;
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const configured = env?.VITE_SCANNER_API_URL;
  return configured && configured.length > 0 ? configured : DEFAULT_SCANNER_API_URL;
}

export const SCANNER_API_URL = resolveDefaultBaseUrl();

function invalidResponse(detail: string): ScannerApiError {
  return new ScannerApiError("INVALID_RESPONSE", 0, `Unexpected backend response: ${detail}.`);
}

function expectObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw invalidResponse(`${label} is not an object`);
  }
  return value as Record<string, unknown>;
}

function expectScanJob(value: unknown): ScanJob {
  const job = expectObject(value, "scan");
  if (typeof job.scanId !== "string" || typeof job.status !== "string") {
    throw invalidResponse("scan job is missing scanId or status");
  }
  if (!SCAN_LIFECYCLE_STATUSES.includes(job.status as ScanLifecycleStatus)) {
    throw invalidResponse(`unknown scan status "${job.status}"`);
  }
  if (!Array.isArray(job.warnings) || !Array.isArray(job.limitations)) {
    throw invalidResponse("scan job warnings/limitations are missing");
  }
  // Phase 3A: the game profile is optional in the payload only because a
  // historical scan may predate it. An unknown identifier is never accepted.
  if (job.gameProfile !== undefined && job.gameProfile !== null) {
    if (
      typeof job.gameProfile !== "string" ||
      !(SCAN_GAME_PROFILES as readonly string[]).includes(job.gameProfile)
    ) {
      throw invalidResponse("scan job carries an unknown game profile");
    }
  }
  return { ...(job as unknown as ScanJob), gameProfile: (job.gameProfile as ScanGameProfile | null | undefined) ?? null };
}

function expectScanEvent(value: unknown): ScanEvent {
  const event = expectObject(value, "scan event");
  if (typeof event.seq !== "number" || typeof event.text !== "string") {
    throw invalidResponse("scan event is missing seq or text");
  }
  if (!SCAN_EVENT_KINDS.includes(event.kind as ScanEventKind)) {
    throw invalidResponse(`unknown scan event kind "${String(event.kind)}"`);
  }
  if (typeof event.createdAt !== "string") {
    throw invalidResponse("scan event is missing createdAt");
  }
  return {
    seq: event.seq,
    kind: event.kind as ScanEventKind,
    text: event.text,
    createdAt: event.createdAt,
  };
}

export function createScannerClient(
  baseUrl: string = SCANNER_API_URL,
  fetchImpl: FetchLike = fetch,
) {  const inflightGets = new Map<string, Promise<unknown>>();

  async function perform<T>(path: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        ...init,
        credentials: "include",
        headers: {
          accept: "application/json",
          ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
          ...(init.headers as Record<string, string> | undefined),
        },
      });
    } catch {
      throw new ScannerApiError(
        "BACKEND_UNREACHABLE",
        0,
        "Local backend is not reachable. Start it with npm run dev inside the server/ directory.",
      );
    }

    if (!response.ok) {
      let code = `HTTP_${response.status}`;
      let message = `Request failed with HTTP ${response.status}.`;
      try {
        const body = (await response.json()) as { error?: { code?: string; message?: string } };
        if (typeof body?.error?.code === "string") code = body.error.code;
        if (typeof body?.error?.message === "string") message = body.error.message;
      } catch {
        // Non-JSON error body - keep the HTTP status defaults.
      }
      throw new ScannerApiError(code, response.status, message);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw invalidResponse("body is not valid JSON");
    }
  }

  function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const method = (init.method ?? "GET").toUpperCase();
    if (method !== "GET") {
      return perform<T>(path, init);
    }
    // React StrictMode mounts effects twice in development; identical
    // concurrent GETs share a single in-flight promise instead of
    // duplicating backend requests.
    const key = `${method} ${path}`;
    const existing = inflightGets.get(key);
    if (existing !== undefined) {
      return existing as Promise<T>;
    }
    const pending = perform<T>(path, init).finally(() => {
      inflightGets.delete(key);
    });
    inflightGets.set(key, pending);
    return pending;
  }

  return {
    getCapabilities: async (): Promise<ScannerCapabilities> => {
      const body = expectObject(await request<unknown>("/api/scanner/capabilities"), "capabilities envelope");
      const capabilities = expectObject(body.capabilities, "capabilities");
      if (typeof capabilities.platform !== "string" || typeof capabilities.osSupported !== "boolean") {
        throw invalidResponse("capabilities are missing platform or osSupported");
      }
      return capabilities as unknown as ScannerCapabilities;
    },

    startScan: async (gameProfile: ScanGameProfile): Promise<StartScanResult> => {
      const body = expectObject(
        await request<unknown>("/api/scanner/scans", {
          method: "POST",
          body: JSON.stringify({ gameProfile }),
        }),
        "start scan envelope",
      );
      const scan = expectObject(body.scan, "start scan result");
      if (typeof scan.scanId !== "string" || typeof scan.status !== "string") {
        throw invalidResponse("start scan result is missing scanId or status");
      }
      if (scan.gameProfile !== undefined && scan.gameProfile !== null) {
        if (
          typeof scan.gameProfile !== "string" ||
          !(SCAN_GAME_PROFILES as readonly string[]).includes(scan.gameProfile)
        ) {
          throw invalidResponse("start scan result carries an unknown game profile");
        }
      }
      return {
        scanId: scan.scanId,
        status: scan.status as ScanLifecycleStatus,
        gameProfile: (scan.gameProfile as ScanGameProfile | null | undefined) ?? null,
      };
    },

    getScan: async (scanId: string): Promise<ScanJob> => {
      const body = expectObject(await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}`), "scan envelope");
      return expectScanJob(body.scan);
    },

    listScans: async (limit: number = 50): Promise<ScanJob[]> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans?limit=${encodeURIComponent(String(limit))}`),
        "scan list envelope",
      );
      if (!Array.isArray(body.scans)) throw invalidResponse("scan list is missing");
      return body.scans.map(expectScanJob);
    },

    listScansFiltered: async (filters: ScanListFilters = {}): Promise<ScanJob[]> => {
      const query = new URLSearchParams();
      query.set("limit", String(filters.limit ?? 50));
      if (filters.profile !== undefined) query.set("profile", filters.profile);
      if (filters.status !== undefined) query.set("status", filters.status);
      if (filters.search !== undefined && filters.search.length > 0) {
        query.set("search", filters.search);
      }
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans?${query.toString()}`),
        "scan list envelope",
      );
      if (!Array.isArray(body.scans)) throw invalidResponse("scan list is missing");
      return body.scans.map(expectScanJob);
    },

    getOverview: async (): Promise<ScannerOverview> => {
      const body = expectObject(
        await request<unknown>("/api/scanner/overview"),
        "overview envelope",
      );
      return body as unknown as ScannerOverview;
    },

    getCoverage: async (scanId: string): Promise<{
      coverage: EvidenceCoverageRecord[];
      summary: CoverageSummary;
      gameProfile: ScanGameProfile | null;
    }> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/coverage`),
        "coverage envelope",
      );
      if (!Array.isArray(body.coverage)) {
        throw invalidResponse("coverage list is missing");
      }
      return {
        coverage: body.coverage as EvidenceCoverageRecord[],
        summary: body.summary as CoverageSummary,
        gameProfile: (body.gameProfile as ScanGameProfile | null) ?? null,
      };
    },

    getBaselineComparison: async (scanId: string): Promise<BaselineComparison | null> => {
      const body = expectObject(
        await request<unknown>(
          `/api/scanner/scans/${encodeURIComponent(scanId)}/baseline-comparison`,
        ),
        "baseline comparison envelope",
      );
      return (body.comparison as BaselineComparison | null) ?? null;
    },

    cancelScan: async (scanId: string): Promise<StartScanResult> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/cancel`, { method: "POST", body: "{}" }),
        "cancel scan envelope",
      );
      const scan = expectObject(body.scan, "cancel scan result");
      if (typeof scan.scanId !== "string" || typeof scan.status !== "string") {
        throw invalidResponse("cancel scan result is missing scanId or status");
      }
      return {
        scanId: scan.scanId,
        status: scan.status as ScanLifecycleStatus,
        gameProfile: (scan.gameProfile as ScanGameProfile | null | undefined) ?? null,
      };
    },

    getEvidence: async (scanId: string, options: { limit: number; offset: number }): Promise<EvidencePage> => {
      const query = `limit=${encodeURIComponent(String(options.limit))}&offset=${encodeURIComponent(String(options.offset))}`;
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/evidence?${query}`),
        "evidence envelope",
      );
      if (!Array.isArray(body.evidence)) throw invalidResponse("evidence list is missing");
      return {
        evidence: body.evidence as ProcessEvidence[],
        count: typeof body.count === "number" ? body.count : body.evidence.length,
        limit: typeof body.limit === "number" ? body.limit : options.limit,
        offset: typeof body.offset === "number" ? body.offset : options.offset,
      };
    },

    getFindings: async (scanId: string): Promise<Finding[]> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/findings`),
        "findings envelope",
      );
      if (!Array.isArray(body.findings)) throw invalidResponse("findings list is missing");
      return body.findings as Finding[];
    },

    getEmulators: async (scanId: string): Promise<EmulatorOverview> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/emulators`),
        "emulators envelope",
      );
      if (
        body.discovery !== null &&
        (typeof body.discovery !== "object" || Array.isArray(body.discovery))
      ) {
        throw invalidResponse("emulator discovery is malformed");
      }
      if (!Array.isArray(body.installations)) {
        throw invalidResponse("emulator installation list is missing");
      }
      return {
        discovery: body.discovery as EmulatorDiscovery | null,
        installations: body.installations as EmulatorInstallation[],
        count: typeof body.count === "number" ? body.count : body.installations.length,
      };
    },

    getEmulatorFiles: async (
      scanId: string,
      options: { installationId?: string; limit?: number; offset?: number } = {},
    ): Promise<EmulatorFilePage> => {
      const limit = options.limit ?? 200;
      const offset = options.offset ?? 0;
      const params = new URLSearchParams();
      if (options.installationId !== undefined) {
        params.set("installationId", options.installationId);
      }
      params.set("limit", String(limit));
      params.set("offset", String(offset));
      const body = expectObject(
        await request<unknown>(
          `/api/scanner/scans/${encodeURIComponent(scanId)}/emulator-files?${params.toString()}`,
        ),
        "emulator files envelope",
      );
      if (!Array.isArray(body.files)) throw invalidResponse("emulator file list is missing");
      return {
        files: body.files as EmulatorFileEvidence[],
        count: typeof body.count === "number" ? body.count : body.files.length,
        limit: typeof body.limit === "number" ? body.limit : limit,
        offset: typeof body.offset === "number" ? body.offset : offset,
      };
    },

    getIntegrity: async (scanId: string): Promise<IntegrityOverview> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/integrity`),
        "integrity envelope",
      );
      if (body.baseline !== null && (typeof body.baseline !== "object" || Array.isArray(body.baseline))) {
        throw invalidResponse("integrity baseline is malformed");
      }
      if (!Array.isArray(body.assessments)) throw invalidResponse("integrity assessments are missing");
      const summary = expectObject(body.summary, "integrity summary");
      if (typeof summary.filesAssessed !== "number") {
        throw invalidResponse("integrity summary is missing filesAssessed");
      }
      return {
        baseline: body.baseline as BaselineState | null,
        assessments: body.assessments as FileIntegrityAssessment[],
        count: typeof body.count === "number" ? body.count : body.assessments.length,
        limit: typeof body.limit === "number" ? body.limit : 200,
        offset: typeof body.offset === "number" ? body.offset : 0,
        summary: summary as unknown as IntegritySummary,
      };
    },

    getSecurity: async (
      scanId: string,
      options: { limit?: number; offset?: number } = {},
    ): Promise<SecurityOverview> => {
      const limit = options.limit ?? 200;
      const offset = options.offset ?? 0;
      const query = `limit=${encodeURIComponent(String(limit))}&offset=${encodeURIComponent(String(offset))}`;
      const body = expectObject(
        await request<unknown>(
          `/api/scanner/scans/${encodeURIComponent(scanId)}/security?${query}`,
        ),
        "security envelope",
      );
      if (
        body.posture !== null &&
        (typeof body.posture !== "object" || Array.isArray(body.posture))
      ) {
        throw invalidResponse("security posture is malformed");
      }
      if (!Array.isArray(body.observations)) {
        throw invalidResponse("security observations are missing");
      }
      return {
        posture: body.posture as SecurityPosture | null,
        observations: body.observations as SecurityObservation[],
        count: typeof body.count === "number" ? body.count : body.observations.length,
        limit: typeof body.limit === "number" ? body.limit : limit,
        offset: typeof body.offset === "number" ? body.offset : offset,
      };
    },

    getStartup: async (
      scanId: string,
      options: { limit?: number; offset?: number } = {},
    ): Promise<StartupOverview> => {
      const limit = options.limit ?? 200;
      const offset = options.offset ?? 0;
      const query = `limit=${encodeURIComponent(String(limit))}&offset=${encodeURIComponent(String(offset))}`;
      const body = expectObject(
        await request<unknown>(
          `/api/scanner/scans/${encodeURIComponent(scanId)}/startup?${query}`,
        ),
        "startup envelope",
      );
      if (
        body.inspection !== null &&
        (typeof body.inspection !== "object" || Array.isArray(body.inspection))
      ) {
        throw invalidResponse("startup inspection is malformed");
      }
      if (!Array.isArray(body.entries)) throw invalidResponse("startup entries are missing");
      return {
        inspection: body.inspection as StartupInspection | null,
        entries: body.entries as StartupEntry[],
        count: typeof body.count === "number" ? body.count : body.entries.length,
        limit: typeof body.limit === "number" ? body.limit : limit,
        offset: typeof body.offset === "number" ? body.offset : offset,
      };
    },

    getHistory: async (
      scanId: string,
      options: { limit?: number; offset?: number } = {},
    ): Promise<HistoryOverview> => {
      const limit = options.limit ?? 100;
      const offset = options.offset ?? 0;
      const query = `limit=${encodeURIComponent(String(limit))}&offset=${encodeURIComponent(String(offset))}`;
      const body = expectObject(
        await request<unknown>(
          `/api/scanner/scans/${encodeURIComponent(scanId)}/history?${query}`,
        ),
        "history envelope",
      );
      if (
        body.comparison !== null &&
        (typeof body.comparison !== "object" || Array.isArray(body.comparison))
      ) {
        throw invalidResponse("history comparison is malformed");
      }
      if (!Array.isArray(body.changes)) {
        throw invalidResponse("history changes are missing");
      }
      return {
        comparison: body.comparison as HistoryComparison | null,
        changes: body.changes as HistoryChange[],
        count: typeof body.count === "number" ? body.count : body.changes.length,
        limit: typeof body.limit === "number" ? body.limit : limit,
        offset: typeof body.offset === "number" ? body.offset : offset,
      };
    },

    getModules: async (scanId: string): Promise<ScanModuleOverview> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/modules`),
        "modules envelope",
      );
      if (!Array.isArray(body.modules)) {
        throw invalidResponse("module status list is missing");
      }
      const summary: ScanModuleSummary = {
        total: body.modules.length,
        completed: 0,
        partial: 0,
        skipped: 0,
        unavailable: 0,
        failed: 0,
        pending: 0,
        running: 0,
        cancelled: 0,
      };
      for (const module of body.modules) {
        const status = (module as { status?: string }).status;
        if (status === undefined) {
          throw invalidResponse("module status is missing");
        }
        if (!SCAN_MODULE_STATUSES.includes(status as ScanModuleStatus)) {
          throw invalidResponse(`module status "${status}" is not a known status`);
        }
        const key = status.toLowerCase() as keyof ScanModuleSummary;
        if (key !== "total") summary[key] += 1;
      }
      return {
        modules: body.modules as ScanModuleStatusRecord[],
        summary,
      };
    },

    getAnalyses: async (scanId: string): Promise<ScanAiAnalysisPage> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/analysis`),
        "analysis envelope",
      );
      if (!Array.isArray(body.analyses)) {
        throw invalidResponse("analysis list is missing");
      }
      return {
        analyses: body.analyses as ScanAiAnalysis[],
        count: typeof body.count === "number" ? body.count : body.analyses.length,
        limit: typeof body.limit === "number" ? body.limit : 20,
        offset: typeof body.offset === "number" ? body.offset : 0,
      };
    },

    runAnalysis: async (
      scanId: string,
      analysisType: AiAnalysisType = "finding-analysis",
    ): Promise<ScanAiAnalysis> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/analysis`, {
          method: "POST",
          body: JSON.stringify({ analysisType }),
        }),
        "analysis response",
      );
      if (typeof body.analysis !== "object" || body.analysis === null) {
        throw invalidResponse("analysis result is missing");
      }
      return body.analysis as ScanAiAnalysis;
    },

    getInvestigationReport: async (scanId: string): Promise<InvestigationReport> => {
      const body = expectObject(
        await request<unknown>(
          `/api/scanner/scans/${encodeURIComponent(scanId)}/investigation?format=json`,
        ),
        "investigation report envelope",
      );
      if (typeof body.report !== "object" || body.report === null) {
        throw invalidResponse("investigation report is missing");
      }
      return body.report as InvestigationReport;
    },

    getInvestigationReportMarkdown: async (scanId: string): Promise<string> => {
      let response: Response;
      try {
        response = await fetchImpl(
          `${baseUrl}/api/scanner/scans/${encodeURIComponent(scanId)}/investigation?format=markdown`,
          { headers: { accept: "text/markdown" }, credentials: "include" },
        );
      } catch {
        throw new ScannerApiError(
          "BACKEND_UNREACHABLE",
          0,
          "Local backend is not reachable. Start it with npm run dev inside the server/ directory.",
        );
      }
      if (!response.ok) {
        throw new ScannerApiError(
          "INVESTIGATION_EXPORT_FAILED",
          response.status,
          "The investigation report could not be exported.",
        );
      }
      return response.text();
    },

    getScanEvents: async (
      scanId: string,
      options: { after: number; limit?: number },
    ): Promise<ScanEventsPage> => {
      const limit = options.limit ?? 500;
      const query = `after=${encodeURIComponent(String(options.after))}&limit=${encodeURIComponent(String(limit))}`;
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/events?${query}`),
        "events envelope",
      );
      if (!Array.isArray(body.events)) throw invalidResponse("events list is missing");
      const events = body.events.map(expectScanEvent);
      const nextAfter =
        typeof body.nextAfter === "number"
          ? body.nextAfter
          : (events[events.length - 1]?.seq ?? null);
      return { events, nextAfter };
    },

    getScanReport: async (scanId: string): Promise<ScanReport> => {
      const body = expectObject(
        await request<unknown>(`/api/scanner/scans/${encodeURIComponent(scanId)}/report`),
        "report envelope",
      );
      const report = expectObject(body.report, "scan report");
      if (!Array.isArray(report.findings)) throw invalidResponse("report findings are missing");
      const risk = expectObject(report.risk, "report risk");
      if (risk.basis !== "heuristic" || typeof risk.score !== "number") {
        throw invalidResponse("report risk is missing its basis or score");
      }
      return {
        generatedAt: typeof report.generatedAt === "string" ? report.generatedAt : "",
        job: expectScanJob(report.job),
        findings: report.findings as Finding[],
        risk: risk as unknown as IntegrityRisk,
        stats: report.stats as unknown as ScanReportStats,
      };
    },
  };
}

export type ScannerClient = ReturnType<typeof createScannerClient>;

export function isTerminalStatus(status: ScanLifecycleStatus): boolean {
  return TERMINAL_SCAN_STATUSES.includes(status);
}
