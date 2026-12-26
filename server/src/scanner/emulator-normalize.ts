import {
  EMULATOR_REGISTRY_SOURCES,
  EMULATOR_TARGETS,
  emulatorInstallationEvidenceSchema,
  type CollectorProvenance,
  type EmulatorDiscoveryConflict,
  type EmulatorDiscoveryResult,
  type EmulatorDiscoverySource,
  type EmulatorFamily,
  type EmulatorInstallationEvidence,
  type EmulatorNormalizedVersion,
  type EmulatorObservation,
  type EmulatorTargetOutcome,
  type EmulatorTargetOutcomeEntry,
  type EmulatorVersionConflict,
  type EmulatorVersionMatch,
  type ScanWarning,
} from "./contracts.ts";
import type { RawEmulatorDiscovery, RawEmulatorObservation } from "./ports.ts";

export type EmulatorNormalizeContext = {
  scanId: string;
  discoveryTimestamp: string;
  source: CollectorProvenance;
};

export function emulatorDiscoveryId(scanId: string): string {
  return `${scanId}:emulator-discovery`;
}

function warning(code: ScanWarning["code"], message: string): ScanWarning {
  return { code, message, occurrences: 1 };
}

const VERSION_PATTERN = /^v?(\d{1,5})\.(\d{1,5})(?:\.(\d{1,5}))?(?:\.(\d{1,5}))?$/;

/**
 * Parses a version only when the whole observed string is a plain dotted
 * numeric version (optionally v-prefixed). Anything else — including
 * partial, suffixed or differently formatted version strings — is left
 * unparsed so it is preserved and reported as unresolved, never guessed.
 */
export function parseEmulatorVersion(
  raw: string | null | undefined,
): EmulatorNormalizedVersion | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 60) {
    return null;
  }
  const match = VERSION_PATTERN.exec(trimmed);
  if (match === null) {
    return null;
  }
  const build = match[3] === undefined ? null : Number(match[3]);
  const revision = match[4] === undefined ? null : Number(match[4]);
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    build,
    revision,
  };
}

const PATH_FORBIDDEN_PATTERN = /["'`;|&<>\u0000-\u001f\u007f]/;

export function normalizeInstallPath(
  raw: string | null | undefined,
): { path: string | null; invalid: boolean } {
  if (typeof raw !== "string") {
    return { path: null, invalid: false };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { path: null, invalid: false };
  }
  if (
    trimmed.length > 600 ||
    PATH_FORBIDDEN_PATTERN.test(trimmed) ||
    (!/^[A-Za-z]:\\/.test(trimmed) && !/^\\\\[^\\]/.test(trimmed))
  ) {
    return { path: null, invalid: true };
  }
  const withoutTrailing = trimmed.replace(/[\\/]+$/, "");
  if (withoutTrailing.length < 3) {
    return { path: null, invalid: true };
  }
  return { path: withoutTrailing, invalid: false };
}

function asNonEmptyString(value: string | null | undefined, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

const SOURCE_PRECEDENCE: readonly EmulatorDiscoverySource[] = [
  ...EMULATOR_REGISTRY_SOURCES,
  "known-install-location",
  "mocked",
];

function sourceRank(source: EmulatorDiscoverySource): number {
  const rank = SOURCE_PRECEDENCE.indexOf(source);
  return rank === -1 ? SOURCE_PRECEDENCE.length : rank;
}

function targetConfigOf(family: EmulatorFamily): (typeof EMULATOR_TARGETS)[number] {
  const config = EMULATOR_TARGETS.find((target) => target.family === family);
  if (config === undefined) {
    throw new Error(`No emulator target configuration exists for family "${family}".`);
  }
  return config;
}

function versionMatchFor(
  normalized: EmulatorNormalizedVersion | null,
  targetVersion: string,
): EmulatorVersionMatch {
  if (targetVersion === "any") {
    return normalized === null ? "UNRESOLVED" : "MATCH";
  }
  if (normalized === null) {
    return "UNRESOLVED";
  }
  const targetParts = targetVersion.split(".");
  const targetMajor = Number(targetParts[0]);
  if (!Number.isInteger(targetMajor)) {
    return "UNRESOLVED";
  }
  if (normalized.major !== targetMajor) {
    return "MISMATCH";
  }
  if (targetParts.length === 1) {
    return "MATCH";
  }
  const targetMinor = Number(targetParts[1]);
  return Number.isInteger(targetMinor) && normalized.minor === targetMinor
    ? "MATCH"
    : "MISMATCH";
}

type PendingGroup = {
  family: EmulatorFamily;
  path: string | null;
  observations: EmulatorObservation[];
  pathInvalid: boolean;
  pathInferred: boolean;
};

function normalizeObservation(
  raw: RawEmulatorObservation,
  context: EmulatorNormalizeContext,
): { observation: EmulatorObservation | null; pathInvalid: boolean; warning: ScanWarning | null } {
  const displayName = asNonEmptyString(raw.displayName ?? null, 200);
  const observedVersion = asNonEmptyString(raw.observedVersion ?? null, 120);
  const registryKey = asNonEmptyString(raw.registryKey ?? null, 200);
  const pathResult = normalizeInstallPath(raw.installPath ?? null);

  const candidate: EmulatorObservation = {
    source: raw.source,
    displayName,
    observedVersion,
    installPath: pathResult.path,
    registryKey,
    observedAt: context.discoveryTimestamp,
  };

  return {
    observation: candidate,
    pathInvalid: pathResult.invalid,
    warning: pathResult.invalid
      ? warning(
          "EMULATOR_PATH_INVALID",
          "An installation path value did not look like a plain local path and was not stored.",
        )
      : null,
  };
}

function groupKeyOf(family: EmulatorFamily, path: string | null): string {
  return `${family}::${path === null ? "" : path.toLowerCase()}`;
}

function buildGroups(
  raw: RawEmulatorDiscovery,
  context: EmulatorNormalizeContext,
): { groups: PendingGroup[]; warnings: ScanWarning[] } {
  const groups = new Map<string, PendingGroup>();
  const warnings: ScanWarning[] = [];

  for (const rawObservation of raw.observations) {
    const normalized = normalizeObservation(rawObservation, context);
    if (normalized.warning !== null) {
      warnings.push(normalized.warning);
    }
    const observation = normalized.observation;
    if (observation === null) {
      continue;
    }
    const key = groupKeyOf(rawObservation.family, observation.installPath);
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, {
        family: rawObservation.family,
        path: observation.installPath,
        observations: [observation],
        pathInvalid: normalized.pathInvalid,
        pathInferred: rawObservation.installPathInferred === true,
      });
      continue;
    }
    existing.pathInvalid = existing.pathInvalid || normalized.pathInvalid;
    existing.pathInferred = existing.pathInferred || rawObservation.installPathInferred === true;
    const duplicate = existing.observations.some(
      (candidate) =>
        candidate.source === observation.source &&
        candidate.displayName === observation.displayName &&
        candidate.observedVersion === observation.observedVersion &&
        candidate.registryKey === observation.registryKey,
    );
    if (!duplicate) {
      existing.observations.push(observation);
    }
  }

  for (const group of groups.values()) {
    group.observations.sort((a, b) => {
      const rankDiff = sourceRank(a.source) - sourceRank(b.source);
      if (rankDiff !== 0) {
        return rankDiff;
      }
      return (a.registryKey ?? "").localeCompare(b.registryKey ?? "");
    });
  }

  return { groups: [...groups.values()], warnings };
}

function normalizeGroup(
  group: PendingGroup,
  context: EmulatorNormalizeContext,
  evidenceIndex: number,
): {
  installation: EmulatorInstallationEvidence | null;
  conflicts: EmulatorDiscoveryConflict[];
  warnings: ScanWarning[];
} {
  const warnings: ScanWarning[] = [];
  const target = targetConfigOf(group.family);

  // Canonical product name: raw display names are frequently generic or
  // tampered with ("BlueStacks", "ΞVΞ Stacks"), so the UI gets the configured
  // target name while every raw observation keeps its original displayName.
  const productName = target.displayName;

  const versionStrings: string[] = [];
  for (const observation of group.observations) {
    if (
      observation.observedVersion !== null &&
      !versionStrings.includes(observation.observedVersion)
    ) {
      versionStrings.push(observation.observedVersion);
    }
  }
  const observedVersion = versionStrings[0] ?? null;
  const normalizedVersion = parseEmulatorVersion(observedVersion);
  const versionMatch = versionMatchFor(normalizedVersion, target.targetVersion);
  const category =
    versionMatch === "MATCH"
      ? "CONFIRMED"
      : versionMatch === "MISMATCH"
        ? "VERSION_MISMATCH"
        : "VERSION_UNRESOLVED";

  const conflicts: EmulatorVersionConflict[] = [];
  if (versionStrings.length > 1) {
    for (const version of versionStrings.slice(0, 20)) {
      const source =
        group.observations.find((observation) => observation.observedVersion === version)?.source ??
        "mocked";
      conflicts.push({ source, observedVersion: version });
    }
    warnings.push(
      warning(
        "EMULATOR_VERSION_CONFLICT",
        `Multiple discovery sources reported different versions for the same ${target.displayName} installation; all observations were preserved.`,
      ),
    );
  }

  if (observedVersion !== null && normalizedVersion === null) {
    warnings.push(
      warning(
        "EMULATOR_VERSION_UNRESOLVED",
        `An observed ${target.displayName} version did not look like a plain dotted version and was preserved without normalization.`,
      ),
    );
  }

  const fromRegistry = group.observations.some((observation) =>
    (EMULATOR_REGISTRY_SOURCES as readonly string[]).includes(observation.source),
  );
  const registryKey =
    group.observations.find((observation) => observation.registryKey !== null)?.registryKey ?? null;

  const limitations: string[] = [];
  if (!fromRegistry) {
    limitations.push(
      "Detected from a known installation directory only; this is a discovery hint, not proof of a functioning installation.",
    );
  }
  if (target.targetVersion === "any") {
    limitations.push(
      "MSI App Player is identified at product level; no BlueStacks major-version target is assumed, and the installed version is reported as observed.",
    );
  }
  if (group.path === null) {
    limitations.push(
      "No installation path was confirmed, so emulator file integrity checks cannot run for this installation.",
    );
  }
  if (group.pathInferred && group.path !== null) {
    limitations.push(
      "The uninstall registry did not state an installation path; it was inferred from the vendor default directory " +
        "and confirmed by the product marker file, so the file checks cover that directory only.",
    );
  }
  const displayNames = group.observations
    .map((observation) => observation.displayName)
    .filter((displayName): displayName is string => displayName !== null);
  const identifiesProduct =
    group.family === "msi-app-player"
      ? (displayName: string) => /msi\s+app\s+player/i.test(displayName)
      : (displayName: string) => /bluestacks/i.test(displayName);
  if (displayNames.length > 0 && !displayNames.some(identifiesProduct)) {
    limitations.push(
      "The registry display name did not identify this product; classification relied on the uninstall key and should be reviewed.",
    );
  }

  const evidenceId = `${context.scanId}:emulator:${group.family}:${evidenceIndex}`;
  const candidate: EmulatorInstallationEvidence = {
    evidenceId,
    scanId: context.scanId,
    family: group.family,
    productName,
    observedVersion,
    normalizedVersion,
    versionMatch,
    targetVersion: target.targetVersion,
    installPath: group.path,
    category,
    confidence: fromRegistry ? "OBSERVED" : "INFERRED",
    observations: group.observations,
    conflicts,
    registryKey,
    discoveredAt: context.discoveryTimestamp,
    source: context.source,
    limitations,
  };

  const parsed = emulatorInstallationEvidenceSchema.safeParse(candidate);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      installation: null,
      conflicts: [],
      warnings: [
        ...warnings,
        warning(
          "RAW_RECORD_INVALID",
          `An emulator observation failed contract validation (${firstIssue?.path.join(".") ?? "unknown field"}) and was excluded from the evidence set.`,
        ),
      ],
    };
  }
  return {
    installation: parsed.data,
    conflicts: conflicts.map((conflict) => ({
      family: group.family,
      evidenceId,
      source: conflict.source,
      observedVersion: conflict.observedVersion,
    })),
    warnings,
  };
}

function aggregateWarnings(warnings: ScanWarning[]): ScanWarning[] {
  const byCode = new Map<string, ScanWarning>();
  for (const item of warnings) {
    const existing = byCode.get(item.code);
    if (existing) {
      existing.occurrences += item.occurrences;
    } else {
      byCode.set(item.code, { ...item });
    }
  }
  return [...byCode.values()];
}

function deriveTargetOutcome(
  family: EmulatorFamily,
  installations: readonly EmulatorInstallationEvidence[],
  allSourcesAvailable: boolean,
): EmulatorTargetOutcomeEntry {
  const target = targetConfigOf(family);
  const familyInstallations = installations.filter((installation) => installation.family === family);
  let outcome: EmulatorTargetOutcome;
  if (familyInstallations.some((installation) => installation.category === "CONFIRMED")) {
    outcome = "CONFIRMED";
  } else if (familyInstallations.some((installation) => installation.category === "VERSION_MISMATCH")) {
    outcome = "VERSION_MISMATCH";
  } else if (familyInstallations.length > 0) {
    outcome = "VERSION_UNRESOLVED";
  } else {
    outcome = allSourcesAvailable ? "NOT_DETECTED" : "UNKNOWN";
  }
  return {
    family,
    displayName: target.displayName,
    targetVersion: target.targetVersion,
    outcome,
    installationCount: familyInstallations.length,
  };
}

/**
 * Merges raw observations into per-installation evidence and one aggregate
 * discovery result. Pure: no OS access, no clock. Duplicate observations of
 * the same installation (same family and install path) from multiple
 * sources become one evidence record whose observations list preserves
 * every source; disagreeing version strings are preserved as conflicts.
 */
export function normalizeEmulatorDiscovery(
  raw: RawEmulatorDiscovery,
  context: EmulatorNormalizeContext,
): {
  discovery: EmulatorDiscoveryResult;
  installations: EmulatorInstallationEvidence[];
  warnings: ScanWarning[];
  limitations: string[];
} {
  const warnings: ScanWarning[] = [...raw.warnings];
  const limitations: string[] = [];

  const { groups, warnings: groupWarnings } = buildGroups(raw, context);
  warnings.push(...groupWarnings);

  const sourcesChecked = raw.sourceStatuses.map((status) => status.source);
  const sourcesUnavailable = raw.sourceStatuses
    .filter((status) => !status.available)
    .map((status) => ({
      source: status.source,
      reason: asNonEmptyString(status.detail ?? null, 300) ?? "The source could not be read.",
    }));
  for (const unavailable of sourcesUnavailable) {
    warnings.push(
      warning(
        "EMULATOR_SOURCE_UNAVAILABLE",
        `Emulator discovery source "${unavailable.source}" was unavailable: ${unavailable.reason}`,
      ),
    );
  }
  if (sourcesUnavailable.length > 0 && sourcesChecked.length > 0) {
    warnings.push(
      warning(
        "EMULATOR_DISCOVERY_PARTIAL",
        "Some emulator discovery sources were unavailable; detection results may be incomplete.",
      ),
    );
    limitations.push(
      "Emulator discovery was partial: some sources were unavailable, so a missing installation cannot be ruled out.",
    );
  }

  const installations: EmulatorInstallationEvidence[] = [];
  const conflicts: EmulatorDiscoveryConflict[] = [];
  const byFamilyIndex = new Map<EmulatorFamily, number>();
  const orderedFamilies = EMULATOR_TARGETS.map((target) => target.family);

  const orderedGroups = [...groups].sort((a, b) => {
    const familyDiff = orderedFamilies.indexOf(a.family) - orderedFamilies.indexOf(b.family);
    if (familyDiff !== 0) {
      return familyDiff;
    }
    return (a.path ?? "").localeCompare(b.path ?? "");
  });

  for (const group of orderedGroups) {
    const index = byFamilyIndex.get(group.family) ?? 0;
    byFamilyIndex.set(group.family, index + 1);
    const normalized = normalizeGroup(group, context, index);
    warnings.push(...normalized.warnings);
    if (normalized.installation !== null) {
      installations.push(normalized.installation);
      conflicts.push(...normalized.conflicts);
    }
  }

  const allSourcesAvailable = sourcesUnavailable.length === 0;
  const status =
    sourcesChecked.length === 0 || sourcesUnavailable.length === sourcesChecked.length
      ? ("FAILED" as const)
      : allSourcesAvailable
        ? ("COMPLETED" as const)
        : ("PARTIAL" as const);

  // A registry entry without an install path and a default-directory hint for
  // the same family may describe the same installation; say so instead of
  // implying a second, separate installation exists.
  for (const target of EMULATOR_TARGETS) {
    const hasUnlocatedRegistryEntry = installations.some(
      (installation) =>
        installation.family === target.family &&
        installation.installPath === null &&
        installation.confidence === "OBSERVED",
    );
    const hasLocatedHint = installations.some(
      (installation) =>
        installation.family === target.family &&
        installation.installPath !== null &&
        installation.confidence === "INFERRED",
    );
    if (hasUnlocatedRegistryEntry && hasLocatedHint) {
      limitations.push(
        `A ${target.displayName} registry entry without an install path and a default-directory hint may describe the same installation.`,
      );
    }
  }

  const targets: EmulatorTargetOutcomeEntry[] = orderedFamilies.map((family) =>
    deriveTargetOutcome(
      family,
      installations,
      allSourcesAvailable && sourcesChecked.length > 0,
    ),
  );

  if (context.source === "mocked") {
    limitations.push(
      "Mocked collector: emulator discovery results are simulated test data and do not describe the real system.",
    );
  }

  const discovery: EmulatorDiscoveryResult = {
    discoveryId: emulatorDiscoveryId(context.scanId),
    scanId: context.scanId,
    status,
    targets,
    installationsFound: installations.length,
    unresolvedVersionCount: installations.filter(
      (installation) => installation.category === "VERSION_UNRESOLVED",
    ).length,
    conflictingObservations: conflicts.slice(0, 50),
    sourcesChecked,
    sourcesUnavailable,
    warnings: aggregateWarnings(warnings).slice(0, 50),
    provenance: context.source,
    startedAt: context.discoveryTimestamp,
    completedAt: context.discoveryTimestamp,
  };

  return {
    discovery,
    installations,
    warnings: aggregateWarnings(warnings).slice(0, 50),
    limitations: [...new Set(limitations)].slice(0, 20),
  };
}

/**
 * The honest representation of a discovery step that could not run at all.
 * Used when the discovery collector fails unexpectedly: the rest of the
 * scan continues, and the failure is recorded instead of a fake negative.
 */
export function createFailedEmulatorDiscovery(
  context: EmulatorNormalizeContext,
  reason: string,
): EmulatorDiscoveryResult {
  return {
    discoveryId: emulatorDiscoveryId(context.scanId),
    scanId: context.scanId,
    status: "FAILED",
    targets: EMULATOR_TARGETS.map((target) => ({
      family: target.family,
      displayName: target.displayName,
      targetVersion: target.targetVersion,
      outcome: "UNKNOWN" as EmulatorTargetOutcome,
      installationCount: 0,
    })),
    installationsFound: 0,
    unresolvedVersionCount: 0,
    conflictingObservations: [],
    sourcesChecked: [],
    sourcesUnavailable: [],
    warnings: [
      warning(
        "EMULATOR_DISCOVERY_FAILED",
        `Emulator discovery did not complete: ${asNonEmptyString(reason, 200) ?? "unknown reason"}.`,
      ),
    ],
    provenance: context.source,
    startedAt: context.discoveryTimestamp,
    completedAt: context.discoveryTimestamp,
  };
}
