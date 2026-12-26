import { homedir } from "node:os";
import {
  SECURITY_SOURCE_NAMES,
  type CollectorProvenance,
  type ScanWarning,
  type SecurityObservation,
  type SecurityPosture,
  type SecuritySourceStatusEntry,
} from "./contracts.ts";
import type { RawSecurityInspection, RawSecurityObservation } from "./ports.ts";

export const MAX_SECURITY_OBSERVATIONS = 500;
export const MAX_SECURITY_EXCLUSIONS = 250;

const PROFILE_PATH_PATTERN = /([A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"';]+)/gi;

function sanitizeText(
  value: string | null | undefined,
  maxLength: number,
  home: string | null,
): string | null {
  if (typeof value !== "string") {
    return null;
  }
  let trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (home !== null && home.length > 0) {
    const escaped = home.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    trimmed = trimmed.replace(new RegExp(escaped, "gi"), "%USERPROFILE%");
  }
  trimmed = trimmed.replace(PROFILE_PATH_PATTERN, "%USERPROFILE%");
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

const VALUE_BEARING_STATUSES = new Set(["OBSERVED", "VERIFIED", "INFERRED"]);

/**
 * Replaces a personal profile prefix before an observation is persisted or
 * returned by the API. Exclusions still explain what was observed, but the
 * account name in the path is not stored.
 */
export function redactPersonalPath(value: string, homePath: string | null = homedir()): string {
  return sanitizeText(value, 600, homePath) ?? "";
}

function mergeWarnings(warnings: readonly ScanWarning[]): ScanWarning[] {
  const merged = new Map<string, ScanWarning>();
  for (const warning of warnings) {
    if (
      typeof warning.code !== "string" ||
      typeof warning.message !== "string" ||
      warning.message.length === 0
    ) {
      continue;
    }
    const key = `${warning.code}\u0000${warning.message}`;
    const existing = merged.get(key);
    const occurrences =
      Number.isInteger(warning.occurrences) && warning.occurrences > 0 ? warning.occurrences : 1;
    if (existing === undefined) {
      merged.set(key, {
        code: warning.code,
        message: warning.message.slice(0, 300),
        occurrences: Math.min(occurrences, 10000),
      });
    } else {
      existing.occurrences = Math.min(existing.occurrences + occurrences, 10000);
    }
  }
  return [...merged.values()].slice(0, 50);
}

function uniqueLimitations(limitations: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const limitation of limitations) {
    if (typeof limitation !== "string") {
      continue;
    }
    const trimmed = limitation.trim().slice(0, 300);
    if (trimmed.length === 0 || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= 20) {
      break;
    }
  }
  return result;
}

function normalizeObservation(
  raw: RawSecurityObservation,
  index: number,
  options: {
    scanId: string;
    inspectedAt: string;
    home: string | null;
  },
): SecurityObservation | null {
  const label = sanitizeText(raw.label, 200, options.home);
  if (label === null) {
    return null;
  }
  let value = sanitizeText(raw.value, 600, options.home);
  let valueStatus = raw.valueStatus;
  if (VALUE_BEARING_STATUSES.has(valueStatus) && value === null) {
    valueStatus = "UNKNOWN";
  } else if (!VALUE_BEARING_STATUSES.has(valueStatus)) {
    value = null;
  }
  const completeness =
    raw.completeness === "COMPLETE" ||
    raw.completeness === "PARTIAL" ||
    raw.completeness === "UNAVAILABLE"
      ? raw.completeness
      : "UNAVAILABLE";
  return {
    observationId: `${options.scanId.slice(0, 48)}:sec:${index}`,
    scanId: options.scanId,
    category: raw.category,
    label,
    value,
    valueStatus,
    source: raw.source,
    completeness,
    collectedAt: options.inspectedAt,
    detail: sanitizeText(raw.detail ?? null, 300, options.home),
    limitations: uniqueLimitations(raw.limitations ?? []),
  };
}

function postureStatus(sources: readonly SecuritySourceStatusEntry[]): SecurityPosture["status"] {
  if (sources.length > 0 && sources.every((source) => source.status === "FAILED")) {
    return "FAILED";
  }
  const available = sources.filter((source) => source.status === "AVAILABLE").length;
  if (available === 0) {
    return "UNAVAILABLE";
  }
  if (available === sources.length) {
    return "COMPLETED";
  }
  return "PARTIAL";
}

function normalizeSources(
  raw: readonly RawSecurityInspection["sourceStatuses"][number][],
  home: string | null,
): SecuritySourceStatusEntry[] {
  const bySource = new Map<string, SecuritySourceStatusEntry>();
  for (const entry of raw) {
    if (bySource.has(entry.source)) {
      continue;
    }
    bySource.set(entry.source, {
      source: entry.source,
      status: entry.status,
      detail: sanitizeText(entry.detail ?? null, 300, home),
    });
  }
  return SECURITY_SOURCE_NAMES.map((source) => {
    return (
      bySource.get(source) ?? {
        source,
        status: "UNAVAILABLE" as const,
        detail: "This source was not queried in this scan.",
      }
    );
  });
}

export type NormalizeSecurityOptions = {
  scanId: string;
  source: CollectorProvenance;
  platform: string;
  scannerVersion: string;
  inspectedAt: string;
  homePath?: string | null;
};

export type NormalizedSecurity = {
  posture: SecurityPosture;
  observations: SecurityObservation[];
};

/**
 * Converts raw provider observations into bounded, persisted contracts.
 * Duplicate observations are removed, personal paths are redacted, and
 * incomplete sources are represented honestly instead of being treated as
 * proof that protection is disabled.
 */
export function normalizeSecurityInspection(
  raw: RawSecurityInspection,
  options: NormalizeSecurityOptions,
): NormalizedSecurity {
  const home = options.homePath === undefined ? homedir() : options.homePath;
  const warnings: ScanWarning[] = [...raw.warnings];
  const limitations: string[] = [...raw.limitations];

  const seen = new Set<string>();
  const observations: SecurityObservation[] = [];
  let exclusions = 0;
  let dropped = 0;
  let excessExclusions = 0;
  for (const [index, rawObservation] of raw.observations.entries()) {
    const observation = normalizeObservation(rawObservation, index, {
      scanId: options.scanId,
      inspectedAt: options.inspectedAt,
      home,
    });
    if (observation === null) {
      dropped += 1;
      continue;
    }
    const key = [
      observation.category,
      observation.source,
      observation.label,
      observation.value ?? "",
      observation.detail ?? "",
    ].join("\u0000");
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (observation.category === "DEFENDER_EXCLUSION") {
      if (exclusions >= MAX_SECURITY_EXCLUSIONS) {
        excessExclusions += 1;
        continue;
      }
      exclusions += 1;
      limitations.push(
        "Defender exclusion strings are configuration data; an exclusion alone is not proof of malicious intent or tampering.",
      );
    }
    observations.push(observation);
    if (observations.length >= MAX_SECURITY_OBSERVATIONS) {
      break;
    }
  }

  if (dropped > 0) {
    warnings.push({
      code: "SECURITY_QUERY_INVALID",
      message: `${dropped} security ${dropped === 1 ? "observation was" : "observations were"} incomplete and excluded.`,
      occurrences: 1,
    });
  }
  if (excessExclusions > 0) {
    warnings.push({
      code: "SECURITY_EXCLUSION_LIMIT",
      message: `${excessExclusions} Defender ${excessExclusions === 1 ? "exclusion was" : "exclusions were"} omitted beyond the ${MAX_SECURITY_EXCLUSIONS}-entry bound.`,
      occurrences: 1,
    });
  }
  if (raw.observations.length > observations.length && excessExclusions === 0 && dropped === 0) {
    warnings.push({
      code: "SECURITY_OBSERVATION_LIMIT",
      message: `Security observations were bounded to ${MAX_SECURITY_OBSERVATIONS} entries.`,
      occurrences: 1,
    });
  }

  limitations.push(
    "Security posture is read-only and limited to locally available provider data; it is not a complete system-wide protection guarantee.",
    "A failed, denied or unavailable query is not evidence that Microsoft Defender or another protection feature is disabled.",
  );

  const sources = normalizeSources(raw.sourceStatuses, home);
  return {
    posture: {
      scanId: options.scanId,
      status: postureStatus(sources),
      platform: options.platform,
      source: options.source,
      scannerVersion: options.scannerVersion,
      inspectedAt: options.inspectedAt,
      sources,
      observationsCount: observations.length,
      exclusionCount: exclusions,
      warnings: mergeWarnings(warnings),
      limitations: uniqueLimitations(limitations),
    },
    observations,
  };
}

export function createFailedSecurityPosture(options: {
  scanId: string;
  platform: string;
  source: CollectorProvenance;
  scannerVersion: string;
  inspectedAt: string;
  message: string;
  homePath?: string | null;
}): SecurityPosture {
  const detail =
    sanitizeText(options.message, 300, options.homePath === undefined ? homedir() : options.homePath) ??
    "The security inspection failed.";
  return {
    scanId: options.scanId,
    status: "FAILED",
    platform: options.platform,
    source: options.source,
    scannerVersion: options.scannerVersion,
    inspectedAt: options.inspectedAt,
    sources: SECURITY_SOURCE_NAMES.map((source) => ({
      source,
      status: "FAILED" as const,
      detail,
    })),
    observationsCount: 0,
    exclusionCount: 0,
    warnings: [
      {
        code: "SECURITY_INSPECTION_FAILED",
        message: "The Windows security posture inspection did not complete.",
        occurrences: 1,
      },
    ],
    limitations: [
      "Security posture could not be inspected for this scan; no protection-state conclusion is available.",
    ],
  };
}
