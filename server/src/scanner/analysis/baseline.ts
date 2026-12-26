import { z } from "zod";
import { AppError } from "../../errors.ts";

/**
 * Phase 4C — the user baseline.
 *
 * A baseline is a *user decision*: a completed scan that the operator
 * explicitly accepted as the reference for later comparison. It is never
 * created automatically, it never replaces an existing baseline silently and
 * it is only a set of comparison attributes — never a copy of the files.
 */

export const BASELINE_CHANGE_KINDS = [
  "ADDED",
  "REMOVED",
  "MODIFIED",
  "UNCHANGED",
  "NEWLY_OBSERVED",
  "NO_LONGER_OBSERVABLE",
  "UNABLE_TO_COMPARE",
  "COLLECTOR_OR_SCHEMA_CHANGED",
] as const;
export type BaselineChangeKind = (typeof BASELINE_CHANGE_KINDS)[number];

export const BASELINE_STATUSES = ["ACTIVE", "RETIRED"] as const;
export type BaselineStatus = (typeof BASELINE_STATUSES)[number];

export const baselineEntrySchema = z.object({
  /** The comparison key, e.g. `file:C:\Program Files\X\a.exe`. */
  key: z.string().min(1).max(400),
  kind: z.enum(["file", "emulator-installation", "startup-entry", "security-observation"]),
  label: z.string().min(1).max(300),
  canonicalPath: z.string().min(1).max(600).nullable(),
  sizeBytes: z.number().int().min(0).max(1099511627776).nullable(),
  modifiedAt: z.string().min(1).max(40).nullable(),
  sha256: z.string().min(64).max(64).nullable(),
  signatureStatus: z.string().min(1).max(40).nullable(),
  productName: z.string().min(1).max(200).nullable(),
  version: z.string().min(1).max(80).nullable(),
  /** Additional, non-identifying comparison attributes. */
  attributes: z.record(z.string().max(80), z.string().max(300)),
});
export type BaselineEntry = z.infer<typeof baselineEntrySchema>;

export const baselineSchema = z.object({
  baselineId: z.string().min(1).max(120),
  scanId: z.string().min(1).max(64),
  gameProfile: z.string().min(1).max(64).nullable(),
  profileSchemaVersion: z.string().min(1).max(40),
  ruleSetVersion: z.string().min(1).max(40),
  collectorVersions: z.record(z.string().max(80), z.string().max(120)),
  coverageLimitations: z.array(z.string().min(1).max(1000)).max(50),
  status: z.enum(BASELINE_STATUSES),
  createdAt: z.string().min(1).max(40),
  retiredAt: z.string().min(1).max(40).nullable(),
  entryCount: z.number().int().min(0).max(100000),
});
export type Baseline = z.infer<typeof baselineSchema>;

export const baselineChangeSchema = z.object({
  changeId: z.string().min(1).max(200),
  key: z.string().min(1).max(400),
  kind: z.enum(BASELINE_CHANGE_KINDS),
  label: z.string().min(1).max(300),
  baselineValue: z.string().max(600).nullable(),
  currentValue: z.string().max(600).nullable(),
  explanation: z.string().min(1).max(1000),
  alternativeExplanations: z.array(z.string().min(1).max(1000)).max(20),
  limitations: z.array(z.string().min(1).max(1000)).max(20),
});
export type BaselineChange = z.infer<typeof baselineChangeSchema>;

export const baselineComparisonSchema = z.object({
  comparisonId: z.string().min(1).max(200),
  baselineId: z.string().min(1).max(120),
  baselineScanId: z.string().min(1).max(64),
  scanId: z.string().min(1).max(64),
  gameProfile: z.string().min(1).max(64).nullable(),
  compatible: z.boolean(),
  compatibilityReason: z.string().min(1).max(500),
  createdAt: z.string().min(1).max(40),
  changes: z.array(baselineChangeSchema).max(5000),
  summary: z.object({
    added: z.number().int().min(0).max(100000),
    removed: z.number().int().min(0).max(100000),
    modified: z.number().int().min(0).max(100000),
    unchanged: z.number().int().min(0).max(100000),
    newlyObserved: z.number().int().min(0).max(100000),
    noLongerObservable: z.number().int().min(0).max(100000),
    unableToCompare: z.number().int().min(0).max(100000),
  }),
  limitations: z.array(z.string().min(1).max(1000)).max(50),
});
export type BaselineComparison = z.infer<typeof baselineComparisonSchema>;

export function parseBaselineContract(input: unknown): Baseline {
  const parsed = baselineSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_BASELINE_CONTRACT",
      500,
      "Stored baseline does not match the scanner contract.",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

export function parseBaselineEntryContract(input: unknown): BaselineEntry {
  const parsed = baselineEntrySchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_BASELINE_ENTRY_CONTRACT",
      500,
      "Stored baseline entry does not match the scanner contract.",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

export function parseBaselineComparisonContract(input: unknown): BaselineComparison {
  const parsed = baselineComparisonSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_BASELINE_COMPARISON_CONTRACT",
      500,
      "Stored baseline comparison does not match the scanner contract.",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}
