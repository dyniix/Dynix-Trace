export const BRAND = "DYNIX";
export const BRAND_SUB = "TRACE";
export const BRAND_LINE = "SCAN · TRACE · REVEAL";
export const VERSION = "v1.0.0";

import type { ScanGameProfile } from "@/lib/scanner-api";

export const NAV_LINKS = [
  { label: "Console", href: "#console" },
  { label: "Evidence", href: "#evidence" },
  { label: "Docs", href: "#docs" },
] as const;

export const HERO_KICKER = "Every match leaves a signal.";

export const HERO_LINES = ["Reveal", "the truth."] as const;

export const HERO_PARAGRAPH =
  "DYNIX TRACE is an integrity console for competitive gaming. It reads the signal under the noise of every match, links what doesn't belong, and turns it into evidence. No accusations — just traces.";

export const CTAS = {
  secondary: "Explore Console",
  primary: "Initiate Scan",
  primaryActive: "Tracing…",
  primaryError: "Could not start the trace — is the local backend running?",
} as const;

export const STATUS = {
  idle: "Online",
  active: "Scanning",
} as const;

export const CORNER_STATUS = {
  idle: "SIGNAL INTEGRITY 100%",
  active: "TRACING SIGNAL…",
} as const;

export const MONITOR_LABEL = "Live session feed";
export const MONITOR_NOTE = "Tracing runs locally — real process data, never leaves this machine";

export const ROTATING_TEXT =
  "DYNIX TRACE • SAME GAME, A FAIRER TOMORROW • INTEGRITY CREATES BETTER GAMES • ";

export type Game = {
  id: string;
  /**
   * Phase 3A — the canonical, validated game profile sent to the backend with
   * every scan. The UI identifier is cosmetic; this is the persisted one.
   */
  profile: ScanGameProfile;
  name: string;
  hue: string;
  label: string;
  icon: string;
  iconClassName?: string;
  /** False for profiles whose scan pipeline is not available in this build. */
  supported: boolean;
  order: number;
};

export const GAME_PROFILE_LABELS: Record<ScanGameProfile, string> = {
  minecraft_java: "Minecraft Java",
  call_of_duty_mobile: "Call of Duty Mobile",
  free_fire: "Free Fire",
  bgmi: "BGMI",
  valorant: "Valorant",
};

export const GAMES: Game[] = [
  {
    id: "minecraft",
    profile: "minecraft_java",
    name: "Minecraft.exe",
    hue: "#5d9c4a",
    label: "Minecraft",
    icon: "/games/minecraft.png",
    supported: false,
    order: 5,
  },
  {
    id: "cod",
    profile: "call_of_duty_mobile",
    name: "Call of Duty.exe",
    hue: "#7b8a99",
    label: "Call of Duty",
    icon: "/games/call-of-duty.png",
    iconClassName: "saturate-[1.15]",
    supported: false,
    order: 4,
  },
  {
    id: "ff",
    profile: "free_fire",
    name: "FreeFire.exe",
    hue: "#ff6b1a",
    label: "Free Fire",
    icon: "/games/free-fire.png",
    supported: true,
    order: 2,
  },
  {
    id: "bgmi",
    profile: "bgmi",
    name: "BGMI.exe",
    hue: "#c8a24a",
    label: "BGMI",
    icon: "/games/bgmi.png",
    supported: true,
    order: 3,
  },
  {
    id: "valorant",
    profile: "valorant",
    name: "Valorant.exe",
    hue: "#ff4655",
    label: "Valorant",
    icon: "/games/valorant.png",
    supported: false,
    order: 1,
  },
];

export const TARGET_MODAL = {
  kicker: "DYNIX TRACE — TARGET SELECTION",
  title: "Select Target",
  subtitle: "Choose the game you want to inspect.",
  listLabel: "Game targets",
  summaryLabel: "Selected target",
  emptyHint: "Select a game to continue",
  confirm: "Continue",
  cancel: "Cancel",
  close: "Close target selection",
  unsupportedTitle: "Currently unsupported",
  unsupportedBody: "Scanning for this app is currently unsupported. Only BGMI and Free Fire scans are available.",
  unsupportedClose: "Close",
} as const;

export const CONSOLE = {
  kicker: "DYNIX TRACE — SYSTEM CONSOLE",
  title: "Trace Console",
  subtitle:
    "Live trace of this machine's running processes. Steps stream from the local backend as they happen — red lines mark high-probability evidence.",
  back: "Back to home",
  scopeNote:
    "Scope: running processes plus local emulator install evidence — this is not a full-machine scan.",
  refresh: "Refresh",
  reload: "Reload",

  terminalTitle: "dynix-trace — process inventory",
  terminalIdle: "no scans recorded yet — start the first trace from the home screen.",
  terminalWaiting: "waiting for the first backend step…",
  terminalLoading: "loading feed…",
  terminalEmpty: "no feed was recorded for this scan.",
  terminalBusy: "tracing — steps appear as they happen…",

  viewReport: "View report",
  autoOpenNote: "opening report…",

  platformLabel: "Platform",
  sourceLabel: "Source",
  sourceNative: "Windows native",
  sourceMocked: "Simulated (test)",
  featureLabels: {
    processInventory: "Process inventory",
    executableMetadata: "Executable metadata",
    sha256Hashing: "SHA-256 hashing",
    signatureVerification: "Signature verification",
    emulatorDiscovery: "Emulator discovery",
    emulatorFileIntegrity: "Emulator file integrity",
    baselineComparison: "Baseline comparison",
    securityPosture: "Security posture",
    startupPersistence: "Startup & persistence",
  },
  featureAvailable: "Available",
  featureUnavailable: "Unavailable",

  offlineTitle: "Backend offline",
  offlineBody:
    "The local backend is not reachable. Start it with npm run dev inside the server/ directory, then retry.",
  unavailableTitle: "Scanner unavailable",
  unavailableBody: "This platform cannot collect process inventory.",
  invalidTitle: "Unexpected backend response",
  invalidBody: "The backend replied in a shape the console cannot read. Retry, or check the backend logs.",
  statusOnline: "Backend online",
  statusConnecting: "Connecting",
  statusError: "Backend error",
  retry: "Retry",

  scanIdLabel: "Scan ID",
  gameProfileLabel: "Profile",
  processCountLabel: "proc",
  findingsCountLabel: "findings",
  warningsLabel: "Warnings",
  limitationsLabel: "Limitations",
  failureLabel: "Failure",
  stageLabel: "Stage",

  cancel: "Cancel scan",
  cancelArmed: "Confirm cancel",
  cancelBusy: "Cancelling…",
  cancelIdleNote: "Cancelling stops the running scan; recorded evidence stays in history.",

  pollDegradedNote: "Live updates paused — backend unreachable. The scan itself keeps running on the backend.",
  feedDegradedNote: "Feed paused — backend unreachable. The scan itself keeps running on the backend.",
  reconnect: "Reconnect",

  inventoryLabel: "Process inventory",
  inventoryEmpty: "No process records were persisted for this scan.",
  inventoryLoadFailed: "Could not load process inventory.",
  findingsLabel: "Findings",
  findingsEmpty: "No findings — the current ruleset found nothing suspicious in the recorded evidence.",
  findingsLoadFailed: "Could not load findings.",

  pickerLabel: "Recent scans",
  pickerPlaceholder: "Select a scan…",
  pickerEmpty: "No scans yet",
  pickerLoading: "Loading scans…",
  historyLoadFailed: "Could not load scan history.",
  noScansBody:
    "Scans start from the home screen — pick a target there and this console opens with the live feed.",
  noScansCta: "Initiate scan",

  pagerShowing: (from: number, to: number, total: number) => `Rows ${from}–${to} of ${total}`,
  pagerPrev: "Previous",
  pagerNext: "Next",
  pagerPage: (page: number) => `Page ${page}`,

  detailToggle: "Toggle row details",
  detailParentPid: "Parent PID",
  detailStartTime: "Started",
  detailEvidenceId: "Evidence ID",
  detailFilePath: "File path",
  detailFileSize: "File size",
  detailCreated: "Created",
  detailModified: "Modified",
  detailSha256: "SHA-256",
  detailSignatureMethod: "Signature method",
  detailSigner: "Signer",
  detailCollection: "Collected at",
  noneNote: "—",
} as const;

export const EVIDENCE = {
  kicker: "DYNIX TRACE — SCAN EVIDENCE",
  title: "Evidence Browser",
  subtitle:
    "One trace, one straight answer: does this PC show hacker signs? The full evidence is one click away.",
  back: "Back to console",
  browserLabel: "Evidence browser",
  reportIndexLabel: "Report index",
  reportIndex: [
    { id: "evidence-verdict", label: "Verdict" },
    { id: "evidence-details", label: "Technical details" },
  ],

  verdictLabel: "Hacker check",
  verdictCleanTitle: "No hacker signs found",
  verdictCleanBody: "This scan did not record any suspicious findings.",
  verdictCleanPartialBody:
    "No suspicious findings were recorded, but some checks were incomplete — review the warnings below.",
  verdictCleanNote: "This covers only the checks in this scan. It is not proof that the PC is clean.",
  verdictSuspiciousTitle: "Suspicious signs found",
  verdictSuspiciousBody:
    "Some recorded activity on this PC needs a closer look. Unsigned apps and tools can cause this — it is not proof of hacking.",
  verdictDangerTitle: "Hacker signs found",
  verdictDangerBody:
    "This scan found a hacking-style pattern (for example a system binary name running from an unexpected location, or a file that differs from a verified reference). Review the evidence below.",
  verdictRunningTitle: "Scan still running",
  verdictRunningBody: "The verdict will appear as soon as the scan finishes.",
  verdictSignalsLabel: "Top signals",
  verdictNoSignals: "No suspicious signals were recorded.",
  verdictMoreSignals: (count: number) =>
    `+${count} more recorded — open technical details for the rest.`,
  verdictStatFindings: "Findings",
  verdictStatRisk: "Risk score",
  verdictStatProcesses: "Processes scanned",
  verdictStatEvidence: "Evidence records",
  verdictCaveat:
    "Simple verdict from the signals recorded by this scan. Signals are heuristic, not proof — open technical details for the full evidence.",

  detailsToggle: "Technical details",
  detailsHint:
    "Risk breakdown, checks, emulators, startup, security, integrity, signals & inventory.",
  detailsShow: "Show",
  detailsHide: "Hide",
  pickerLabel: "Recorded scan",
  pickerPlaceholder: "Select a scan…",
  pickerLoading: "Loading scans…",
  pickerEmpty: "No scans recorded",
  pickerUnavailable: "History unavailable",
  listLabel: "Recorded scans",
  listEmpty: "No scans recorded yet. Start the first trace from the home screen.",
  listLoadFailed: "Could not load scan history.",
  newScan: "Initiate scan",
  loading: "Loading evidence…",
  loadFailed: "Could not load this report.",
  notFoundTitle: "Scan not found",
  notFoundBody: "This scan does not exist on the local backend.",
  retry: "Retry",
  generatedLabel: "Generated",
  reportFor: "Report for",

  metaLabel: "Trace metadata",
  metaStarted: "Started",
  metaDuration: "Duration",
  metaProcesses: "Processes",
  metaFindings: "Findings",

  riskLabel: "Integrity risk score",
  riskBasis:
    "Heuristic score out of 100 from recorded evidence — not a percentage, probability or verdict. Findings are signals for human review.",
  factorsLabel: "Score factors",
  factorOccurrences: (count: number) => `×${count}`,
  factorPoints: (points: number) => `+${points}`,
  noFactors: "No risk factors — nothing suspicious was recorded.",
  runningNote: "This scan is still running — results keep settling until it completes.",
  runningCta: "Watch live in console",

  statsLabel: "Evidence summary",
  statEvidence: "Evidence records",
  statSignatures: "Signatures",
  statHashes: "SHA-256 coverage",
  statPaths: "Path classes",
  sigValid: "Signed",
  sigUnsigned: "Unsigned",
  sigInvalid: "Invalid",
  sigUnknown: "Unknown",
  sigUnavailable: "Unavailable",
  sigNotChecked: "Not checked",
  hashPresent: "Hashed",
  hashMissing: "Missing",
  pathSystem: "System",
  pathUser: "User-writable",
  pathTemp: "Temp",
  pathOther: "Other",
  pathUnknown: "No path",
  evidenceTruncated: "Evidence set was truncated for this report.",

  emulatorLabel: "Emulator evidence",
  emulatorLoading: "Loading emulator evidence…",
  emulatorDiscoveryFailed: "Could not load emulator discovery.",
  emulatorFilesFailed: "Could not load emulator file evidence.",
  emulatorNoDiscovery:
    "Emulator discovery did not run for this scan. No emulator conclusion can be drawn.",
  emulatorNotDetected:
    "No supported emulator installation was detected. Emulator-specific file checks could not be performed; this is not a clean-system result.",
  emulatorTargets: "Target outcomes",
  emulatorInstallations: "Installations",
  emulatorNoInstallations: "No installation evidence was recorded.",
  emulatorSourcesChecked: "Sources checked",
  emulatorSourcesUnavailable: "Sources unavailable",
  emulatorObserved: "Observed",
  emulatorTarget: "Target",
  emulatorEvidenceSource: "Evidence source",
  emulatorConflicts: "Conflicting observations",
  emulatorNotInspected: "Not inspected",
  emulatorFiles: "Emulator files",
  emulatorNoFiles:
    "No emulator files were inspected. Missing file evidence is not evidence of tampering.",
  emulatorFileMore: (shown: number, total: number) => `Showing ${shown} of ${total} files.`,
  emulatorHash: "SHA-256",
  emulatorSignature: "Signature",
  emulatorVersion: "File version",
  emulatorSize: "Size",
  emulatorModified: "Modified",
  emulatorPath: "Path",
  emulatorPathChecks: "Path validation",
  emulatorExists: "Present",
  emulatorCollected: "Collected",
  emulatorCoverage: "Scan coverage",
  emulatorCoverageProcess: "Process inventory",
  emulatorCoverageDiscovery: "Emulator discovery",
  emulatorCoverageFiles: "File inspection",
  emulatorCoverageComplete: "Complete",
  emulatorCoveragePartial: "Partial — review warnings",
  emulatorCoverageNotRun: "Not performed",
  emulatorCoverageProcesses: (count: number) => `${count} process${count === 1 ? "" : "es"}`,
  emulatorCoverageInstallations: (count: number) =>
    `${count} installation${count === 1 ? "" : "s"}`,
  emulatorCoverageFilesValue: (inspected: number, hashed: number) =>
    `${inspected} file${inspected === 1 ? "" : "s"} · ${hashed} hashed`,
  emulatorProvenanceMocked: "Mocked test data",

  integrityLabel: "Baseline integrity",
  integrityBasis:
    "Deterministic comparison with version-aware references. A difference is investigation evidence, not a cheating verdict.",
  integrityLoading: "Loading baseline comparison…",
  integrityLoadFailed: "Could not load the baseline comparison.",
  integrityNoComparison:
    "No baseline comparison was recorded for this scan. File hashes and signatures remain informational only.",
  integrityNoVerified:
    "No independently verified baseline covers this scan. This cannot establish whether a file differs from a known-good reference.",
  integrityUnavailable:
    "The configured baseline could not be validated, so no trusted comparison was performed.",
  integrityCoverage: (files: number) =>
    `${files} file${files === 1 ? "" : "s"} assessed against the reference set`,
  integrityStatuses: {
    VERIFIED_AVAILABLE: "Verified reference available",
    NO_VERIFIED_BASELINE_AVAILABLE: "No verified reference",
    UNAVAILABLE: "Reference unavailable",
  },
  integrityMatches: "Verified matches",
  integrityMismatches: "Mismatches",
  integrityUpdates: "Possible updates",
  integrityUnverified: "Unverified files",
  integrityAnomalies: "Signature anomalies",
  integrityMissing: "Missing expected",
  integrityConflicts: "Conflicts",
  integrityInconclusive: "Inconclusive",
  integrityWarnings: "Collection warnings",
  integrityBaselineMeta: "Baseline provenance",
  integrityEntries: (verified: number, total: number) =>
    `${verified} verified · ${total} total entries`,
  integrityDetails: "Evidence & caveats",
  integrityObserved: "Observed",
  integrityReference: "Reference",
  integrityNextStep: "Next step",
  integrityAlternatives: "Alternative explanations",
  integrityReferences: "Evidence references",
  integrityClassification: "Classification",
  integrityConfidence: "Confidence",
  integrityUpdatePossible: "A newer file version suggests an update is possible.",
  integrityMore: (shown: number, total: number) => `Showing ${shown} of ${total} assessments.`,

  securityLabel: "Security posture",
  securityBasis:
    "Read-only Defender and Windows Security Center observations. A missing, denied or unavailable query is not proof that protection is disabled.",
  securityLoading: "Loading security posture…",
  securityLoadFailed: "Could not load the security posture.",
  securityNoInspection:
    "Security posture was not inspected for this scan. No protection-state conclusion can be drawn.",
  securityStatuses: {
    COMPLETED: "Inspected",
    PARTIAL: "Partially inspected",
    UNAVAILABLE: "Unavailable",
    FAILED: "Inspection failed",
    CANCELLED: "Cancelled",
  },
  securitySourceLabels: {
    "defender-status": "Defender status",
    "defender-preferences": "Defender exclusions",
    "security-center": "Security Center products",
  },
  securitySourceStatuses: {
    AVAILABLE: "Available",
    UNAVAILABLE: "Unavailable",
    ACCESS_DENIED: "Access denied",
    NOT_SUPPORTED: "Not supported",
    FAILED: "Query failed",
  },
  securitySources: "Providers",
  securityProtection: "Protection observations",
  securityExclusions: "Defender exclusions",
  securityNoExclusions: "No path, process or extension exclusions were returned by the provider.",
  securityExclusionCount: (count: number) =>
    `${count} exclusion${count === 1 ? "" : "s"} observed`,
  securityNoObservations:
    "The provider returned no usable observation. This is not evidence that Defender is disabled.",
  securityObservedAt: "Collected",
  securityProvenance: "Source",
  securityMocked: "Mocked test data",
  securityLimitations: "Limits & caveats",
  securityWarnings: "Collection warnings",
  securityUnavailableValue: "Not available",
  securityValueTrue: "Enabled",
  securityValueFalse: "Not enabled",
  securityNoConclusion:
    "Security state can be configured, overridden by policy or reported differently by another antivirus product. This panel is context, not a verdict.",
  securityMore: (shown: number, total: number) => `Showing ${shown} of ${total} observations.`,

  startupLabel: "Startup & persistence",
  startupBasis:
    "Read-only Run/RunOnce, Startup-folder and bounded Task Scheduler metadata. Existing at startup is not evidence of cheating; collected commands are never executed.",
  startupLoading: "Loading startup evidence…",
  startupLoadFailed: "Could not load startup evidence.",
  startupNoInspection:
    "Startup evidence was not inspected for this scan. No persistence conclusion can be drawn.",
  startupStatuses: {
    COMPLETED: "Inspected",
    PARTIAL: "Partially inspected",
    UNAVAILABLE: "Unavailable",
    FAILED: "Inspection failed",
    CANCELLED: "Cancelled",
  },
  startupSourceLabels: {
    "registry-hkcu-run": "HKCU Run",
    "registry-hkcu-runonce": "HKCU RunOnce",
    "registry-hklm-run": "HKLM Run",
    "registry-hklm-runonce": "HKLM RunOnce",
    "registry-hklm-wow64-run": "HKLM 32-bit Run",
    "registry-hklm-wow64-runonce": "HKLM 32-bit RunOnce",
    "startup-folder-user": "User Startup folder",
    "startup-folder-common": "Common Startup folder",
    "scheduled-tasks": "Scheduled tasks",
  },
  startupSourceStatuses: {
    AVAILABLE: "Available",
    UNAVAILABLE: "Unavailable",
    ACCESS_DENIED: "Access denied",
    NOT_SUPPORTED: "Not supported",
    NOT_CHECKED: "Not checked",
    FAILED: "Query failed",
  },
  startupSources: "Sources",
  startupEntries: "Collected entries",
  startupNoEntries:
    "The inspected sources returned no entries. This does not cover persistence mechanisms outside the listed sources.",
  startupEntryCount: (count: number) => `${count} entr${count === 1 ? "y" : "ies"} collected`,
  startupCollectionStatuses: {
    COLLECTED: "Collected",
    PARTIAL: "Partial",
    UNREADABLE: "Unreadable",
    BROKEN: "Broken shortcut",
    CANCELLED: "Cancelled",
  },
  startupParseStatuses: {
    PARSED: "Parsed",
    UNRESOLVED: "Command unresolved",
    UNSAFE: "Unsafe path",
    NOT_APPLICABLE: "Not applicable",
  },
  startupTargetNotFollowed: "Target outside inspected scope; not followed.",
  startupTaskEnabled: "Enabled",
  startupTaskDisabled: "Disabled",
  startupWarnings: "Collection warnings",
  startupLimitations: "Limits & caveats",
  startupObservedAt: "Collected",
  startupProvenance: "Source",
  startupMocked: "Mocked test data",
  startupNoConclusion:
    "This is configuration evidence, not a cheating verdict. Only the listed bounded sources were inspected.",
  startupMore: (shown: number, total: number) => `Showing ${shown} of ${total} entries.`,

  historyLabel: "Historical changes",
  historyBasis:
    "Deterministic comparison of completed local scans. A change is an observation, not a verdict: updates, reinstallations and administrative changes can look the same.",
  historyLoading: "Loading historical comparison...",
  historyLoadFailed: "Could not load historical comparison.",
  historyNoComparison:
    "No historical comparison is stored for this scan. This can happen for scans created before history tracking or when the comparison could not be recorded.",
  historyNoHistoryTitle: "No previous completed scan",
  historyNoHistoryBody:
    "Historical comparison becomes available after a second compatible scan completes. Existing evidence is not treated as newly suspicious.",
  historyIncompatibleTitle: "Comparison unavailable",
  historyIncompatibleBody:
    "The previous scan cannot be compared safely because its platform, collector scope or scanner version is incompatible.",
  historyNoChangesTitle: "No differences observed",
  historyNoChangesBody:
    "The compared evidence was compatible and no differences were recorded. This covers only the evidence types shown below.",
  historyIncompleteNoChangesTitle: "No comparable changes",
  historyIncompleteNoChangesBody:
    "No differences were recorded, but the comparison was not complete. This is not a clean no-change result.",
  historyStatuses: {
    NO_HISTORY: "No history",
    COMPLETE: "Complete",
    PARTIAL: "Partial",
    INCOMPLETE: "Incomplete",
    INCOMPATIBLE: "Incompatible",
  },
  historyDomainLabels: {
    "emulator-installations": "Emulator installations",
    "emulator-files": "Emulator files",
    "startup-entries": "Startup entries",
    "security-observations": "Security observations",
  },
  historyDomainStatuses: {
    COMPLETE: "Compared",
    PARTIAL: "Partial",
    NOT_COLLECTED: "Not collected",
    INCOMPLETE: "Incomplete",
    INCOMPATIBLE: "Incompatible",
    AMBIGUOUS: "Ambiguous",
  },
  historyCategories: {
    FIRST_OBSERVATION: "First observation",
    FILE_HASH_CHANGED: "File hash changed",
    FILE_METADATA_CHANGED: "File metadata changed",
    SIGNATURE_STATUS_CHANGED: "Signature status changed",
    EMULATOR_VERSION_CHANGED: "Emulator version changed",
    INSTALLATION_APPEARED: "Installation appeared",
    INSTALLATION_DISAPPEARED: "Installation disappeared",
    STARTUP_ENTRY_ADDED: "Startup entry added",
    STARTUP_ENTRY_REMOVED: "Startup entry removed",
    STARTUP_ENTRY_CHANGED: "Startup entry changed",
    SECURITY_CONFIGURATION_CHANGED: "Security configuration changed",
    OBSERVATION_RECOVERED: "Observation recovered",
    OBSERVATION_UNAVAILABLE: "Observation unavailable",
    INSUFFICIENT_HISTORY: "Insufficient history",
    AMBIGUOUS_MATCH: "Ambiguous match",
    COLLECTION_SCOPE_CHANGED: "Collection scope changed",
  },
  historyPreviousScan: "Previous scan",
  historyComparedAt: "Compared",
  historyPreviousCompletedAt: "Previous scan completed",
  historyChangeCount: (count: number) => `${count} recorded change${count === 1 ? "" : "s"}`,
  historyShowing: (shown: number, total: number) => `Showing ${shown} of ${total} changes.`,
  historyPreviousValue: "Before",
  historyCurrentValue: "Now",
  historyNoValue: "Not observed",
  historyDetails: "Alternatives & caveats",
  historyAlternatives: "Possible explanations",
  historyLimitations: "Limits & caveats",
  historyEvidenceReferences: "Evidence references",
  historyRelatedEvidence: "Open related evidence",
  historyLoadMore: "Load more changes",
  historyTruncated:
    "The comparison reached its storage bound. Additional changes are not listed.",
  historyFirstScanNoFindings:
    "A first observation does not create a finding. Findings remain limited to deterministic evidence rules.",

  moduleLabel: "Module status",
  moduleBasis:
    "Every scan module reports its own outcome. A skipped, unavailable or failed check is never shown as a successful one.",
  moduleNames: {
    "process-inventory": "Process inventory",
    "emulator-discovery": "Emulator discovery",
    "emulator-file-integrity": "Emulator file integrity",
    "baseline-comparison": "Baseline comparison",
    "security-posture": "Security posture",
    "startup-persistence": "Startup & persistence",
    "historical-comparison": "Historical comparison",
  },
  moduleStatuses: {
    PENDING: "Pending",
    RUNNING: "Running",
    COMPLETED: "Completed",
    PARTIAL: "Partial",
    SKIPPED: "Skipped",
    UNAVAILABLE: "Unavailable",
    FAILED: "Failed",
    CANCELLED: "Cancelled",
  },
  moduleUnavailableLabel: "Unavailable checks",
  moduleUnavailableEmpty:
    "Every module of this scan completed or was explicitly skipped with a reason.",
  moduleObserved: "observed",
  moduleChecked: "checked",
  moduleDuration: "duration",
  moduleLoading: "Loading module status...",
  moduleLoadFailed: "Could not load module status.",
  moduleRetry: "Retry",
  moduleReason: "Reason",
  moduleLimitations: "Limits & caveats",
  moduleWarnings: "Warnings",
  moduleNoRecords: "No module status was recorded for this scan.",

  metaGameProfile: "Game profile",
  metaGameProfileUnknown: "Unknown (pre-profile scan)",

  aiInterpretationLabel: "AI interpretation",
  aiInterpretationBasis:
    "Advisory analysis produced from the persisted scanner evidence of this scan. It can explain and correlate evidence; it never changes a deterministic finding and is never a verified scanner result.",
  aiAnalysisLoading: "Loading AI analysis...",
  aiAnalysisLoadFailed: "Could not load the AI analysis.",
  aiAnalysisFailed: "The AI analysis did not complete.",
  aiAnalysisEmpty:
    "No AI analysis has been requested for this scan yet. An analysis is advisory and never changes the deterministic findings.",
  aiAnalysisRun: "Run AI analysis",
  aiAnalysisRunning: "Analysing...",
  aiAnalysisExplanations: "Possible explanations",
  aiAnalysisAlternatives: "Alternative legitimate explanations",
  aiAnalysisUncertainties: "Uncertainties and missing information",
  aiAnalysisCoverage: "Coverage limitations",
  aiAnalysisNextSteps: "Recommended next checks (read-only)",
  aiAnalysisDisagreement: "Flagged for review — AI did not confirm this finding",
  aiAnalysisGeneralAdvice: "General advice, not an evidence-specific claim",
  aiAnalysisPrompt: "prompt",
  aiAnalysisAdvisory: "Advisory only",
  aiFalsePositives: "Potential false positives to consider",
  aiCoverageLimits: "Coverage limitations",
  aiNotInspected:
    "Game-specific capabilities that are not implemented or were not inspected are reported as NOT_INSPECTED — not as a clean result.",

  reportLabel: "Investigation report",
  reportLoading: "Building the investigation report...",
  reportLoadFailed: "Could not build the investigation report.",
  reportExportFailed: "The report could not be exported.",
  reportExportJson: "Export JSON",
  reportExportMarkdown: "Export Markdown",
  reportId: "Report id",
  reportSchema: "Report schema",
  reportSectionCoverage: "Scan coverage",
  reportSectionFindings: "Deterministic findings",
  reportSectionIntegrity: "Integrity analysis",
  reportSectionHistory: "Historical changes",
  reportSectionAi: "AI interpretations (advisory)",
  reportSectionQuestions: "Unresolved questions",
  reportSectionMethodology: "Methodology and limitations",
  reportSectionFinal: "Final summary",
  reportUnavailableSources: "Sources that could not be inspected",
  reportNoFindingsNote:
    "No deterministic finding was recorded. This is not proof that the system is clean.",
  reportNoAi: "No AI analysis is available for this scan.",
  reportPreviousScan: "Previous scan:",
  reportUnresolved: "Unresolved",
  reportMethods: "Collection methods used",
  reportUnsupported: "Unsupported checks",
  reportSelectionLimits: "Evidence-selection limitations",
  reportEstablished: "What is established",
  reportUncertain: "What remains uncertain",
  reportNext: "What to investigate next",

  dashboardLabel: "Investigation dashboard",
  dashboardLoading: "Loading the investigation dashboard...",
  dashboardLoadFailed: "Could not load the investigation dashboard.",
  dashboardRefresh: "Refresh",
  dashboardLatestStatus: "Latest status",
  dashboardProfile: "Game profile",
  dashboardUnknownProfile: "Unknown",
  dashboardDuration: "Duration",
  dashboardCoverage: "Coverage",
  dashboardIncomplete: "Incomplete checks",
  dashboardFindings: "Findings",
  dashboardCoverageDetail: "Evidence coverage",
  dashboardBaseline: "Baseline comparison",
  dashboardRecent: "Recent scans",
  coverageEmpty: "No coverage was recorded for this scan.",
  coverageRequired: "required",
  coverageRecords: "records",
  baselineEmpty: "No baseline has been accepted for comparison yet.",
  baselineId: "Baseline:",
  baselineCompatible: "compatible",
  baselineIncompatible: "not comparable",
  baselineAdded: "Added",
  baselineModified: "Modified",
  baselineUnchanged: "Unchanged",
  baselineUnobservable: "Not comparable",
  findingsExplorerLabel: "Findings explorer",
  findingsExplorerEmpty: "No findings were recorded for this scan.",
  findingsExplorerConfidence: "Confidence",
  findingsExplorerClassification: "Classification",
  findingsExplorerEvidence: "Evidence",
  historyPanelLabel: "Scan history",
  historyEmpty: "No scans match the current filters.",
  historyProfileFilter: "Profile",
  historyStatusFilter: "Status",
  historyAllProfiles: "All profiles",
  historyAllStatuses: "All statuses",
  historySearch: "Search scan id",
  historySearchButton: "Search",

  exportJson: "Download JSON",
  exportCopy: "Copy JSON",
  copied: "Copied",
  copyFailed: "Copy failed",
} as const;

export const DOCS = {
  kicker: "DYNIX TRACE — DOCUMENTATION",
  title: "Docs",
  subtitle:
    "The project README on one page: what the trace does, how a scan flows from the process table to the report, and the limits it never hides.",
  back: "Back to home",
  openConsole: "Open console",
  readmeLabel: "README · workflow",
  contentsLabel: "Contents",
  contents: [
    { id: "docs-overview", label: "Intro" },
    { id: "docs-flow", label: "Pipeline" },
    { id: "docs-rules", label: "Detection" },
    { id: "docs-bands", label: "Bands" },
    { id: "docs-stack", label: "Runtime" },
    { id: "docs-api", label: "Endpoints" },
    { id: "docs-limits", label: "Limits" },
  ],

  overviewLabel: "Overview",
  overview: [
    "DYNIX TRACE is an integrity console for competitive gaming — a branding concept. It never touches a game process, never injects and never modifies anything: it reads the process table of this machine and turns what it finds into evidence.",
    "Everything shown is real data from the local backend. No result is simulated, no finding is invented, and no percentage is guessed — progress is a stage, never a fabricated percent.",
  ],

  flowLabel: "Scan workflow",
  flowNote: "Seven stages, one pipeline",
  flow: [
    {
      title: "Start",
      body: "The console requests a scan from the local backend. The request is strictly empty — no commands, no paths, nothing to inject.",
    },
    {
      title: "Discover",
      body: "Read-only emulator discovery checks uninstall registry metadata and vendor default directories. BlueStacks 5, BlueStacks 4, MSI App Player 5 and MSI App Player 4 installations are matched to their major-line targets and listed as OBSERVED or INFERRED; a product or version is only claimed when the local evidence supports it.",
    },
    {
      title: "Collect",
      body: "A windows-native collector enumerates the running processes through a read-only CIM query (Win32_Process).",
    },
    {
      title: "Normalize",
      body: "Raw records become typed evidence. Missing values stay UNKNOWN — nothing is guessed or silently filled in.",
    },
    {
      title: "Inspect",
      body: "Every unique executable is hashed once (SHA-256) and checked against Windows Authenticode signatures. Discovered emulator files get the same read-only treatment, then a deterministic baseline step compares only family, version and path-compatible references.",
    },
    {
      title: "Rules",
      body: "Three deterministic risk rules review process evidence, while separate integrity rules report matches, mismatches, missing files, signature anomalies and conflicts. Every finding carries its evidence references and caveats.",
    },
    {
      title: "Report",
      body: "A capped heuristic score and honest statistics become the report — viewable, downloadable, and copyable as JSON.",
    },
  ],

  rulesLabel: "Detection rules",
  rules: [
    {
      id: "R1",
      name: "Masquerading system binary",
      severity: "High",
      points: "25 pts · cap 50",
      body: "A core Windows binary name (svchost.exe, lsass.exe, …) running from outside its real system directory.",
    },
    {
      id: "R2",
      name: "Unsigned in user-writable location",
      severity: "High",
      points: "12 pts · cap 48",
      body: "An UNSIGNED or INVALID executable running from a user-writable or temp directory.",
    },
    {
      id: "R3",
      name: "Executable in temp",
      severity: "Medium",
      points: "4 pts · cap 12",
      body: "Any other executable running from a temp directory — installers and updaters land there too.",
    },
  ],

  bandsLabel: "Risk bands",
  bands: [
    { label: "Low", range: "0–14" },
    { label: "Moderate", range: "15–39" },
    { label: "Elevated", range: "40–69" },
    { label: "High", range: "70–100" },
  ],

  stackLabel: "Stack",
  stack: "React 19 · Vite 8 · TypeScript · Tailwind CSS v4 · motion — Fastify 5 · node:sqlite · zod",

  apiLabel: "Local API",
  api: [
    { method: "GET", path: "/api/scanner/scans/:id/events", note: "Console feed, cursor-based" },
    { method: "GET", path: "/api/scanner/scans/:id/emulators", note: "Emulator discovery + installations" },
    { method: "GET", path: "/api/scanner/scans/:id/integrity", note: "Baseline comparison + provenance" },
    { method: "GET", path: "/api/scanner/scans/:id/security", note: "Defender status + exclusions" },
    { method: "GET", path: "/api/scanner/scans/:id/report", note: "Risk, findings, statistics" },
  ],

  limitsLabel: "Honest limits",
  limits: [
    "Running processes plus read-only emulator discovery — this is not a full-machine scan.",
    "An installed emulator is an observation, never a finding by itself.",
    "No verified vendor baseline is bundled. Without one, a hash cannot establish whether a file matches a known-good reference.",
    "Imported baselines stay unverified and can never escalate their own trust.",
    "Defender status and exclusions are read-only observations. Access-denied or unavailable queries are never treated as disabled protection.",
    "An exclusion alone is not evidence of cheating or malicious intent; excluded content is never opened.",
    "Paths, hashes and signatures describe the system at scan time.",
    "Unsigned or temp execution is not proof of cheating — findings are signals for human review.",
    "The score is a heuristic, not a verdict.",
    "The backend is local and loopback-only — scan data never leaves this machine.",
  ],

  footer: "Loopback-only backend · findings need human review",
} as const;

export const AI_CONFIG = {
  trigger: "AI ACTIVE",
  kicker: "DYNIX TRACE — AI CONFIGURATION",
  title: "AI Configuration",
  subtitle:
    "Connect a model provider for future analysis. Credentials are stored by the local backend on this machine — never in the browser.",
  close: "Close AI configuration",
  providerLabel: "Provider",
  baseUrlLabel: "Base URL",
  baseUrlPlaceholder: "https://api.openai.com/v1",
  modelLabel: "Model",
  modelPlaceholder: "gpt-4o-mini",
  apiKeyLabel: "API key",
  apiKeyPlaceholder: "Paste the provider API key",
  apiKeyKeepPlaceholder: "Leave empty to keep the saved key",
  apiKeyStoredNote: "A key is saved on this machine — the current value is never shown.",
  loadingNote: "Loading configuration…",
  testingNote: "Testing connection…",
  idleNote: "Saved on the local backend only — never in the browser.",
  savedNote: "Configuration saved to the local backend.",
  savingNote: "Saving configuration…",
  resetNote: "Configuration removed from the local backend.",
  summaryLabel: "Config status",
  keySaved: "key saved",
  noKey: "no key",
  emptyHint: "Not configured yet",
  test: "Test Connection",
  reset: "Reset",
  resetConfirm: "Confirm reset",
  resetConfirmNote: "Click again to erase the stored configuration from this machine.",
  save: "Save Configuration",
  showKey: "Show API key",
  hideKey: "Hide API key",
  connectionLabel: "Connection status",
  connectionNotConnected: "Not connected",
  connectionTesting: "Testing connection",
  connectionConnected: "Connected",
  connectionFailed: "Connection failed",
  advancedLabel: "Advanced",
  timeoutLabel: "Request timeout (seconds)",
  timeoutHint: "1–60 seconds. Used for the next connection test and future AI requests.",
  maxRetriesLabel: "Max retries",
  maxRetriesHint: "0–5. Retries only transient network failures, never HTTP errors.",
  organizationLabel: "Organization / project ID",
  organizationPlaceholder: "org-… (optional)",
  organizationHint: "Optional. Sent as OpenAI-Organization for OpenAI-compatible providers.",
  invalidBaseUrl: "Base URL must start with http:// or https://.",
  invalidTimeout: "Request timeout must be between 1 and 60 seconds.",
  invalidRetries: "Max retries must be a whole number between 0 and 5.",
} as const;
