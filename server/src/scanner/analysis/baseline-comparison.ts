import type {
  BaselineChange,
  BaselineChangeKind,
  BaselineEntry,
} from "./baseline.ts";

/**
 * Phase 4C — the deterministic baseline comparison.
 *
 * The comparison classifies *differences*, never misconduct. A file that
 * disappears is only "REMOVED" when the collector ran successfully for that
 * source; otherwise it is "UNABLE_TO_COMPARE" or "NO_LONGER_OBSERVABLE".
 */

export type ComparisonInputs = {
  baselineId: string;
  baselineScanId: string;
  scanId: string;
  gameProfile: string | null;
  baselineProfile: string | null;
  baselineRuleSetVersion: string;
  currentRuleSetVersion: string;
  baselineEntries: readonly BaselineEntry[];
  currentEntries: readonly BaselineEntry[];
  /** The evidence sources that were collected in the current scan. */
  collectedSources: readonly string[];
  /** The evidence sources that were expected but missing. */
  missingSources: readonly string[];
  createdAt: string;
};

function entrySignature(entry: BaselineEntry): string {
  return JSON.stringify({
    sizeBytes: entry.sizeBytes,
    modifiedAt: entry.modifiedAt,
    sha256: entry.sha256,
    signatureStatus: entry.signatureStatus,
    productName: entry.productName,
    version: entry.version,
    attributes: entry.attributes,
  });
}

function displayValue(entry: BaselineEntry): string {
  if (entry.sha256 !== null) return `sha256 ${entry.sha256.slice(0, 16)}…`;
  if (entry.modifiedAt !== null) return `modified ${entry.modifiedAt}`;
  if (entry.sizeBytes !== null) return `${entry.sizeBytes} bytes`;
  return entry.label;
}

export function compareBaselineEntries(inputs: ComparisonInputs): {
  changes: BaselineChange[];
  compatible: boolean;
  compatibilityReason: string;
} {
  const compatible = inputs.gameProfile === inputs.baselineProfile;
  const compatibilityReason = compatible
    ? "The baseline and the scan use the same game profile."
    : "The baseline was created for a different game profile, so the evidence is not comparable.";

  const baselineByKey = new Map(inputs.baselineEntries.map((entry) => [entry.key, entry]));
  const currentByKey = new Map(inputs.currentEntries.map((entry) => [entry.key, entry]));
  const changes: BaselineChange[] = [];
  const keys = [...new Set([...baselineByKey.keys(), ...currentByKey.keys()])].sort();

  const collectorChanged = inputs.baselineRuleSetVersion !== inputs.currentRuleSetVersion;
  const sourceMissing = inputs.missingSources.length > 0;

  for (const key of keys) {
    const baselineEntry = baselineByKey.get(key);
    const currentEntry = currentByKey.get(key);
    const label = currentEntry?.label ?? baselineEntry?.label ?? key;

    if (baselineEntry === undefined && currentEntry !== undefined) {
      changes.push({
        changeId: `${inputs.scanId}:baseline-change:${key}`,
        key,
        kind: sourceMissing ? "UNABLE_TO_COMPARE" : "NEWLY_OBSERVED",
        label,
        baselineValue: null,
        currentValue: displayValue(currentEntry),
        explanation: sourceMissing
          ? "The item is present in the current scan, but at least one expected source was not collected, so the difference cannot be evaluated."
          : "The item was not part of the accepted baseline and is observed now.",
        alternativeExplanations: [
          "The item may have been added since the baseline was accepted.",
          "The item may have been excluded from the baseline when it was created.",
        ],
        limitations: ["A difference is not evidence of wrongdoing."],
      });
      continue;
    }

    if (baselineEntry !== undefined && currentEntry === undefined) {
      changes.push({
        changeId: `${inputs.scanId}:baseline-change:${key}`,
        key,
        kind: sourceMissing ? "UNABLE_TO_COMPARE" : "NO_LONGER_OBSERVABLE",
        label,
        baselineValue: displayValue(baselineEntry),
        currentValue: null,
        explanation: sourceMissing
          ? "The item is absent from the current scan, but at least one expected source was not collected, so its absence cannot be interpreted."
          : "The item was part of the accepted baseline and was not observed in this scan.",
        alternativeExplanations: [
          "The item may have been removed, moved or renamed.",
          "The item may simply not be visible to the collector in this run.",
        ],
        limitations: [
          "A missing item is not evidence that it was deleted, and never evidence of tampering.",
        ],
      });
      continue;
    }

    if (baselineEntry === undefined || currentEntry === undefined) continue;

    if (entrySignature(baselineEntry) === entrySignature(currentEntry)) {
      changes.push({
        changeId: `${inputs.scanId}:baseline-change:${key}`,
        key,
        kind: "UNCHANGED",
        label,
        baselineValue: displayValue(baselineEntry),
        currentValue: displayValue(currentEntry),
        explanation: "The recorded attributes are identical to the accepted baseline.",
        alternativeExplanations: [],
        limitations: ["An unchanged attribute is not proof that the file is safe."],
      });
      continue;
    }

    changes.push({
      changeId: `${inputs.scanId}:baseline-change:${key}`,
      key,
      kind: collectorChanged ? "COLLECTOR_OR_SCHEMA_CHANGED" : "MODIFIED",
      label,
      baselineValue: displayValue(baselineEntry),
      currentValue: displayValue(currentEntry),
      explanation: collectorChanged
        ? "The recorded attributes differ, but the rule set version changed between the baseline and this scan, so the difference may be a schema change."
        : "The recorded attributes differ from the accepted baseline.",
      alternativeExplanations: [
        "A legitimate update, repair or configuration change produces the same observation.",
        "The collector may have observed the item differently.",
      ],
      limitations: ["A modified attribute is an observation, not a verdict."],
    });
  }

  return { changes, compatible, compatibilityReason };
}

export function summarizeBaselineChanges(
  changes: readonly BaselineChange[],
): BaselineComparisonSummary {
  const summary: BaselineComparisonSummary = {
    added: 0,
    removed: 0,
    modified: 0,
    unchanged: 0,
    newlyObserved: 0,
    noLongerObservable: 0,
    unableToCompare: 0,
  };
  for (const change of changes) {
    switch (change.kind as BaselineChangeKind) {
      case "ADDED":
        summary.added += 1;
        break;
      case "REMOVED":
        summary.removed += 1;
        break;
      case "MODIFIED":
        summary.modified += 1;
        break;
      case "UNCHANGED":
        summary.unchanged += 1;
        break;
      case "NEWLY_OBSERVED":
        summary.newlyObserved += 1;
        break;
      case "NO_LONGER_OBSERVABLE":
        summary.noLongerObservable += 1;
        break;
      case "UNABLE_TO_COMPARE":
      case "COLLECTOR_OR_SCHEMA_CHANGED":
        summary.unableToCompare += 1;
        break;
      default:
        break;
    }
  }
  return summary;
}

export type BaselineComparisonSummary = {
  added: number;
  removed: number;
  modified: number;
  unchanged: number;
  newlyObserved: number;
  noLongerObservable: number;
  unableToCompare: number;
};
