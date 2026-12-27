import {
  EMULATOR_TARGETS,
  type EmulatorFamily,
  type EmulatorInstallationEvidence,
  type EmulatorVersionMatch,
} from "./contracts.ts";
import { parseEmulatorVersion } from "./emulator-normalize.ts";

/**
 * Read-time compatibility for emulator payloads written before the four-family
 * major-line model. Historical rows are never rewritten in SQLite: the row
 * parsers pass stored JSON through these helpers before contract validation so
 * an existing database stays readable and reports major-line semantics.
 *
 * Evidence IDs and change IDs are kept as historical identifiers so
 * cross-table references (baselines, reports, AI analyses, history) continue to
 * resolve. Display/family fields are normalized to the current model.
 */

const LEGACY_MSI_FAMILY = "msi-app-player";

export const LEGACY_TARGET_ENVIRONMENT_PHRASE =
  "MSI App Player 5.4 and BlueStacks 5.4 are the supported emulator targets";
export const LEGACY_THREE_TARGET_ENVIRONMENT_PHRASE =
  "BlueStacks 5, BlueStacks 4 and MSI App Player are the supported emulator targets";
export const CURRENT_TARGET_ENVIRONMENT_PHRASE =
  "BlueStacks 5, BlueStacks 4, MSI App Player 5 and MSI App Player 4 are the supported emulator targets";
export const CURRENT_EMULATOR_ENVIRONMENT = `Android emulator game. ${CURRENT_TARGET_ENVIRONMENT_PHRASE}; the actual installed version is discovered at runtime and matched to its major-line target.`;

function normalizeLegacyEnvironmentText(value: string): string {
  if (
    value.includes(LEGACY_TARGET_ENVIRONMENT_PHRASE) ||
    value.includes(LEGACY_THREE_TARGET_ENVIRONMENT_PHRASE)
  ) {
    return CURRENT_EMULATOR_ENVIRONMENT;
  }
  return value.replaceAll(
    "matched to the configured target",
    "matched to its major-line target",
  );
}

const LEGACY_MSI_PRODUCT_LIMITATION_MARKER =
  "identified at product level; no BlueStacks major-version target is assumed";

export type LegacyMsiEvidence = {
  registryKey?: unknown;
  displayNames?: readonly unknown[];
  observedVersion?: unknown;
  targetVersion?: unknown;
  productName?: unknown;
  text?: unknown;
  normalizedMajor?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmulatorFamily(value: unknown): value is EmulatorFamily {
  return (
    typeof value === "string" &&
    EMULATOR_TARGETS.some((target) => target.family === value)
  );
}

export function targetConfigForFamily(family: EmulatorFamily): (typeof EMULATOR_TARGETS)[number] {
  const config = EMULATOR_TARGETS.find((target) => target.family === family);
  if (config === undefined) {
    throw new Error(`No emulator target configuration exists for family "${family}".`);
  }
  return config;
}

function majorFromText(value: unknown): 4 | 5 | null {
  if (typeof value !== "string") {
    return null;
  }
  const match = /msi[\s_-]*(?:app[\s_-]*(?:player[\s_-]*)?)?([45])(?:\D|$)/i.exec(value);
  if (match === null) {
    return null;
  }
  const major = Number(match[1]);
  return major === 4 || major === 5 ? major : null;
}

function majorFromTargetVersion(value: unknown): 4 | 5 | null {
  if (typeof value !== "string") {
    return null;
  }
  const match = /^v?(\d{1,5})(?:\.|$)/i.exec(value.trim());
  if (match === null) {
    return null;
  }
  const major = Number(match[1]);
  return major === 4 || major === 5 ? major : null;
}

function majorFromObservedVersion(value: unknown): 4 | 5 | null {
  if (typeof value !== "string") {
    return null;
  }
  const parsed = parseEmulatorVersion(value);
  if (parsed === null) {
    return null;
  }
  return parsed.major === 4 || parsed.major === 5 ? parsed.major : null;
}

function legacyMsiMajor(evidence: LegacyMsiEvidence): 4 | 5 {
  const keyMajor = majorFromText(evidence.registryKey);
  if (keyMajor !== null) {
    return keyMajor;
  }
  for (const displayName of evidence.displayNames ?? []) {
    const nameMajor = majorFromText(displayName);
    if (nameMajor !== null) {
      return nameMajor;
    }
  }
  const explicitTextMajor = majorFromText(evidence.text);
  if (explicitTextMajor !== null) {
    return explicitTextMajor;
  }
  const targetMajor = majorFromTargetVersion(evidence.targetVersion);
  if (targetMajor !== null) {
    return targetMajor;
  }
  const observedMajor = majorFromObservedVersion(evidence.observedVersion);
  if (observedMajor !== null) {
    return observedMajor;
  }
  if (
    typeof evidence.normalizedMajor === "number" &&
    (evidence.normalizedMajor === 4 || evidence.normalizedMajor === 5)
  ) {
    return evidence.normalizedMajor;
  }
  return 5;
}

export function resolveLegacyEmulatorFamily(
  rawFamily: unknown,
  evidence: LegacyMsiEvidence = {},
): EmulatorFamily | null {
  if (isEmulatorFamily(rawFamily)) {
    return rawFamily;
  }
  if (rawFamily === LEGACY_MSI_FAMILY) {
    return legacyMsiMajor(evidence) === 5 ? "msi-5" : "msi-4";
  }
  return null;
}

function versionMatchForMajor(
  normalizedMajor: number | null,
  targetMajor: string,
): EmulatorVersionMatch {
  if (normalizedMajor === null) {
    return "UNRESOLVED";
  }
  const target = Number(targetMajor);
  if (!Number.isInteger(target)) {
    return "UNRESOLVED";
  }
  return normalizedMajor === target ? "MATCH" : "MISMATCH";
}

function categoryForVersionMatch(
  match: EmulatorVersionMatch,
): "CONFIRMED" | "VERSION_MISMATCH" | "VERSION_UNRESOLVED" {
  if (match === "MATCH") return "CONFIRMED";
  if (match === "MISMATCH") return "VERSION_MISMATCH";
  return "VERSION_UNRESOLVED";
}

function removeLegacyLimitations(value: unknown): unknown {
  if (!Array.isArray(value)) {
    return value;
  }
  return value.filter(
    (item) =>
      typeof item !== "string" || !item.includes(LEGACY_MSI_PRODUCT_LIMITATION_MARKER),
  );
}

/**
 * Normalizes a stored EmulatorInstallationEvidence payload. Legacy major-line
 * target strings ("5.4") collapse to the configured major target ("5"/"4"),
 * product-level MSI rows resolve to msi-5/msi-4, and the match/category are
 * recomputed with major-line semantics.
 */
export function normalizeStoredEmulatorInstallation(input: unknown): unknown {
  if (!isRecord(input)) {
    return input;
  }
  const observations = Array.isArray(input.observations)
    ? input.observations.filter(isRecord)
    : [];
  const displayNames = observations.map((observation) => observation.displayName);
  const observedVersion =
    typeof input.observedVersion === "string" ? input.observedVersion : null;
  const normalizedVersion = parseEmulatorVersion(observedVersion);
  const family = resolveLegacyEmulatorFamily(input.family, {
    registryKey: input.registryKey,
    displayNames,
    observedVersion,
    targetVersion: input.targetVersion,
    productName: input.productName,
    normalizedMajor: normalizedVersion?.major ?? null,
  });
  if (family === null) {
    return input;
  }
  const target = targetConfigForFamily(family);
  const versionMatch = versionMatchForMajor(
    normalizedVersion?.major ?? null,
    target.targetVersion,
  );
  const category = categoryForVersionMatch(versionMatch);
  return {
    ...input,
    family,
    productName: target.displayName,
    normalizedVersion,
    versionMatch,
    targetVersion: target.targetVersion,
    category,
    limitations: removeLegacyLimitations(input.limitations),
  };
}

function resolveStoredDiscoveryTargetFamily(
  rawTarget: Record<string, unknown>,
  installations: readonly EmulatorInstallationEvidence[],
): EmulatorFamily | null {
  if (isEmulatorFamily(rawTarget.family)) {
    return rawTarget.family;
  }
  if (rawTarget.family !== LEGACY_MSI_FAMILY) {
    return null;
  }
  const installationFamilies = new Set(
    installations
      .map((installation) => installation.family)
      .filter((family) => family === "msi-5" || family === "msi-4"),
  );
  if (installationFamilies.size === 1) {
    return [...installationFamilies][0]!;
  }
  const targetMajor = majorFromTargetVersion(rawTarget.targetVersion);
  if (targetMajor !== null) {
    return targetMajor === 5 ? "msi-5" : "msi-4";
  }
  return installationFamilies.has("msi-4") && !installationFamilies.has("msi-5")
    ? "msi-4"
    : "msi-5";
}

function resolvedTargetOutcome(
  family: EmulatorFamily,
  installations: readonly EmulatorInstallationEvidence[],
  legacyOutcome: unknown,
): "CONFIRMED" | "VERSION_UNRESOLVED" | "VERSION_MISMATCH" | "NOT_DETECTED" | "UNKNOWN" {
  const familyInstallations = installations.filter(
    (installation) => installation.family === family,
  );
  if (familyInstallations.some((installation) => installation.category === "CONFIRMED")) {
    return "CONFIRMED";
  }
  if (
    familyInstallations.some((installation) => installation.category === "VERSION_MISMATCH")
  ) {
    return "VERSION_MISMATCH";
  }
  if (familyInstallations.length > 0) {
    return "VERSION_UNRESOLVED";
  }
  if (legacyOutcome === "UNKNOWN" || legacyOutcome === "NOT_DETECTED") {
    return legacyOutcome;
  }
  return "NOT_DETECTED";
}

/**
 * Normalizes a stored EmulatorDiscoveryResult payload. Target rows are mapped
 * onto the four families and their outcomes are recomputed from the stored
 * (already normalized) installation evidence. Targets that were never part of
 * a historical scan are not fabricated.
 */
export function normalizeStoredEmulatorDiscovery(
  input: unknown,
  installations: readonly EmulatorInstallationEvidence[] = [],
): unknown {
  if (!isRecord(input) || !Array.isArray(input.targets)) {
    return input;
  }
  const targets: unknown[] = [];
  const seenFamilies = new Set<EmulatorFamily>();
  for (const rawTarget of input.targets) {
    if (!isRecord(rawTarget)) {
      targets.push(rawTarget);
      continue;
    }
    const family = resolveStoredDiscoveryTargetFamily(rawTarget, installations);
    if (family === null) {
      targets.push(rawTarget);
      continue;
    }
    if (seenFamilies.has(family)) {
      continue;
    }
    seenFamilies.add(family);
    const config = targetConfigForFamily(family);
    const familyInstallations = installations.filter(
      (installation) => installation.family === family,
    );
    const outcome =
      installations.length > 0
        ? resolvedTargetOutcome(family, installations, rawTarget.outcome)
        : typeof rawTarget.outcome === "string"
          ? rawTarget.outcome
          : "UNKNOWN";
    targets.push({
      ...rawTarget,
      family,
      displayName: config.displayName,
      targetVersion: config.targetVersion,
      outcome,
      installationCount:
        installations.length > 0
          ? familyInstallations.length
          : typeof rawTarget.installationCount === "number"
            ? rawTarget.installationCount
            : 0,
    });
  }
  const conflictingObservations = Array.isArray(input.conflictingObservations)
    ? input.conflictingObservations.map((rawConflict) => {
        if (!isRecord(rawConflict)) {
          return rawConflict;
        }
        const matchingInstallation =
          typeof rawConflict.evidenceId === "string"
            ? installations.find(
                (installation) => installation.evidenceId === rawConflict.evidenceId,
              )
            : undefined;
        const family =
          matchingInstallation?.family ??
          resolveLegacyEmulatorFamily(rawConflict.family, {
            observedVersion: rawConflict.observedVersion,
          });
        return family === null ? rawConflict : { ...rawConflict, family };
      })
    : input.conflictingObservations;
  return {
    ...input,
    targets,
    conflictingObservations,
    installationsFound:
      installations.length > 0 ? installations.length : input.installationsFound,
    unresolvedVersionCount:
      installations.length > 0
        ? installations.filter(
            (installation) => installation.category === "VERSION_UNRESOLVED",
          ).length
        : input.unresolvedVersionCount,
  };
}

export function normalizeStoredEmulatorFileEvidence(
  input: unknown,
  resolvedFamily: EmulatorFamily | null = null,
): unknown {
  if (!isRecord(input)) {
    return input;
  }
  const family =
    resolvedFamily ??
    resolveLegacyEmulatorFamily(input.family, {
      displayNames: [input.evidenceId, input.installationEvidenceId],
    });
  if (family === null) {
    return input;
  }
  return { ...input, family };
}

export function normalizeStoredIntegrityAssessment(
  input: unknown,
  resolvedFamily: EmulatorFamily | null = null,
): unknown {
  if (!isRecord(input)) {
    return input;
  }
  const family =
    resolvedFamily ??
    resolveLegacyEmulatorFamily(input.family, {
      displayNames: [input.installationEvidenceId, input.fileEvidenceId],
    });
  if (family === null) {
    return input;
  }
  const observedFacts = Array.isArray(input.observedFacts)
    ? input.observedFacts.map((fact) => {
        if (typeof fact === "string" && fact.startsWith("Emulator family: ")) {
          return `Emulator family: ${family}`;
        }
        return fact;
      })
    : input.observedFacts;
  return { ...input, family, observedFacts };
}

function normalizeLegacySourceTokens(value: string, family: EmulatorFamily = "msi-5"): string {
  return value
    .replaceAll(
      `emulator-installation:${LEGACY_MSI_FAMILY}`,
      `emulator-installation:${family}`,
    )
    .replaceAll(`emulator-discovery/${LEGACY_MSI_FAMILY}`, `emulator-discovery/${family}`)
    .replaceAll(`emulator-files/${LEGACY_MSI_FAMILY}`, `emulator-files/${family}`)
    .replaceAll(`emulator-file:${LEGACY_MSI_FAMILY}`, `emulator-file:${family}`);
}

function normalizeLegacyItemKey(value: string, family: EmulatorFamily): string {
  return value.replace(
    /^(path|registry|emulator):msi-app-player(?=:|$)/,
    `$1:${family}`,
  );
}

export function normalizeLegacyFamilyLabel(
  label: string,
  family: EmulatorFamily = "msi-5",
): string {
  const config = targetConfigForFamily(family);
  if (label === `MSI App Player (${LEGACY_MSI_FAMILY})`) {
    return `${config.displayName} (${family})`;
  }
  if (label === LEGACY_MSI_FAMILY) {
    return family;
  }
  if (label.includes(`(${LEGACY_MSI_FAMILY})`)) {
    return label.replaceAll(`(${LEGACY_MSI_FAMILY})`, `(${family})`);
  }
  return label;
}

/**
 * Normalizes one coverage record (from scan_evidence_coverage or a stored
 * investigation report). Only emulator-installation records are touched.
 */
export function normalizeStoredCoverageRecord(
  input: Record<string, unknown>,
  installations: readonly EmulatorInstallationEvidence[] = [],
): Record<string, unknown> {
  const rawSourceId = typeof input.sourceId === "string" ? input.sourceId : "";
  const details = isRecord(input.details) ? input.details : null;
  if (
    rawSourceId === "emulator-installation" &&
    details !== null &&
    installations.length > 0
  ) {
    return {
      ...input,
      details: {
        ...details,
        discoveredProducts: installations
          .map((installation) => installation.productName)
          .join(", "),
      },
    };
  }
  const sourceFamilyToken = rawSourceId.startsWith("emulator-installation:")
    ? rawSourceId.slice("emulator-installation:".length)
    : null;
  const rawFamily =
    details !== null && typeof details.family === "string"
      ? details.family
      : sourceFamilyToken;
  if (sourceFamilyToken === null && details === null) {
    return input;
  }
  if (
    rawFamily === null ||
    (rawFamily !== LEGACY_MSI_FAMILY && !isEmulatorFamily(rawFamily))
  ) {
    return input;
  }
  if (rawFamily !== LEGACY_MSI_FAMILY && sourceFamilyToken === null) {
    return input;
  }
  const family = resolveLegacyEmulatorFamily(rawFamily, {
    registryKey: details?.registryKey,
    displayNames: [details?.product],
    observedVersion: details?.observedVersion,
    targetVersion: details?.targetVersion,
  });
  if (family === null) {
    return input;
  }
  const config = targetConfigForFamily(family);
  const observed =
    details !== null && typeof details.observedVersion === "string"
      ? details.observedVersion
      : null;
  const installPath =
    details !== null && typeof details.installPath === "string"
      ? details.installPath
      : null;
  const observedMajor =
    observed === null ? null : parseEmulatorVersion(observed)?.major ?? null;
  const targetMajor = Number(config.targetVersion);
  const compatibilityStatus =
    observedMajor === null
      ? "UNVERIFIED"
      : observedMajor === targetMajor
        ? "SUPPORTED_TARGET"
        : "VERSION_MISMATCH";
  const installationCategory =
    observedMajor === null
      ? "VERSION_UNRESOLVED"
      : compatibilityStatus === "SUPPORTED_TARGET"
        ? "CONFIRMED"
        : "VERSION_MISMATCH";
  const missingEvidence: string[] = [];
  if (observed === null) {
    missingEvidence.push("The installed version could not be read.");
  }
  if (installPath === null) {
    missingEvidence.push("No confirmed installation path is available.");
  }
  if (compatibilityStatus === "VERSION_MISMATCH" && observed !== null) {
    missingEvidence.push(
      `The installed version (${observed}) is not the supported target (${config.targetVersion}).`,
    );
  }
  const normalizedDetails: Record<string, string | number | boolean | null> = {
    ...(details ?? {}),
    product: config.displayName,
    family,
    observedVersion: observed,
    targetVersion: config.targetVersion,
    installPath,
    registryKey:
      details !== null && typeof details.registryKey === "string"
        ? details.registryKey
        : null,
    detectionMethod:
      details !== null && typeof details.detectionMethod === "string"
        ? details.detectionMethod
        : "unknown",
    installationCategory,
    compatibilityStatus,
  };
  return {
    ...input,
    sourceId: `emulator-installation:${family}`,
    label: `Emulator ${config.displayName}`,
    status: compatibilityStatus === "SUPPORTED_TARGET" ? "COMPLETE" : "PARTIAL",
    failureReason: missingEvidence.length > 0 ? missingEvidence.join(" ") : null,
    limitations:
      compatibilityStatus === "VERSION_MISMATCH"
        ? [
            "The installed emulator version is not the supported target, so the file inspection for this installation is not comparable.",
          ]
        : [],
    details: normalizedDetails,
  };
}

export function normalizeStoredBaselineEntry(
  input: unknown,
  installations: readonly EmulatorInstallationEvidence[] = [],
): unknown {
  if (!isRecord(input)) {
    return input;
  }
  const attributes = isRecord(input.attributes) ? { ...input.attributes } : {};
  const rawFamily = attributes.family;
  const kind = input.kind;
  const key = typeof input.key === "string" ? input.key : "";
  let matchingInstallation: EmulatorInstallationEvidence | undefined;
  if (kind === "emulator-installation") {
    matchingInstallation = installations.find((installation) =>
      key.endsWith(installation.evidenceId),
    );
  }
  let resolvedFamily =
    matchingInstallation?.family ?? resolveLegacyEmulatorFamily(rawFamily);
  if (rawFamily === LEGACY_MSI_FAMILY && resolvedFamily === null) {
    resolvedFamily = installations.some((installation) => installation.family === "msi-4")
      ? "msi-4"
      : "msi-5";
  }
  if (
    resolvedFamily === null &&
    matchingInstallation === undefined &&
    typeof rawFamily === "string" &&
    !isEmulatorFamily(rawFamily)
  ) {
    return input;
  }
  if (resolvedFamily === null && matchingInstallation === undefined) {
    return input;
  }
  if (resolvedFamily !== null) {
    attributes.family = resolvedFamily;
  }
  const legacyKey =
    typeof rawFamily === "string" && rawFamily === LEGACY_MSI_FAMILY && resolvedFamily !== null
      ? `emulator:${LEGACY_MSI_FAMILY}:`
      : null;
  const normalizedKey =
    legacyKey !== null && key.startsWith(legacyKey) && resolvedFamily !== null
      ? `emulator:${resolvedFamily}:${key.slice(legacyKey.length)}`
      : input.key;
  if (kind === "emulator-installation" && matchingInstallation !== undefined) {
    attributes.family = matchingInstallation.family;
    attributes.category = matchingInstallation.category;
    const config = targetConfigForFamily(matchingInstallation.family);
    return {
      ...input,
      key:
        typeof input.key === "string" &&
        input.key.startsWith(`emulator:${LEGACY_MSI_FAMILY}:`)
          ? `emulator:${matchingInstallation.family}:${input.key.slice(`emulator:${LEGACY_MSI_FAMILY}:`.length)}`
          : input.key,
      label: config.displayName,
      productName: config.displayName,
      version: matchingInstallation.observedVersion ?? input.version,
      canonicalPath: matchingInstallation.installPath ?? input.canonicalPath,
      attributes,
    };
  }
  return {
    ...input,
    key: normalizedKey,
    attributes,
  };
}

export function normalizeStoredBaselineComparison(
  input: unknown,
  resolvedMsiFamily: EmulatorFamily = "msi-5",
): unknown {
  if (!isRecord(input)) {
    return input;
  }
  const limitations = Array.isArray(input.limitations)
    ? input.limitations.map((value) => {
        if (typeof value !== "string") {
          return value;
        }
        return value
          .replaceAll(
            `emulator-installation:${LEGACY_MSI_FAMILY}`,
            `emulator-installation:${resolvedMsiFamily}`,
          )
          .replaceAll(
            `emulator:${LEGACY_MSI_FAMILY}:`,
            `emulator:${resolvedMsiFamily}:`,
          );
      })
    : input.limitations;
  const changes = Array.isArray(input.changes)
    ? input.changes.map((change) => {
        if (!isRecord(change) || typeof change.key !== "string") {
          return change;
        }
        const prefix = `emulator:${LEGACY_MSI_FAMILY}:`;
        if (!change.key.startsWith(prefix)) {
          return change;
        }
        const config = targetConfigForFamily(resolvedMsiFamily);
        return {
          ...change,
          key: `emulator:${resolvedMsiFamily}:${change.key.slice(prefix.length)}`,
          label:
            change.label === "MSI App Player" || change.label === "ΞVΞ Stacks"
              ? config.displayName
              : change.label,
          baselineValue:
            change.baselineValue === "MSI App Player" || change.baselineValue === "ΞVΞ Stacks"
              ? config.displayName
              : change.baselineValue,
          currentValue:
            change.currentValue === "MSI App Player" || change.currentValue === "ΞVΞ Stacks"
              ? config.displayName
              : change.currentValue,
        };
      })
    : input.changes;
  return { ...input, limitations, changes };
}

export function normalizeStoredHistoryChange(
  input: unknown,
  installations: readonly EmulatorInstallationEvidence[] = [],
): unknown {
  if (!isRecord(input)) {
    return input;
  }
  const source = typeof input.source === "string" ? input.source : "";
  const itemKey = typeof input.itemKey === "string" ? input.itemKey : "";
  const itemLabel = typeof input.itemLabel === "string" ? input.itemLabel : "";
  if (
    !source.includes(LEGACY_MSI_FAMILY) &&
    !itemLabel.includes(LEGACY_MSI_FAMILY) &&
    !itemKey.includes(`:${LEGACY_MSI_FAMILY}:`)
  ) {
    return input;
  }
  const matchingInstallation = installations.find(
    (installation) =>
      installation.evidenceId === input.currentEvidenceId ||
      installation.evidenceId === input.previousEvidenceId,
  );
  const family =
    matchingInstallation?.family ??
    (() => {
      const explicit = majorFromText(itemKey);
      if (explicit !== null) {
        return explicit === 5 ? ("msi-5" as const) : ("msi-4" as const);
      }
      return "msi-5" as const;
    })();
  const normalizedSource = normalizeLegacySourceTokens(source, family);
  return {
    ...input,
    itemKey: normalizeLegacyItemKey(itemKey, family),
    itemLabel: normalizeLegacyFamilyLabel(itemLabel, family),
    source: normalizedSource,
  };
}

export function normalizeStoredInvestigationReport(
  input: unknown,
  installations: readonly EmulatorInstallationEvidence[] = [],
  currentInstallations: readonly EmulatorInstallationEvidence[] = installations,
): unknown {
  if (!isRecord(input)) {
    return input;
  }
  const result: Record<string, unknown> = { ...input };
  if (isRecord(input.gameCoverage) && typeof input.gameCoverage.environment === "string") {
    result.gameCoverage = {
      ...input.gameCoverage,
      environment: normalizeLegacyEnvironmentText(input.gameCoverage.environment),
    };
  }
  if (Array.isArray(input.coverage)) {
    result.coverage = input.coverage.map((record) =>
      isRecord(record)
        ? normalizeStoredCoverageRecord(record, currentInstallations)
        : record,
    );
  }
  if (isRecord(input.historicalChanges) && Array.isArray(input.historicalChanges.changes)) {
    result.historicalChanges = {
      ...input.historicalChanges,
      changes: input.historicalChanges.changes.map((change) => {
        if (!isRecord(change) || typeof change.itemLabel !== "string") {
          return change;
        }
        const matchingInstallation = installations.find(
          (installation) =>
            installation.evidenceId === change.currentEvidenceId ||
            installation.evidenceId === change.previousEvidenceId,
        );
        const labelMajor = majorFromText(change.itemLabel);
        const family =
          matchingInstallation?.family ??
          (labelMajor === 4 ? "msi-4" : "msi-5");
        return {
          ...change,
          itemLabel: normalizeLegacyFamilyLabel(change.itemLabel, family),
        };
      }),
    };
  }
  return result;
}
