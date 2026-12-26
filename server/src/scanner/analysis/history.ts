import { createHash } from "node:crypto";
import {
  EMULATOR_TARGETS,
  type EmulatorDiscoveryResult,
  type EmulatorFileEvidence,
  type EmulatorInstallationEvidence,
  type HistoryChange,
  type HistoryChangeCategory,
  type HistoryComparison,
  type HistoryComparisonStatus,
  type HistoryDomainComparison,
  type HistoryDomainName,
  type HistoryEvidenceKind,
  type HistoryMatchStatus,
  type ScanJob,
  type SecurityObservation,
  type SecurityPosture,
  type StartupEntry,
  type StartupInspection,
} from "../contracts.ts";

export const MAX_HISTORY_CHANGES = 1000;
export const HISTORY_SNAPSHOT_LIMIT = 1000;

const DOMAIN_ORDER: readonly HistoryDomainName[] = [
  "emulator-installations",
  "emulator-files",
  "startup-entries",
  "security-observations",
];

const CATEGORY_ORDER: readonly HistoryChangeCategory[] = [
  "INSTALLATION_APPEARED",
  "INSTALLATION_DISAPPEARED",
  "EMULATOR_VERSION_CHANGED",
  "FIRST_OBSERVATION",
  "FILE_HASH_CHANGED",
  "SIGNATURE_STATUS_CHANGED",
  "FILE_METADATA_CHANGED",
  "STARTUP_ENTRY_ADDED",
  "STARTUP_ENTRY_REMOVED",
  "STARTUP_ENTRY_CHANGED",
  "SECURITY_CONFIGURATION_CHANGED",
  "OBSERVATION_RECOVERED",
  "OBSERVATION_UNAVAILABLE",
  "INSUFFICIENT_HISTORY",
  "AMBIGUOUS_MATCH",
  "COLLECTION_SCOPE_CHANGED",
];

const VALUE_BEARING_STATUSES: ReadonlySet<string> = new Set([
  "OBSERVED",
  "VERIFIED",
  "INFERRED",
]);

const SIGNATURE_RESULT_STATUSES: ReadonlySet<string> = new Set([
  "VALID",
  "INVALID",
  "UNSIGNED",
]);

const COMPLETED_SCAN_STATUSES: ReadonlySet<string> = new Set([
  "COMPLETED",
  "COMPLETED_WITH_WARNINGS",
]);

export type HistorySnapshot = {
  job: ScanJob;
  discovery: EmulatorDiscoveryResult | null;
  installations: readonly EmulatorInstallationEvidence[];
  files: readonly EmulatorFileEvidence[];
  startupInspection: StartupInspection | null;
  startupEntries: readonly StartupEntry[];
  securityPosture: SecurityPosture | null;
  securityObservations: readonly SecurityObservation[];
};

export type HistoryComparisonInput = {
  current: HistorySnapshot;
  previous: HistorySnapshot | null;
  now: string;
};

export type HistoryComparisonResult = {
  comparison: HistoryComparison;
  changes: HistoryChange[];
};

type ChangeInput = {
  category: HistoryChangeCategory;
  domain: HistoryDomainName;
  evidenceKind: HistoryEvidenceKind;
  matchStatus?: HistoryMatchStatus;
  itemKey: string;
  itemLabel: string;
  source: string;
  previousEvidenceId?: string | null;
  currentEvidenceId?: string | null;
  previousValue?: string | null;
  currentValue?: string | null;
  explanation: string;
  alternativeExplanations?: readonly string[];
  limitations?: readonly string[];
  previousObservedAt?: string | null;
  currentObservedAt?: string | null;
};

type DomainResult = {
  domain: HistoryDomainName;
  status: HistoryDomainComparison["status"];
  comparedItems: number;
  changes: HistoryChange[];
  detail: string | null;
  limitations: string[];
};

type InstallationPair = {
  previous: EmulatorInstallationEvidence;
  current: EmulatorInstallationEvidence;
  key: string;
  note: string | null;
};

type InstallResult = DomainResult & {
  pairs: InstallationPair[];
};

function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, Math.max(1, max - 1))}…`;
}

function nonEmpty(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function safeValue(value: string | null | undefined, max: number = 600): string | null {
  const normalized = value === undefined ? null : nonEmpty(value);
  return normalized === null ? null : clip(normalized, max);
}

function normalizeToken(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function normalizePath(value: string): string {
  return normalizeToken(value.replace(/\//g, "\\").replace(/\\+$/g, ""));
}

function boundedKey(parts: readonly string[], max: number = 500): string {
  const joined = parts.join("|");
  if (joined.length <= max) return joined;
  const digest = createHash("sha256").update(joined).digest("hex").slice(0, 32);
  return `${clip(parts[0] ?? "history", Math.max(1, max - 40))}|sha256:${digest}`;
}

function hashText(value: string): string {
  return `sha256:${value.slice(0, 16)}…`;
}

function boolText(value: boolean | null): string {
  return value === null ? "unknown" : value ? "true" : "false";
}

function addLimitation(target: string[], value: string): void {
  if (target.length < 8 && !target.includes(value)) {
    target.push(clip(value, 300));
  }
}

function versionText(installation: EmulatorInstallationEvidence): string | null {
  if (installation.observedVersion !== null) return installation.observedVersion;
  const normalized = installation.normalizedVersion;
  if (normalized === null) return null;
  return [
    normalized.major,
    normalized.minor,
    normalized.build ?? 0,
    normalized.revision ?? 0,
  ].join(".");
}

function isVersionCompatible(previous: string, current: string): boolean {
  const previousParts = /^(\d+)\.(\d+)/.exec(previous);
  const currentParts = /^(\d+)\.(\d+)/.exec(current);
  if (previousParts !== null && currentParts !== null) {
    return previousParts[1] === currentParts[1] && previousParts[2] === currentParts[2];
  }
  return previous === current;
}

function makeChange(
  currentScanId: string,
  previousScanId: string | null,
  createdAt: string,
  input: ChangeInput,
): HistoryChange {
  const identity = [
    currentScanId,
    previousScanId ?? "none",
    input.category,
    input.domain,
    input.itemKey,
    input.previousEvidenceId ?? "none",
    input.currentEvidenceId ?? "none",
  ].join("|");
  const digest = createHash("sha256").update(identity).digest("hex").slice(0, 24);
  return {
    changeId: `${currentScanId}:history:${digest}`,
    scanId: currentScanId,
    previousScanId,
    category: input.category,
    domain: input.domain,
    evidenceKind: input.evidenceKind,
    matchStatus: input.matchStatus ?? "MATCHED",
    itemKey: clip(input.itemKey, 500),
    itemLabel: clip(input.itemLabel, 300),
    source: clip(input.source, 160),
    previousEvidenceId: input.previousEvidenceId ?? null,
    currentEvidenceId: input.currentEvidenceId ?? null,
    previousValue: safeValue(input.previousValue),
    currentValue: safeValue(input.currentValue),
    explanation: clip(input.explanation, 600),
    alternativeExplanations: (input.alternativeExplanations ?? []).slice(0, 6).map((value) => clip(value, 500)),
    limitations: (input.limitations ?? []).slice(0, 8).map((value) => clip(value, 300)),
    previousObservedAt: input.previousObservedAt ?? null,
    currentObservedAt: input.currentObservedAt ?? null,
    createdAt,
  };
}

function baseDomains(status: HistoryDomainComparison["status"], detail: string): HistoryDomainComparison[] {
  return DOMAIN_ORDER.map((domain) => ({
    domain,
    status,
    comparedItems: 0,
    changeCount: 0,
    detail: clip(detail, 300),
    limitations: [],
  }));
}

function standardLimitations(): string[] {
  return [
    "Historical changes describe differences between two observations; they do not establish cause or intent.",
    "This comparison uses the local scan database; a copied database does not prove both scans came from the same physical machine.",
    "Process presence is excluded from historical matching because running processes are ephemeral.",
  ];
}

function installationIdentity(installation: EmulatorInstallationEvidence): string | null {
  if (installation.installPath !== null) {
    return `path:${installation.family}:${normalizePath(installation.installPath)}`;
  }
  if (installation.registryKey !== null) {
    return `registry:${installation.family}:${normalizeToken(installation.registryKey)}`;
  }
  return null;
}

function installationLabel(installation: EmulatorInstallationEvidence): string {
  return clip(`${installation.productName} (${installation.family})`, 300);
}

function compareInstallations(
  previous: HistorySnapshot,
  current: HistorySnapshot,
  now: string,
): InstallResult {
  const domain: HistoryDomainName = "emulator-installations";
  const changes: HistoryChange[] = [];
  const limitations: string[] = [];
  const pairs: InstallationPair[] = [];
  const previousDiscovery = previous.discovery;
  const currentDiscovery = current.discovery;

  if (previousDiscovery === null && currentDiscovery === null) {
    return {
      domain,
      status: "NOT_COLLECTED",
      comparedItems: 0,
      changes,
      detail: "Emulator discovery was not collected by either scan.",
      limitations,
      pairs,
    };
  }
  if (previousDiscovery === null || currentDiscovery === null) {
    addLimitation(limitations, "Emulator discovery is missing from one scan; installations cannot be matched.");
    return {
      domain,
      status: "INCOMPLETE",
      comparedItems: 0,
      changes,
      detail: "Emulator discovery is missing from one scan.",
      limitations,
      pairs,
    };
  }
  if (previousDiscovery.status === "FAILED" || currentDiscovery.status === "FAILED") {
    addLimitation(limitations, "Emulator discovery failed in at least one scan; absence is not interpreted.");
    return {
      domain,
      status: "INCOMPLETE",
      comparedItems: 0,
      changes,
      detail: "Emulator discovery failed in at least one scan.",
      limitations,
      pairs,
    };
  }

  const previousRemaining = [...previous.installations];
  const currentRemaining = [...current.installations];
  const previousKeyed = new Map<string, EmulatorInstallationEvidence[]>();
  const currentKeyed = new Map<string, EmulatorInstallationEvidence[]>();

  for (const installation of previousRemaining) {
    const key = installationIdentity(installation);
    if (key !== null) {
      previousKeyed.set(key, [...(previousKeyed.get(key) ?? []), installation]);
    }
  }
  for (const installation of currentRemaining) {
    const key = installationIdentity(installation);
    if (key !== null) {
      currentKeyed.set(key, [...(currentKeyed.get(key) ?? []), installation]);
    }
  }

  let ambiguous = false;
  const sortedKeys = [...new Set([...previousKeyed.keys(), ...currentKeyed.keys()])].sort();
  for (const key of sortedKeys) {
    const previousGroup = previousKeyed.get(key) ?? [];
    const currentGroup = currentKeyed.get(key) ?? [];
    if (previousGroup.length === 0 || currentGroup.length === 0) continue;
    if (previousGroup.length === 1 && currentGroup.length === 1) {
      const previousInstallation = previousGroup[0]!;
      const currentInstallation = currentGroup[0]!;
      pairs.push({
        previous: previousInstallation,
        current: currentInstallation,
        key,
        note: null,
      });
    } else {
      ambiguous = true;
      const firstPrevious = previousGroup[0]!;
      const firstCurrent = currentGroup[0]!;
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "AMBIGUOUS_MATCH",
          domain,
          evidenceKind: "emulator-installation",
          matchStatus: "AMBIGUOUS",
          itemKey: key,
          itemLabel: installationLabel(firstCurrent),
          source: `emulator-discovery/${firstCurrent.family}`,
          previousEvidenceId: firstPrevious.evidenceId,
          currentEvidenceId: firstCurrent.evidenceId,
          previousValue: `${previousGroup.length} installation record${previousGroup.length === 1 ? "" : "s"}`,
          currentValue: `${currentGroup.length} installation record${currentGroup.length === 1 ? "" : "s"}`,
          explanation:
            "Multiple installation records shared the same normalized identity, so they were not paired automatically.",
          alternativeExplanations: [
            "A registry and install-location observation can describe the same installation more than once.",
          ],
          limitations: [
            "Ambiguous identities are preserved instead of guessing which installation changed.",
          ],
          previousObservedAt: firstPrevious.discoveredAt,
          currentObservedAt: firstCurrent.discoveredAt,
        }),
      );
    }
  }

  const matchedPreviousIds = new Set(pairs.map((pair) => pair.previous.evidenceId));
  const matchedCurrentIds = new Set(pairs.map((pair) => pair.current.evidenceId));
  const unmatchedPrevious = previous.installations.filter(
    (installation) => !matchedPreviousIds.has(installation.evidenceId) && installationIdentity(installation) === null,
  );
  const unmatchedCurrent = current.installations.filter(
    (installation) => !matchedCurrentIds.has(installation.evidenceId) && installationIdentity(installation) === null,
  );

  for (const { family } of EMULATOR_TARGETS) {
    const previousFamily = unmatchedPrevious.filter((installation) => installation.family === family);
    const currentFamily = unmatchedCurrent.filter((installation) => installation.family === family);
    if (previousFamily.length === 0 && currentFamily.length === 0) continue;
    if (previousFamily.length === 1 && currentFamily.length === 1) {
      const previousInstallation = previousFamily[0]!;
      const currentInstallation = currentFamily[0]!;
      pairs.push({
        previous: previousInstallation,
        current: currentInstallation,
        key: `family:${family}:unlocated`,
        note:
          "The installation had no stable path or registry identity and was matched by family because it was the only unlocated installation of that family.",
      });
      continue;
    }
    if (previousFamily.length > 0 && currentFamily.length > 0) {
      ambiguous = true;
      const firstPrevious = previousFamily[0]!;
      const firstCurrent = currentFamily[0]!;
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "AMBIGUOUS_MATCH",
          domain,
          evidenceKind: "emulator-installation",
          matchStatus: "AMBIGUOUS",
          itemKey: `family:${family}:unlocated`,
          itemLabel: installationLabel(firstCurrent),
          source: `emulator-discovery/${family}`,
          previousEvidenceId: firstPrevious.evidenceId,
          currentEvidenceId: firstCurrent.evidenceId,
          previousValue: `${previousFamily.length} unlocated record${previousFamily.length === 1 ? "" : "s"}`,
          currentValue: `${currentFamily.length} unlocated record${currentFamily.length === 1 ? "" : "s"}`,
          explanation:
            "Multiple installations without a stable path or registry identity could not be paired reliably.",
          limitations: [
            "No version or file comparison is asserted for ambiguously identified installations.",
          ],
          previousObservedAt: firstPrevious.discoveredAt,
          currentObservedAt: firstCurrent.discoveredAt,
        }),
      );
    }
  }

  for (const pair of pairs) {
    if (pair.note !== null) {
      addLimitation(limitations, pair.note);
    }
    const previousVersion = versionText(pair.previous);
    const currentVersion = versionText(pair.current);
    if (previousVersion !== null && currentVersion !== null && previousVersion !== currentVersion) {
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "EMULATOR_VERSION_CHANGED",
          domain,
          evidenceKind: "emulator-installation",
          itemKey: pair.key,
          itemLabel: installationLabel(pair.current),
          source: `emulator-discovery/${pair.current.family}`,
          previousEvidenceId: pair.previous.evidenceId,
          currentEvidenceId: pair.current.evidenceId,
          previousValue: previousVersion,
          currentValue: currentVersion,
          explanation: "The observed emulator version differs between the two scans.",
          alternativeExplanations: [
            "A legitimate emulator update or reinstall can change the observed version.",
            "Different discovery sources can report version strings at different precision.",
          ],
          limitations: [
            "A version change does not establish when or why the installation changed.",
          ],
          previousObservedAt: pair.previous.discoveredAt,
          currentObservedAt: pair.current.discoveredAt,
        }),
      );
    } else if (previousVersion === null && currentVersion !== null) {
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "OBSERVATION_RECOVERED",
          domain,
          evidenceKind: "emulator-installation",
          itemKey: pair.key,
          itemLabel: installationLabel(pair.current),
          source: `emulator-discovery/${pair.current.family}`,
          previousEvidenceId: pair.previous.evidenceId,
          currentEvidenceId: pair.current.evidenceId,
          previousValue: null,
          currentValue: currentVersion,
          explanation: "A version was observed for this installation after being unresolved in the previous scan.",
          limitations: ["The earlier unresolved value does not mean the version changed at this scan."],
          previousObservedAt: pair.previous.discoveredAt,
          currentObservedAt: pair.current.discoveredAt,
        }),
      );
    } else if (previousVersion !== null && currentVersion === null) {
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "OBSERVATION_UNAVAILABLE",
          domain,
          evidenceKind: "emulator-installation",
          itemKey: pair.key,
          itemLabel: installationLabel(pair.current),
          source: `emulator-discovery/${pair.current.family}`,
          previousEvidenceId: pair.previous.evidenceId,
          currentEvidenceId: pair.current.evidenceId,
          previousValue: previousVersion,
          currentValue: null,
          explanation: "The emulator version could not be resolved in the current scan.",
          limitations: ["An unresolved version is not evidence that the installation was removed or downgraded."],
          previousObservedAt: pair.previous.discoveredAt,
          currentObservedAt: pair.current.discoveredAt,
        }),
      );
    }
  }

  const previousSources = [...previousDiscovery.sourcesChecked].sort().join(",");
  const currentSources = [...currentDiscovery.sourcesChecked].sort().join(",");
  const completeScope =
    previousDiscovery.status === "COMPLETED" &&
    currentDiscovery.status === "COMPLETED" &&
    previousSources === currentSources;
  const scopeComparable = completeScope && !ambiguous;

  if (!scopeComparable) {
    addLimitation(
      limitations,
      ambiguous
        ? "Installation appearance or disappearance was not asserted because at least one installation identity was ambiguous."
        : "Installation appearance or disappearance was not asserted because discovery scope or completeness differed.",
    );
  } else {
    const appeared = current.installations.filter((installation) => !matchedCurrentIds.has(installation.evidenceId));
    const disappeared = previous.installations.filter((installation) => !matchedPreviousIds.has(installation.evidenceId));
    for (const installation of appeared) {
      const key = installationIdentity(installation) ?? `unlocated:${installation.family}:${installation.evidenceId}`;
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "INSTALLATION_APPEARED",
          domain,
          evidenceKind: "emulator-installation",
          matchStatus: "UNMATCHED",
          itemKey: key,
          itemLabel: installationLabel(installation),
          source: `emulator-discovery/${installation.family}`,
          previousEvidenceId: null,
          currentEvidenceId: installation.evidenceId,
          previousValue: null,
          currentValue: versionText(installation),
          explanation:
            "The installation is present in the current scan and no matching installation was observed in the previous completed scan.",
          alternativeExplanations: [
            "A newly installed or reinstalled emulator would appear this way.",
            "A changed installation location can make the same installation appear unmatched.",
          ],
          limitations: [
            "The previous source scope was complete, but installation identity still depends on available path or registry data.",
          ],
          previousObservedAt: previousDiscovery.completedAt,
          currentObservedAt: installation.discoveredAt,
        }),
      );
    }
    for (const installation of disappeared) {
      const key = installationIdentity(installation) ?? `unlocated:${installation.family}:${installation.evidenceId}`;
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "INSTALLATION_DISAPPEARED",
          domain,
          evidenceKind: "emulator-installation",
          matchStatus: "UNMATCHED",
          itemKey: key,
          itemLabel: installationLabel(installation),
          source: `emulator-discovery/${installation.family}`,
          previousEvidenceId: installation.evidenceId,
          currentEvidenceId: null,
          previousValue: versionText(installation),
          currentValue: null,
          explanation:
            "The installation was observed in the previous completed scan and no matching installation was observed in the current completed scan.",
          alternativeExplanations: [
            "The emulator may have been uninstalled, moved, or changed identity.",
          ],
          limitations: [
            "Absence in a completed discovery result is reported as a disappearance, not as proof of uninstallation.",
          ],
          previousObservedAt: installation.discoveredAt,
          currentObservedAt: currentDiscovery.completedAt,
        }),
      );
    }
  }

  let status: HistoryDomainComparison["status"];
  if (ambiguous) {
    status = "PARTIAL";
  } else if (previousDiscovery.status === "COMPLETED" && currentDiscovery.status === "COMPLETED" && scopeComparable) {
    status = "COMPLETE";
  } else {
    status = "PARTIAL";
  }

  const detail =
    pairs.length === 0
      ? "No emulator installation could be matched across both scans."
      : `${pairs.length} installation${pairs.length === 1 ? "" : "s"} matched across both scans.`;

  return {
    domain,
    status,
    comparedItems: pairs.length,
    changes,
    detail,
    limitations,
    pairs,
  };
}

function metadataChanges(previous: EmulatorFileEvidence, current: EmulatorFileEvidence): string[] {
  const fields: string[] = [];
  if (previous.fileSizeBytes !== current.fileSizeBytes) fields.push("size");
  if (previous.versionInfo.fileVersion !== current.versionInfo.fileVersion) fields.push("file version");
  if (previous.versionInfo.productVersion !== current.versionInfo.productVersion) fields.push("product version");
  if (previous.versionInfo.productName !== current.versionInfo.productName) fields.push("product name");
  if (previous.versionInfo.companyName !== current.versionInfo.companyName) fields.push("company");
  if (previous.modifiedAt !== current.modifiedAt) fields.push("modified time");
  return fields;
}

function metadataSummary(previous: EmulatorFileEvidence, current: EmulatorFileEvidence): string {
  const parts: string[] = [];
  if (previous.fileSizeBytes !== current.fileSizeBytes) {
    parts.push(`size=${previous.fileSizeBytes ?? "unknown"} -> ${current.fileSizeBytes ?? "unknown"}`);
  }
  if (previous.versionInfo.fileVersion !== current.versionInfo.fileVersion) {
    parts.push(
      `fileVersion=${previous.versionInfo.fileVersion ?? "unknown"} -> ${current.versionInfo.fileVersion ?? "unknown"}`,
    );
  }
  if (previous.versionInfo.productVersion !== current.versionInfo.productVersion) {
    parts.push(
      `productVersion=${previous.versionInfo.productVersion ?? "unknown"} -> ${current.versionInfo.productVersion ?? "unknown"}`,
    );
  }
  if (previous.modifiedAt !== current.modifiedAt) {
    parts.push(`modified=${previous.modifiedAt ?? "unknown"} -> ${current.modifiedAt ?? "unknown"}`);
  }
  return parts.join("; ");
}

function compareFiles(
  previous: HistorySnapshot,
  current: HistorySnapshot,
  installs: InstallResult,
  now: string,
): DomainResult {
  const domain: HistoryDomainName = "emulator-files";
  const changes: HistoryChange[] = [];
  const limitations: string[] = [];
  if (previous.files.length === 0 && current.files.length === 0) {
    return {
      domain,
      status: "NOT_COLLECTED",
      comparedItems: 0,
      changes,
      detail: "No emulator file evidence was collected by either scan.",
      limitations,
    };
  }
  if (installs.pairs.length === 0) {
    addLimitation(limitations, "No reliably matched emulator installation exists, so files cannot be paired.");
    return {
      domain,
      status: "INCOMPLETE",
      comparedItems: 0,
      changes,
      detail: "No reliably matched emulator installation exists.",
      limitations,
    };
  }

  const previousByInstallation = new Map<string, EmulatorFileEvidence[]>();
  const currentByInstallation = new Map<string, EmulatorFileEvidence[]>();
  for (const file of previous.files) {
    previousByInstallation.set(file.installationEvidenceId, [
      ...(previousByInstallation.get(file.installationEvidenceId) ?? []),
      file,
    ]);
  }
  for (const file of current.files) {
    currentByInstallation.set(file.installationEvidenceId, [
      ...(currentByInstallation.get(file.installationEvidenceId) ?? []),
      file,
    ]);
  }

  let comparedItems = 0;
  let pairsWithEvidence = 0;
  let pairsMissingOneSide = 0;
  let scopeDifferences = 0;

  for (const pair of installs.pairs) {
    const previousFiles = previousByInstallation.get(pair.previous.evidenceId) ?? [];
    const currentFiles = currentByInstallation.get(pair.current.evidenceId) ?? [];
    if (previousFiles.length === 0 && currentFiles.length === 0) continue;
    pairsWithEvidence += 1;
    if (previousFiles.length === 0 || currentFiles.length === 0) {
      pairsMissingOneSide += 1;
      addLimitation(
        limitations,
        `File evidence is missing for ${pair.current.productName} in one scan; file removal is not asserted.`,
      );
      continue;
    }

    const previousPaths = new Map(previousFiles.map((file) => [normalizePath(file.relativePath), file]));
    const currentPaths = new Map(currentFiles.map((file) => [normalizePath(file.relativePath), file]));
    const allPaths = [...new Set([...previousPaths.keys(), ...currentPaths.keys()])].sort();
    const previousOnly = allPaths.filter((path) => !currentPaths.has(path));
    const currentOnly = allPaths.filter((path) => !previousPaths.has(path));
    if (previousOnly.length > 0 || currentOnly.length > 0) {
      scopeDifferences += 1;
      const key = boundedKey([
        "emulator-files",
        "scope",
        pair.current.family,
        pair.current.evidenceId,
      ]);
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "COLLECTION_SCOPE_CHANGED",
          domain,
          evidenceKind: "emulator-file",
          matchStatus: "UNMATCHED",
          itemKey: key,
          itemLabel: `${pair.current.productName} file selection`,
          source: `emulator-files/${pair.current.family}`,
          previousEvidenceId: pair.previous.evidenceId,
          currentEvidenceId: pair.current.evidenceId,
          previousValue: `${previousFiles.length} selected path${previousFiles.length === 1 ? "" : "s"}`,
          currentValue: `${currentFiles.length} selected path${currentFiles.length === 1 ? "" : "s"}`,
          explanation:
            "The set of inspected relative paths differs between the two scans; paths present in only one scan are not reported as added or removed files.",
          limitations: [
            "A file-selection difference is a collection-scope difference, not proof that a file was created or deleted.",
          ],
          previousObservedAt: previousFiles[0]?.collectedAt ?? null,
          currentObservedAt: currentFiles[0]?.collectedAt ?? null,
        }),
      );
    }

    for (const path of allPaths) {
      const previousFile = previousPaths.get(path);
      const currentFile = currentPaths.get(path);
      if (previousFile === undefined || currentFile === undefined) continue;
      comparedItems += 1;
      const key = boundedKey([
        "emulator-file",
        pair.key,
        normalizePath(currentFile.relativePath),
      ]);
      const label = clip(currentFile.relativePath, 300);
      const observedAtPrevious = previousFile.collectedAt;
      const observedAtCurrent = currentFile.collectedAt;
      const previousReadable =
        previousFile.exists === true && previousFile.pathValidation === "WITHIN_ROOT";
      const currentReadable =
        currentFile.exists === true && currentFile.pathValidation === "WITHIN_ROOT";

      if (previousReadable && !currentReadable) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_UNAVAILABLE",
            domain,
            evidenceKind: "emulator-file",
            itemKey: key,
            itemLabel: label,
            source: `emulator-files/${currentFile.family}`,
            previousEvidenceId: previousFile.evidenceId,
            currentEvidenceId: currentFile.evidenceId,
            previousValue: "file was readable",
            currentValue:
              currentFile.exists === false
                ? "file not present"
                : currentFile.exists === null
                  ? "presence unresolved"
                  : `path validation ${currentFile.pathValidation}`,
            explanation:
              "The file was readable in the previous scan but could not be read within the approved installation root in the current scan.",
            alternativeExplanations: [
              "The file may have been removed, moved, locked, or denied by the operating system.",
            ],
            limitations: [
              "An unavailable observation is not reported as a deletion or as an unchanged file.",
            ],
            previousObservedAt: observedAtPrevious,
            currentObservedAt: observedAtCurrent,
          }),
        );
        continue;
      }

      if (!previousReadable && currentReadable) {
        const category: HistoryChangeCategory =
          previousFile.exists === false ? "FIRST_OBSERVATION" : "OBSERVATION_RECOVERED";
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category,
            domain,
            evidenceKind: "emulator-file",
            itemKey: key,
            itemLabel: label,
            source: `emulator-files/${currentFile.family}`,
            previousEvidenceId: previousFile.evidenceId,
            currentEvidenceId: currentFile.evidenceId,
            previousValue:
              previousFile.exists === false
                ? "file not present"
                : previousFile.exists === null
                  ? "presence unresolved"
                  : `path validation ${previousFile.pathValidation}`,
            currentValue: "file readable",
            explanation:
              previousFile.exists === false
                ? "The file is readable now and was recorded as absent in the previous scan. This is a first observation, not proof that it was created between scans."
                : "A previously unavailable file observation is readable in the current scan.",
            alternativeExplanations: [
              "The file may have been installed, restored, or became accessible after the previous scan.",
            ],
            limitations: [
              "The exact time the file appeared or became accessible is not known.",
            ],
            previousObservedAt: observedAtPrevious,
            currentObservedAt: observedAtCurrent,
          }),
        );
        continue;
      }

      if (!previousReadable && !currentReadable) {
        continue;
      }

      const previousHash = previousFile.hash;
      const currentHash = currentFile.hash;
      if (previousHash.state === "COMPUTED" && currentHash.state === "COMPUTED") {
        if (previousHash.value !== currentHash.value) {
          changes.push(
            makeChange(current.job.scanId, previous.job.scanId, now, {
              category: "FILE_HASH_CHANGED",
              domain,
              evidenceKind: "emulator-file",
              itemKey: key,
              itemLabel: label,
              source: `emulator-files/${currentFile.family}`,
              previousEvidenceId: previousFile.evidenceId,
              currentEvidenceId: currentFile.evidenceId,
              previousValue: previousHash.value === null ? null : hashText(previousHash.value),
              currentValue: currentHash.value === null ? null : hashText(currentHash.value),
              explanation:
                "The SHA-256 digest differs between the two scans. Full digests are stored with each file evidence record.",
              alternativeExplanations: [
                "A legitimate emulator update, repair, or reinstall can replace the file.",
                "The emulator or its updater can modify components without malicious intent.",
              ],
              limitations: [
                "A digest difference does not establish when, how, or why the file changed.",
                "A changed file is not by itself evidence of cheating.",
              ],
              previousObservedAt: observedAtPrevious,
              currentObservedAt: observedAtCurrent,
            }),
          );
        }
      } else if (previousHash.state !== "COMPUTED" && currentHash.state === "COMPUTED") {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_RECOVERED",
            domain,
            evidenceKind: "emulator-file",
            itemKey: key,
            itemLabel: label,
            source: `emulator-files/${currentFile.family}`,
            previousEvidenceId: previousFile.evidenceId,
            currentEvidenceId: currentFile.evidenceId,
            previousValue: previousHash.state,
            currentValue: "hash computed",
            explanation: "A SHA-256 digest was computed after the previous scan could not compute one.",
            limitations: ["The earlier unavailable digest cannot be compared with the current digest."],
            previousObservedAt: observedAtPrevious,
            currentObservedAt: observedAtCurrent,
          }),
        );
      } else if (previousHash.state === "COMPUTED" && currentHash.state !== "COMPUTED") {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_UNAVAILABLE",
            domain,
            evidenceKind: "emulator-file",
            itemKey: key,
            itemLabel: label,
            source: `emulator-files/${currentFile.family}`,
            previousEvidenceId: previousFile.evidenceId,
            currentEvidenceId: currentFile.evidenceId,
            previousValue: "hash computed",
            currentValue: currentHash.state,
            explanation: "The current scan could not compute a SHA-256 digest for this file.",
            limitations: ["The file is not reported as changed or unchanged."],
            previousObservedAt: observedAtPrevious,
            currentObservedAt: observedAtCurrent,
          }),
        );
      }

      const previousSignatureVerified = SIGNATURE_RESULT_STATUSES.has(previousFile.signature.status);
      const currentSignatureVerified = SIGNATURE_RESULT_STATUSES.has(currentFile.signature.status);
      if (previousSignatureVerified && currentSignatureVerified) {
        if (previousFile.signature.status !== currentFile.signature.status) {
          changes.push(
            makeChange(current.job.scanId, previous.job.scanId, now, {
              category: "SIGNATURE_STATUS_CHANGED",
              domain,
              evidenceKind: "emulator-file",
              itemKey: key,
              itemLabel: label,
              source: `emulator-files/${currentFile.family}`,
              previousEvidenceId: previousFile.evidenceId,
              currentEvidenceId: currentFile.evidenceId,
              previousValue: previousFile.signature.status,
              currentValue: currentFile.signature.status,
              explanation: "The Windows Authenticode result differs between the two scans.",
              alternativeExplanations: [
                "A file replacement can change the signer or signature state.",
                "Certificate validation can depend on the certificate state at collection time.",
              ],
              limitations: [
                "A valid or invalid signature is not a statement about cheating or file appropriateness.",
              ],
              previousObservedAt: previousFile.signature.checkedAt,
              currentObservedAt: currentFile.signature.checkedAt,
            }),
          );
        }
      } else if (previousSignatureVerified && !currentSignatureVerified) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_UNAVAILABLE",
            domain,
            evidenceKind: "emulator-file",
            itemKey: key,
            itemLabel: label,
            source: `emulator-files/${currentFile.family}`,
            previousEvidenceId: previousFile.evidenceId,
            currentEvidenceId: currentFile.evidenceId,
            previousValue: previousFile.signature.status,
            currentValue: currentFile.signature.status,
            explanation: "A signature result was available previously but not in the current scan.",
            limitations: ["The signature state is not reported as changed."],
            previousObservedAt: previousFile.signature.checkedAt,
            currentObservedAt: currentFile.signature.checkedAt,
          }),
        );
      } else if (!previousSignatureVerified && currentSignatureVerified) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_RECOVERED",
            domain,
            evidenceKind: "emulator-file",
            itemKey: key,
            itemLabel: label,
            source: `emulator-files/${currentFile.family}`,
            previousEvidenceId: previousFile.evidenceId,
            currentEvidenceId: currentFile.evidenceId,
            previousValue: previousFile.signature.status,
            currentValue: currentFile.signature.status,
            explanation: "A Windows Authenticode result is available now after being unavailable previously.",
            limitations: ["The earlier unavailable signature result cannot be compared."],
            previousObservedAt: previousFile.signature.checkedAt,
            currentObservedAt: currentFile.signature.checkedAt,
          }),
        );
      }

      const metadataFields = metadataChanges(previousFile, currentFile);
      const hashChanged =
        previousHash.state === "COMPUTED" &&
        currentHash.state === "COMPUTED" &&
        previousHash.value !== currentHash.value;
      if (metadataFields.length > 0 && !hashChanged) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "FILE_METADATA_CHANGED",
            domain,
            evidenceKind: "emulator-file",
            itemKey: key,
            itemLabel: label,
            source: `emulator-files/${currentFile.family}`,
            previousEvidenceId: previousFile.evidenceId,
            currentEvidenceId: currentFile.evidenceId,
            previousValue: previousFile.fileSizeBytes === null ? null : `${previousFile.fileSizeBytes} bytes`,
            currentValue:
              currentFile.fileSizeBytes === null ? null : `${currentFile.fileSizeBytes} bytes`,
            explanation: `File metadata changed: ${metadataFields.join(", ")}.`,
            alternativeExplanations: [
              "An application update or rebuild can change version metadata without a malicious change.",
            ],
            limitations: [
              "Metadata differences are context and are not treated as evidence of cheating.",
              ...(metadataSummary(previousFile, currentFile).length > 0
                ? [metadataSummary(previousFile, currentFile)]
                : []),
            ],
            previousObservedAt: previousFile.modifiedAt ?? observedAtPrevious,
            currentObservedAt: currentFile.modifiedAt ?? observedAtCurrent,
          }),
        );
      }
    }
  }

  let status: HistoryDomainComparison["status"];
  if (pairsWithEvidence === 0) {
    status = "NOT_COLLECTED";
  } else if (
    installs.status === "COMPLETE" &&
    pairsMissingOneSide === 0 &&
    scopeDifferences === 0
  ) {
    status = "COMPLETE";
  } else if (comparedItems > 0 || pairsMissingOneSide > 0) {
    status = "PARTIAL";
  } else {
    status = "INCOMPLETE";
  }

  return {
    domain,
    status,
    comparedItems,
    changes,
    detail:
      comparedItems === 0
        ? "No common file path was compared across both scans."
        : `${comparedItems} file record${comparedItems === 1 ? "" : "s"} compared across matched installations.`,
    limitations,
  };
}

function startupCapReached(inspection: StartupInspection): boolean {
  return inspection.warnings.some(
    (warning) =>
      warning.code === "STARTUP_ENTRY_LIMIT" || warning.code === "STARTUP_TASK_LIMIT",
  );
}

function startupIdentity(entry: StartupEntry): string {
  return boundedKey([
    "startup",
    entry.source,
    entry.category,
    entry.entryType,
    normalizeToken(entry.name),
    normalizeToken(entry.location),
  ]);
}

function startupReadable(entry: StartupEntry): boolean {
  return entry.collectionStatus === "COLLECTED" || entry.collectionStatus === "PARTIAL";
}

function startupChangedFields(previous: StartupEntry, current: StartupEntry): string[] {
  const fields: string[] = [];
  if (previous.command !== current.command) fields.push("command");
  if (previous.executablePath !== current.executablePath) fields.push("target");
  if (previous.arguments !== current.arguments) fields.push("arguments");
  if (previous.workingDirectory !== current.workingDirectory) fields.push("working directory");
  if (previous.enabled !== current.enabled) fields.push("enabled");
  if (previous.triggerSummary !== current.triggerSummary) fields.push("trigger");
  if (previous.targetScope !== current.targetScope) fields.push("target scope");
  return fields;
}

function startupSummary(entry: StartupEntry): string {
  const command = entry.command ?? entry.executablePath ?? "(no readable command)";
  return clip(`enabled=${boolText(entry.enabled)}; ${command}`, 600);
}

function compareStartup(
  previous: HistorySnapshot,
  current: HistorySnapshot,
  now: string,
): DomainResult {
  const domain: HistoryDomainName = "startup-entries";
  const changes: HistoryChange[] = [];
  const limitations: string[] = [];
  const previousInspection = previous.startupInspection;
  const currentInspection = current.startupInspection;

  if (previousInspection === null && currentInspection === null) {
    return {
      domain,
      status: "NOT_COLLECTED",
      comparedItems: 0,
      changes,
      detail: "Startup evidence was not collected by either scan.",
      limitations,
    };
  }
  if (previousInspection === null || currentInspection === null) {
    addLimitation(limitations, "Startup inspection is missing from one scan; entries cannot be compared.");
    return {
      domain,
      status: "INCOMPLETE",
      comparedItems: 0,
      changes,
      detail: "Startup inspection is missing from one scan.",
      limitations,
    };
  }

  const previousFailed =
    previousInspection.status === "FAILED" ||
    previousInspection.status === "CANCELLED" ||
    previousInspection.status === "UNAVAILABLE";
  const currentFailed =
    currentInspection.status === "FAILED" ||
    currentInspection.status === "CANCELLED" ||
    currentInspection.status === "UNAVAILABLE";
  if (previousFailed || currentFailed) {
    addLimitation(
      limitations,
      "At least one startup inspection was not usable; entries were not treated as added or removed.",
    );
    return {
      domain,
      status: "INCOMPLETE",
      comparedItems: 0,
      changes,
      detail: "At least one startup inspection was not usable.",
      limitations,
    };
  }

  const previousEntriesBySource = new Map<string, StartupEntry[]>();
  const currentEntriesBySource = new Map<string, StartupEntry[]>();
  for (const entry of previous.startupEntries) {
    previousEntriesBySource.set(entry.source, [
      ...(previousEntriesBySource.get(entry.source) ?? []),
      entry,
    ]);
  }
  for (const entry of current.startupEntries) {
    currentEntriesBySource.set(entry.source, [
      ...(currentEntriesBySource.get(entry.source) ?? []),
      entry,
    ]);
  }

  const previousSources = new Map(
    previousInspection.sources.map((source) => [source.source, source.status]),
  );
  const currentSources = new Map(
    currentInspection.sources.map((source) => [source.source, source.status]),
  );
  const sourceNames = [...new Set([...previousSources.keys(), ...currentSources.keys()])].sort();
  const capsReached = startupCapReached(previousInspection) || startupCapReached(currentInspection);
  if (capsReached) {
    addLimitation(
      limitations,
      "A startup entry or task limit was reached; additions and removals are not asserted.",
    );
  }

  let comparedItems = 0;
  let comparableSources = 0;
  let incompleteSources = 0;

  for (const source of sourceNames) {
    const previousStatus = previousSources.get(source);
    const currentStatus = currentSources.get(source);
    if (previousStatus !== "AVAILABLE" || currentStatus !== "AVAILABLE") {
      incompleteSources += 1;
      addLimitation(
        limitations,
        `Startup source ${source} was not available in both scans; its entries were not compared.`,
      );
      continue;
    }
    comparableSources += 1;
    const previousEntries = previousEntriesBySource.get(source) ?? [];
    const currentEntries = currentEntriesBySource.get(source) ?? [];
    const previousByKey = new Map<string, StartupEntry[]>();
    const currentByKey = new Map<string, StartupEntry[]>();
    for (const entry of previousEntries) {
      const key = startupIdentity(entry);
      previousByKey.set(key, [...(previousByKey.get(key) ?? []), entry]);
    }
    for (const entry of currentEntries) {
      const key = startupIdentity(entry);
      currentByKey.set(key, [...(currentByKey.get(key) ?? []), entry]);
    }
    const keys = [...new Set([...previousByKey.keys(), ...currentByKey.keys()])].sort();
    for (const key of keys) {
      const previousGroup = previousByKey.get(key) ?? [];
      const currentGroup = currentByKey.get(key) ?? [];
      if (previousGroup.length > 1 || currentGroup.length > 1) {
        const firstPrevious = previousGroup[0];
        const firstCurrent = currentGroup[0];
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "AMBIGUOUS_MATCH",
            domain,
            evidenceKind: "startup-entry",
            matchStatus: "AMBIGUOUS",
            itemKey: key,
            itemLabel: clip(firstCurrent?.name ?? firstPrevious?.name ?? "startup entry", 300),
            source,
            previousEvidenceId: firstPrevious?.entryId ?? null,
            currentEvidenceId: firstCurrent?.entryId ?? null,
            previousValue: `${previousGroup.length} matching record${previousGroup.length === 1 ? "" : "s"}`,
            currentValue: `${currentGroup.length} matching record${currentGroup.length === 1 ? "" : "s"}`,
            explanation:
              "Multiple startup entries shared the same source, location and name, so their values were not compared automatically.",
            limitations: ["Duplicate identities are preserved as ambiguous."],
            previousObservedAt: firstPrevious?.collectedAt ?? null,
            currentObservedAt: firstCurrent?.collectedAt ?? null,
          }),
        );
        continue;
      }
      const previousEntry = previousGroup[0];
      const currentEntry = currentGroup[0];
      if (previousEntry === undefined && currentEntry === undefined) continue;
      if (previousEntry === undefined && currentEntry !== undefined) {
        comparedItems += 1;
        if (capsReached || !startupReadable(currentEntry)) {
          addLimitation(
            limitations,
            `A new entry in ${source} was not reported as added because the comparison was not complete.`,
          );
          continue;
        }
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "STARTUP_ENTRY_ADDED",
            domain,
            evidenceKind: "startup-entry",
            matchStatus: "UNMATCHED",
            itemKey: key,
            itemLabel: clip(currentEntry.name, 300),
            source,
            previousEvidenceId: null,
            currentEvidenceId: currentEntry.entryId,
            previousValue: null,
            currentValue: startupSummary(currentEntry),
            explanation: "The startup entry is present now and was not observed in the previous completed inspection.",
            alternativeExplanations: [
              "A legitimate application install or update can add a startup entry.",
              "A user or administrator can add a startup entry intentionally.",
            ],
            limitations: [
              "This is configuration evidence; no startup command was executed.",
              "The exact time the entry was added is not known.",
            ],
            previousObservedAt: previousInspection.inspectedAt,
            currentObservedAt: currentEntry.collectedAt,
          }),
        );
        continue;
      }
      if (previousEntry !== undefined && currentEntry === undefined) {
        comparedItems += 1;
        if (capsReached || !startupReadable(previousEntry)) {
          addLimitation(
            limitations,
            `A missing entry in ${source} was not reported as removed because the comparison was not complete.`,
          );
          continue;
        }
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "STARTUP_ENTRY_REMOVED",
            domain,
            evidenceKind: "startup-entry",
            matchStatus: "UNMATCHED",
            itemKey: key,
            itemLabel: clip(previousEntry.name, 300),
            source,
            previousEvidenceId: previousEntry.entryId,
            currentEvidenceId: null,
            previousValue: startupSummary(previousEntry),
            currentValue: null,
            explanation:
              "The startup entry was observed previously and is absent from the current inspection of the same available source.",
            alternativeExplanations: [
              "An application update or uninstall can remove a startup entry.",
              "A user or administrator can remove a startup entry intentionally.",
            ],
            limitations: [
              "Absence from an available source does not establish why the entry is no longer present.",
            ],
            previousObservedAt: previousEntry.collectedAt,
            currentObservedAt: currentInspection.inspectedAt,
          }),
        );
        continue;
      }

      comparedItems += 1;
      if (previousEntry === undefined || currentEntry === undefined) continue;
      if (!startupReadable(previousEntry) && startupReadable(currentEntry)) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_RECOVERED",
            domain,
            evidenceKind: "startup-entry",
            itemKey: key,
            itemLabel: clip(currentEntry.name, 300),
            source,
            previousEvidenceId: previousEntry.entryId,
            currentEvidenceId: currentEntry.entryId,
            previousValue: previousEntry.collectionStatus,
            currentValue: currentEntry.collectionStatus,
            explanation: "A previously unreadable startup entry is readable in the current scan.",
            limitations: ["The earlier unreadable state cannot be compared with the current values."],
            previousObservedAt: previousEntry.collectedAt,
            currentObservedAt: currentEntry.collectedAt,
          }),
        );
        continue;
      }
      if (startupReadable(previousEntry) && !startupReadable(currentEntry)) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_UNAVAILABLE",
            domain,
            evidenceKind: "startup-entry",
            itemKey: key,
            itemLabel: clip(currentEntry.name, 300),
            source,
            previousEvidenceId: previousEntry.entryId,
            currentEvidenceId: currentEntry.entryId,
            previousValue: previousEntry.collectionStatus,
            currentValue: currentEntry.collectionStatus,
            explanation: "A previously readable startup entry is unreadable in the current scan.",
            limitations: ["The entry is not reported as changed or removed."],
            previousObservedAt: previousEntry.collectedAt,
            currentObservedAt: currentEntry.collectedAt,
          }),
        );
        continue;
      }
      if (!startupReadable(previousEntry) || !startupReadable(currentEntry)) {
        continue;
      }
      const changedFields = startupChangedFields(previousEntry, currentEntry);
      if (changedFields.length === 0) continue;
      addLimitation(
        limitations,
        "A changed startup entry is configuration evidence, not a maliciousness verdict.",
      );
      changes.push(
        makeChange(current.job.scanId, previous.job.scanId, now, {
          category: "STARTUP_ENTRY_CHANGED",
          domain,
          evidenceKind: "startup-entry",
          itemKey: key,
          itemLabel: clip(currentEntry.name, 300),
          source,
          previousEvidenceId: previousEntry.entryId,
          currentEvidenceId: currentEntry.entryId,
          previousValue: startupSummary(previousEntry),
          currentValue: startupSummary(currentEntry),
          explanation: `The startup entry changed between scans: ${changedFields.join(", ")}.`,
          alternativeExplanations: [
            "A legitimate application update can rewrite its startup command or enable state.",
            "A user or administrator can edit startup configuration intentionally.",
          ],
          limitations: [
            "A changed command does not establish malicious intent.",
            "No startup command was executed by the scanner.",
          ],
          previousObservedAt: previousEntry.collectedAt,
          currentObservedAt: currentEntry.collectedAt,
        }),
      );
    }
  }

  let status: HistoryDomainComparison["status"];
  if (comparableSources === 0) {
    status = "INCOMPLETE";
  } else if (
    previousInspection.status === "COMPLETED" &&
    currentInspection.status === "COMPLETED" &&
    incompleteSources === 0 &&
    !capsReached
  ) {
    status = "COMPLETE";
  } else {
    status = "PARTIAL";
  }

  return {
    domain,
    status,
    comparedItems,
    changes,
    detail:
      comparableSources === 0
        ? "No startup source was available in both scans."
        : `${comparableSources} startup source${comparableSources === 1 ? "" : "s"} compared; ${comparedItems} entr${comparedItems === 1 ? "y" : "ies"} evaluated.`,
    limitations,
  };
}

function securityIdentity(observation: SecurityObservation): string {
  if (observation.category === "DEFENDER_EXCLUSION") {
    return boundedKey([
      "security",
      observation.source,
      observation.category,
      normalizeToken(observation.value ?? observation.label),
    ]);
  }
  return boundedKey([
    "security",
    observation.source,
    observation.category,
    normalizeToken(observation.label),
  ]);
}

function securityLabel(observation: SecurityObservation): string {
  if (
    observation.category === "DEFENDER_EXCLUSION" &&
    observation.value !== null
  ) {
    return clip(`${observation.label}: ${observation.value}`, 300);
  }
  return clip(observation.label, 300);
}

function confidenceLimitations(observation: SecurityObservation): string[] {
  if (observation.completeness === "COMPLETE") return [];
  return ["The provider reported this observation with partial completeness."];
}

function compareSecurity(
  previous: HistorySnapshot,
  current: HistorySnapshot,
  now: string,
): DomainResult {
  const domain: HistoryDomainName = "security-observations";
  const changes: HistoryChange[] = [];
  const limitations: string[] = [];
  const previousPosture = previous.securityPosture;
  const currentPosture = current.securityPosture;

  if (previousPosture === null && currentPosture === null) {
    return {
      domain,
      status: "NOT_COLLECTED",
      comparedItems: 0,
      changes,
      detail: "Security posture was not collected by either scan.",
      limitations,
    };
  }
  if (previousPosture === null || currentPosture === null) {
    addLimitation(limitations, "Security posture is missing from one scan; observations cannot be compared.");
    return {
      domain,
      status: "INCOMPLETE",
      comparedItems: 0,
      changes,
      detail: "Security posture is missing from one scan.",
      limitations,
    };
  }

  const previousSources = new Map(
    previousPosture.sources.map((source) => [source.source, source.status]),
  );
  const currentSources = new Map(
    currentPosture.sources.map((source) => [source.source, source.status]),
  );
  const sourceNames = [...new Set([...previousSources.keys(), ...currentSources.keys()])].sort();
  const comparableSourceNames = sourceNames.filter(
    (source) =>
      previousSources.get(source) === "AVAILABLE" && currentSources.get(source) === "AVAILABLE",
  );
  if (comparableSourceNames.length === 0) {
    addLimitation(
      limitations,
      "No security source was available in both scans; protection values were not compared.",
    );
    return {
      domain,
      status: "INCOMPLETE",
      comparedItems: 0,
      changes,
      detail: "No security source was available in both scans.",
      limitations,
    };
  }

  const previousBySource = new Map<string, SecurityObservation[]>();
  const currentBySource = new Map<string, SecurityObservation[]>();
  for (const observation of previous.securityObservations) {
    previousBySource.set(observation.source, [
      ...(previousBySource.get(observation.source) ?? []),
      observation,
    ]);
  }
  for (const observation of current.securityObservations) {
    currentBySource.set(observation.source, [
      ...(currentBySource.get(observation.source) ?? []),
      observation,
    ]);
  }

  let comparedItems = 0;
  for (const source of sourceNames) {
    if (!comparableSourceNames.includes(source)) {
      addLimitation(
        limitations,
        `Security source ${source} was not available in both scans; its values were not interpreted.`,
      );
      continue;
    }
    const previousObs = previousBySource.get(source) ?? [];
    const currentObs = currentBySource.get(source) ?? [];
    const previousByKey = new Map<string, SecurityObservation[]>();
    const currentByKey = new Map<string, SecurityObservation[]>();
    for (const observation of previousObs) {
      const key = securityIdentity(observation);
      previousByKey.set(key, [...(previousByKey.get(key) ?? []), observation]);
    }
    for (const observation of currentObs) {
      const key = securityIdentity(observation);
      currentByKey.set(key, [...(currentByKey.get(key) ?? []), observation]);
    }
    const keys = [...new Set([...previousByKey.keys(), ...currentByKey.keys()])].sort();
    for (const key of keys) {
      const previousGroup = previousByKey.get(key) ?? [];
      const currentGroup = currentByKey.get(key) ?? [];
      const previousObservation = previousGroup[0];
      const currentObservation = currentGroup[0];
      if (previousGroup.length > 1 || currentGroup.length > 1) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "AMBIGUOUS_MATCH",
            domain,
            evidenceKind: "security-observation",
            matchStatus: "AMBIGUOUS",
            itemKey: key,
            itemLabel: securityLabel(currentObservation ?? previousObservation!),
            source,
            previousEvidenceId: previousObservation?.observationId ?? null,
            currentEvidenceId: currentObservation?.observationId ?? null,
            previousValue: `${previousGroup.length} matching observation${previousGroup.length === 1 ? "" : "s"}`,
            currentValue: `${currentGroup.length} matching observation${currentGroup.length === 1 ? "" : "s"}`,
            explanation:
              "Multiple security observations shared the same identity, so their values were not compared automatically.",
            limitations: ["Duplicate identities are preserved as ambiguous."],
            previousObservedAt: previousObservation?.collectedAt ?? null,
            currentObservedAt: currentObservation?.collectedAt ?? null,
          }),
        );
        continue;
      }

      if (previousObservation === undefined && currentObservation !== undefined) {
        if (currentObservation.category !== "DEFENDER_EXCLUSION") continue;
        comparedItems += 1;
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "SECURITY_CONFIGURATION_CHANGED",
            domain,
            evidenceKind: "security-observation",
            matchStatus: "UNMATCHED",
            itemKey: key,
            itemLabel: securityLabel(currentObservation),
            source,
            previousEvidenceId: null,
            currentEvidenceId: currentObservation.observationId,
            previousValue: null,
            currentValue: currentObservation.value,
            explanation: "A Defender exclusion is present now and was not observed in the previous scan.",
            alternativeExplanations: [
              "A user, administrator, or security product can add an exclusion intentionally.",
            ],
            limitations: [
              "An exclusion is configuration context and is not by itself evidence of cheating.",
            ],
            previousObservedAt: previousPosture.inspectedAt,
            currentObservedAt: currentObservation.collectedAt,
          }),
        );
        continue;
      }
      if (previousObservation !== undefined && currentObservation === undefined) {
        if (previousObservation.category !== "DEFENDER_EXCLUSION") continue;
        comparedItems += 1;
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "SECURITY_CONFIGURATION_CHANGED",
            domain,
            evidenceKind: "security-observation",
            matchStatus: "UNMATCHED",
            itemKey: key,
            itemLabel: securityLabel(previousObservation),
            source,
            previousEvidenceId: previousObservation.observationId,
            currentEvidenceId: null,
            previousValue: previousObservation.value,
            currentValue: null,
            explanation: "A Defender exclusion was observed previously and is absent now.",
            alternativeExplanations: [
              "A user, administrator, or security product can remove an exclusion intentionally.",
            ],
            limitations: [
              "The absence of an exclusion is not proof that protection was restored or bypassed.",
            ],
            previousObservedAt: previousObservation.collectedAt,
            currentObservedAt: currentPosture.inspectedAt,
          }),
        );
        continue;
      }
      if (previousObservation === undefined || currentObservation === undefined) continue;
      comparedItems += 1;
      const previousHasValue = VALUE_BEARING_STATUSES.has(previousObservation.valueStatus);
      const currentHasValue = VALUE_BEARING_STATUSES.has(currentObservation.valueStatus);
      if (previousHasValue && currentHasValue) {
        if (previousObservation.value === currentObservation.value) continue;
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "SECURITY_CONFIGURATION_CHANGED",
            domain,
            evidenceKind: "security-observation",
            itemKey: key,
            itemLabel: securityLabel(currentObservation),
            source,
            previousEvidenceId: previousObservation.observationId,
            currentEvidenceId: currentObservation.observationId,
            previousValue: previousObservation.value,
            currentValue: currentObservation.value,
            explanation: "The observed security configuration value differs between the two scans.",
            alternativeExplanations: [
              "A user or administrator can change protection settings.",
              "A security product update or policy can change how a setting is reported.",
            ],
            limitations: [
              "A changed or disabled-looking value is not by itself proof of a security bypass.",
              ...confidenceLimitations(currentObservation),
            ],
            previousObservedAt: previousObservation.collectedAt,
            currentObservedAt: currentObservation.collectedAt,
          }),
        );
      } else if (previousHasValue && !currentHasValue) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_UNAVAILABLE",
            domain,
            evidenceKind: "security-observation",
            itemKey: key,
            itemLabel: securityLabel(currentObservation),
            source,
            previousEvidenceId: previousObservation.observationId,
            currentEvidenceId: currentObservation.observationId,
            previousValue: previousObservation.value,
            currentValue: currentObservation.valueStatus,
            explanation: "A security value was available previously but is not available in the current scan.",
            limitations: ["The setting is not reported as changed or disabled."],
            previousObservedAt: previousObservation.collectedAt,
            currentObservedAt: currentObservation.collectedAt,
          }),
        );
      } else if (!previousHasValue && currentHasValue) {
        changes.push(
          makeChange(current.job.scanId, previous.job.scanId, now, {
            category: "OBSERVATION_RECOVERED",
            domain,
            evidenceKind: "security-observation",
            itemKey: key,
            itemLabel: securityLabel(currentObservation),
            source,
            previousEvidenceId: previousObservation.observationId,
            currentEvidenceId: currentObservation.observationId,
            previousValue: previousObservation.valueStatus,
            currentValue: currentObservation.value,
            explanation: "A security value is available now after being unavailable previously.",
            limitations: ["The earlier unavailable value cannot be compared."],
            previousObservedAt: previousObservation.collectedAt,
            currentObservedAt: currentObservation.collectedAt,
          }),
        );
      }
    }
  }

  const bothComplete =
    previousPosture.status === "COMPLETED" && currentPosture.status === "COMPLETED";
  const allSourcesAvailable =
    previousSources.size === currentSources.size &&
    sourceNames.every(
      (source) =>
        previousSources.get(source) === "AVAILABLE" && currentSources.get(source) === "AVAILABLE",
    );
  const status: HistoryDomainComparison["status"] =
    bothComplete && allSourcesAvailable ? "COMPLETE" : "PARTIAL";

  return {
    domain,
    status,
    comparedItems,
    changes,
    detail:
      comparedItems === 0
        ? "No security observation was comparable across both scans."
        : `${comparedItems} security observation${comparedItems === 1 ? "" : "s"} compared across available sources.`,
    limitations,
  };
}

function overallStatus(domains: readonly HistoryDomainComparison[]): HistoryComparisonStatus {
  const relevant = domains.filter((domain) => domain.status !== "NOT_COLLECTED");
  if (relevant.length === 0) return "INCOMPLETE";
  if (relevant.every((domain) => domain.status === "COMPLETE")) return "COMPLETE";
  if (
    relevant.some(
      (domain) =>
        domain.status === "COMPLETE" ||
        domain.status === "PARTIAL" ||
        domain.status === "AMBIGUOUS",
    )
  ) {
    return "PARTIAL";
  }
  return "INCOMPLETE";
}

function sortChanges(changes: readonly HistoryChange[]): HistoryChange[] {
  return [...changes].sort((left, right) => {
    const domainDelta =
      DOMAIN_ORDER.indexOf(left.domain) - DOMAIN_ORDER.indexOf(right.domain);
    if (domainDelta !== 0) return domainDelta;
    const categoryDelta =
      CATEGORY_ORDER.indexOf(left.category) - CATEGORY_ORDER.indexOf(right.category);
    if (categoryDelta !== 0) return categoryDelta;
    const labelDelta = left.itemLabel.localeCompare(right.itemLabel);
    if (labelDelta !== 0) return labelDelta;
    return left.changeId.localeCompare(right.changeId);
  });
}

function finalizeComparison(
  current: HistorySnapshot,
  previous: HistorySnapshot | null,
  now: string,
  status: HistoryComparisonStatus,
  domains: DomainResult[],
  changes: HistoryChange[],
  limitations: string[],
): HistoryComparisonResult {
  const deduped = new Map<string, HistoryChange>();
  for (const change of changes) {
    if (!deduped.has(change.changeId)) deduped.set(change.changeId, change);
  }
  const sorted = sortChanges([...deduped.values()]);
  const capped = sorted.slice(0, MAX_HISTORY_CHANGES);
  const truncated = sorted.length > capped.length;
  const countsByDomain = new Map<HistoryDomainName, number>();
  for (const change of capped) {
    countsByDomain.set(change.domain, (countsByDomain.get(change.domain) ?? 0) + 1);
  }
  const domainsWithCounts: HistoryDomainComparison[] = domains.map((domain) => ({
    domain: domain.domain,
    status: domain.status,
    comparedItems: domain.comparedItems,
    changeCount: countsByDomain.get(domain.domain) ?? 0,
    detail: domain.detail === null ? null : clip(domain.detail, 300),
    limitations: domain.limitations.slice(0, 8).map((value) => clip(value, 300)),
  }));
  const comparisonLimitations = [
    ...new Set([
      ...standardLimitations(),
      ...limitations,
      ...domains.flatMap((domain) => domain.limitations),
    ]),
  ];
  if (truncated) {
    comparisonLimitations.push(
      `Only the first ${MAX_HISTORY_CHANGES} changes are stored; additional changes were truncated.`,
    );
  }
  return {
    comparison: {
      comparisonId: `${current.job.scanId}:history`,
      scanId: current.job.scanId,
      previousScanId: previous?.job.scanId ?? null,
      status: truncated ? (status === "COMPLETE" ? "PARTIAL" : status) : status,
      previousPlatform: previous?.job.platform ?? null,
      previousScannerVersion: previous?.job.scannerVersion ?? null,
      previousCollectorProvenance: previous?.job.collectorProvenance ?? null,
      previousCompletedAt: previous?.job.completedAt ?? null,
      domains: domainsWithCounts,
      changeCount: capped.length,
      changesTruncated: truncated,
      limitations: comparisonLimitations.slice(0, 20).map((value) => clip(value, 300)),
      comparedAt: now,
      createdAt: now,
    },
    changes: capped,
  };
}

export function compareHistoricalEvidence(input: HistoryComparisonInput): HistoryComparisonResult {
  const { current, previous, now } = input;
  if (previous === null) {
    return finalizeComparison(current, null, now, "NO_HISTORY", [], [], [
      "No previous completed scan exists in this local database. A historical comparison becomes available after a second compatible scan completes.",
    ]);
  }

  const compatibilityReasons: string[] = [];
  if (previous.job.platform !== current.job.platform) {
    compatibilityReasons.push("The scans were collected on different platforms.");
  }
  if (previous.job.collectorProvenance !== current.job.collectorProvenance) {
    compatibilityReasons.push("The scans used different collector provenance (native versus mocked).");
  }
  if (!isVersionCompatible(previous.job.scannerVersion, current.job.scannerVersion)) {
    compatibilityReasons.push("The scans used incompatible scanner versions.");
  }
  if (!COMPLETED_SCAN_STATUSES.has(previous.job.status)) {
    compatibilityReasons.push("The previous scan did not complete successfully.");
  }

  if (compatibilityReasons.length > 0) {
    const detail = compatibilityReasons.join(" ");
    const domains: DomainResult[] = DOMAIN_ORDER.map((domain) => ({
      domain,
      status: "INCOMPATIBLE",
      comparedItems: 0,
      changes: [],
      detail,
      limitations: [],
    }));
    const result = finalizeComparison(
      current,
      previous,
      now,
      "INCOMPATIBLE",
      domains,
      [],
      compatibilityReasons,
    );
    result.comparison.domains = baseDomains("INCOMPATIBLE", detail);
    return result;
  }

  const installations = compareInstallations(previous, current, now);
  const files = compareFiles(previous, current, installations, now);
  const startup = compareStartup(previous, current, now);
  const security = compareSecurity(previous, current, now);
  const domains: DomainResult[] = [installations, files, startup, security];
  const changes = domains.flatMap((domain) => domain.changes);
  const status = overallStatus(
    domains.map((domain) => ({
      domain: domain.domain,
      status: domain.status,
      comparedItems: domain.comparedItems,
      changeCount: 0,
      detail: domain.detail,
      limitations: domain.limitations,
    })),
  );
  const limitations: string[] = [];
  if (status === "INCOMPLETE") {
    limitations.push(
      "No domain had enough comparable evidence for a complete historical comparison.",
    );
  }
  return finalizeComparison(current, previous, now, status, domains, changes, limitations);
}
