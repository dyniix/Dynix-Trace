import { AppError } from "../../errors.ts";
import type { ScanPersistencePort } from "../ports.ts";
import {
  parseBaselineContract,
  type Baseline,
  type BaselineComparison,
  type BaselineEntry,
} from "./baseline.ts";
import {
  compareBaselineEntries,
  summarizeBaselineChanges,
  type ComparisonInputs,
} from "./baseline-comparison.ts";
import { GAME_PROFILE_REGISTRY_VERSION, GAME_RULE_SET_VERSION } from "../game-profiles.ts";

/**
 * Phase 4C — the baseline service.
 *
 * A baseline is created only from a *completed* scan and only with an
 * explicit confirmation. It stores comparison attributes — never file
 * contents — and it never replaces an existing baseline silently.
 */

export const BASELINE_SERVICE_ERRORS = {
  SCAN_NOT_FOUND: "SCAN_NOT_FOUND",
  SCAN_NOT_COMPLETE: "SCAN_NOT_COMPLETE",
  BASELINE_EXISTS: "BASELINE_EXISTS",
  BASELINE_NOT_FOUND: "BASELINE_NOT_FOUND",
  CONFIRMATION_REQUIRED: "CONFIRMATION_REQUIRED",
  INSUFFICIENT_COVERAGE: "INSUFFICIENT_COVERAGE",
} as const;

export type BaselineService = {
  listBaselines(): Promise<Baseline[]>;
  getBaseline(baselineId: string): Promise<Baseline | null>;
  createBaseline(input: {
    scanId: string;
    confirmed: boolean;
    now: string;
    allowIncomplete?: boolean;
  }): Promise<Baseline>;
  retireBaseline(baselineId: string, now: string): Promise<void>;
  compareWithBaseline(input: {
    scanId: string;
    baselineId?: string | null;
    now: string;
  }): Promise<BaselineComparison | null>;
};

function fileKey(path: string): string {
  return `file:${path.toLowerCase()}`;
}

export function createBaselineService(persistence: ScanPersistencePort): BaselineService {
  async function collectEntries(scanId: string): Promise<BaselineEntry[]> {
    const entries: BaselineEntry[] = [];
    const files = await persistence.listEmulatorFileEvidence(scanId, {
      limit: 500,
      offset: 0,
    });
    for (const file of files) {
      const path = file.path ?? file.relativePath;
      entries.push({
        key: fileKey(path),
        kind: "file",
        label: file.relativePath,
        canonicalPath: file.path,
        sizeBytes: file.fileSizeBytes,
        modifiedAt: file.modifiedAt,
        sha256: file.hash.state === "COMPUTED" ? file.hash.value : null,
        signatureStatus: file.signature.status,
        productName: file.versionInfo.productName,
        version: file.versionInfo.fileVersion,
        attributes: { family: file.family },
      });
    }
    const installations = await persistence.listEmulatorEvidence(scanId);
    for (const installation of installations) {
      entries.push({
        key: `emulator:${installation.family}:${installation.evidenceId}`,
        kind: "emulator-installation",
        label: installation.productName,
        canonicalPath: installation.installPath,
        sizeBytes: null,
        modifiedAt: null,
        sha256: null,
        signatureStatus: null,
        productName: installation.productName,
        version: installation.observedVersion,
        attributes: { family: installation.family, category: installation.category },
      });
    }
    return entries;
  }

  return {
    async listBaselines() {
      const active = await persistence.getActiveBaseline();
      return active === null ? [] : [active];
    },

    async getBaseline(baselineId) {
      return persistence.getBaseline(baselineId);
    },

    async createBaseline(input) {
      if (!input.confirmed) {
        throw new AppError(
          BASELINE_SERVICE_ERRORS.CONFIRMATION_REQUIRED,
          400,
          "Creating a baseline requires an explicit confirmation.",
        );
      }
      const job = await persistence.getJob(input.scanId);
      if (job === null) {
        throw new AppError(
          BASELINE_SERVICE_ERRORS.SCAN_NOT_FOUND,
          404,
          `Scan "${input.scanId}" does not exist.`,
        );
      }
      if (job.status !== "COMPLETED" && job.status !== "COMPLETED_WITH_WARNINGS") {
        throw new AppError(
          BASELINE_SERVICE_ERRORS.SCAN_NOT_COMPLETE,
          409,
          `A baseline can only be created from a completed scan (this scan is ${job.status}).`,
        );
      }
      const coverage = await persistence.listEvidenceCoverage(input.scanId);
      const missingRequired = coverage.filter(
        (record) => record.required && record.status !== "COMPLETE",
      );
      if (missingRequired.length > 0 && input.allowIncomplete !== true) {
        throw new AppError(
          BASELINE_SERVICE_ERRORS.INSUFFICIENT_COVERAGE,
          409,
          `The scan did not cover ${missingRequired.length} required source(s): ${missingRequired
            .map((record) => record.sourceId)
            .join(", ")}. Review the scan and confirm the exception explicitly to create the baseline anyway.`,
        );
      }
      const existing = await persistence.getActiveBaseline();
      if (existing !== null) {
        throw new AppError(
          BASELINE_SERVICE_ERRORS.BASELINE_EXISTS,
          409,
          "An active baseline already exists. Retire it explicitly before creating another one.",
        );
      }
      const entries = await collectEntries(input.scanId);
      const baseline: Baseline = {
        baselineId: `baseline:${input.scanId}`,
        scanId: input.scanId,
        gameProfile: job.gameProfile,
        profileSchemaVersion: GAME_PROFILE_REGISTRY_VERSION,
        ruleSetVersion: GAME_RULE_SET_VERSION,
        collectorVersions: { scanner: job.scannerVersion },
        coverageLimitations: coverage
          .filter((record) => record.status !== "COMPLETE")
          .map((record) => `${record.sourceId}: ${record.failureReason ?? record.status}`),
        status: "ACTIVE",
        createdAt: input.now,
        retiredAt: null,
        entryCount: entries.length,
      };
      await persistence.saveBaseline(baseline, entries);
      return baseline;
    },

    async retireBaseline(baselineId, now) {
      const baseline = await persistence.getBaseline(baselineId);
      if (baseline === null) {
        throw new AppError(
          BASELINE_SERVICE_ERRORS.BASELINE_NOT_FOUND,
          404,
          `Baseline "${baselineId}" does not exist.`,
        );
      }
      await persistence.retireBaseline(baselineId, now);
    },

    async compareWithBaseline(input) {
      const baseline =
        input.baselineId === null || input.baselineId === undefined
          ? await persistence.getActiveBaseline()
          : await persistence.getBaseline(input.baselineId);
      if (baseline === null) return null;
      const job = await persistence.getJob(input.scanId);
      if (job === null) {
        throw new AppError(
          BASELINE_SERVICE_ERRORS.SCAN_NOT_FOUND,
          404,
          `Scan "${input.scanId}" does not exist.`,
        );
      }
      const coverage = await persistence.listEvidenceCoverage(input.scanId);
      const missingSources = coverage
        .filter((record) => record.status !== "COMPLETE")
        .map((record) => record.sourceId);
      const comparisonInputs: ComparisonInputs = {
        baselineId: baseline.baselineId,
        baselineScanId: baseline.scanId,
        scanId: input.scanId,
        gameProfile: job.gameProfile,
        baselineProfile: baseline.gameProfile,
        baselineRuleSetVersion: baseline.ruleSetVersion,
        currentRuleSetVersion: GAME_RULE_SET_VERSION,
        baselineEntries: await persistence.listBaselineEntries(baseline.baselineId),
        currentEntries: await collectEntries(input.scanId),
        collectedSources: coverage
          .filter((record) => record.status === "COMPLETE")
          .map((record) => record.sourceId),
        missingSources,
        createdAt: input.now,
      };
      const { changes, compatible, compatibilityReason } =
        compareBaselineEntries(comparisonInputs);
      const comparison: BaselineComparison = {
        comparisonId: `comparison:${baseline.baselineId}:${input.scanId}`,
        baselineId: baseline.baselineId,
        baselineScanId: baseline.scanId,
        scanId: input.scanId,
        gameProfile: job.gameProfile,
        compatible,
        compatibilityReason,
        createdAt: input.now,
        changes,
        summary: summarizeBaselineChanges(changes),
        limitations: [
          "A difference from the baseline is an observation, never evidence of cheating or tampering.",
          "The baseline holds comparison attributes only; no file content is stored.",
          ...(missingSources.length > 0
            ? [`Not every source was collected in this scan: ${missingSources.join(", ")}.`]
            : []),
        ],
      };
      await persistence.saveBaselineComparison(comparison);
      return comparison;
    },
  };
}

export { parseBaselineContract };
