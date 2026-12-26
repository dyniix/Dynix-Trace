import { z } from "zod";
import { AppError } from "../../errors.ts";
import type { ScanPersistencePort } from "../ports.ts";
import type {
  HistoryChange,
  HistoryComparison,
  ScanModuleStatusRecord,
} from "../contracts.ts";
import { SCAN_GAME_CATEGORIES, SCAN_GAME_PROFILES } from "../contracts.ts";
import { gameCoverage } from "./game-rule-registry.ts";
import { explainFinding } from "./finding-explanation.ts";

/**
 * Phase 2D.3 — the investigation report.
 *
 * The report is built from persisted scanner state only. Every factual
 * statement is derived from evidence, module status, deterministic findings or
 * a validated AI analysis; the builder never invents an identifier.
 */

export const INVESTIGATION_REPORT_SCHEMA_VERSION = 1;

const evidenceIdSchema = z.string().min(1).max(200);
const limitationSchema = z.string().min(1).max(1000);

export const investigationReportSchema = z
  .object({
    reportId: z.string().min(1).max(160),
    scanId: z.string().min(1).max(64),
    reportSchemaVersion: z.number().int().min(1).max(1000),
    /**
     * Phase 3A: the validated game profile of the scan, or null when the
     * profile is unknown (a historical scan). It is never guessed.
     */
    gameProfile: z.enum(SCAN_GAME_PROFILES).nullable(),
    /**
     * Phase 3B — the game-specific coverage of the scan: which capabilities
     * exist, which are not implemented and which are blocked. It is coverage
     * information, never a detection result.
     */
    gameCoverage: z.object({
      displayName: z.string().min(1).max(120),
      category: z.enum(SCAN_GAME_CATEGORIES).nullable(),
      environment: z.string().min(1).max(1000),
      ruleSetVersion: z.string().min(1).max(40),
      applicableRuleIds: z.array(z.string().min(1).max(80)).max(50),
      notImplementedRuleIds: z.array(z.string().min(1).max(80)).max(50),
      capabilities: z.array(
        z.object({
          id: z.string().min(1).max(80),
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
          detail: z.string().min(1).max(1000),
          reason: z.string().min(1).max(1000).nullable(),
        }),
      ),
      knownFalsePositiveRisks: z.array(z.string().min(1).max(1000)).max(30),
      unsupportedDetectionCategories: z.array(z.string().min(1).max(1000)).max(30),
    }),
    status: z.enum(["COMPLETE", "PARTIAL", "INCOMPLETE", "UNAVAILABLE"]),
    createdAt: z.string().min(1).max(40),
    scanStartedAt: z.string().min(1).max(40).nullable(),
    scanCompletedAt: z.string().min(1).max(40).nullable(),
    scanStatus: z.string().min(1).max(40),

    executiveSummary: z.object({
      summary: z.string().min(1).max(4000),
      completeness: z.enum(["COMPLETE", "PARTIAL", "INCOMPLETE", "UNAVAILABLE"]),
      majorLimitations: z.array(limitationSchema).max(50),
      aiAnalysisAvailable: z.boolean(),
      deterministicFindingCount: z.number().int().min(0).max(100000),
    }),

    scanCoverage: z.object({
      modulesAttempted: z.array(z.string().min(1).max(64)).max(50),
      modulesCompleted: z.array(z.string().min(1).max(64)).max(50),
      modulesPartiallyCompleted: z.array(z.string().min(1).max(64)).max(50),
      modulesSkipped: z.array(z.string().min(1).max(64)).max(50),
      modulesUnavailable: z.array(z.string().min(1).max(64)).max(50),
      modulesFailed: z.array(z.string().min(1).max(64)).max(50),
      modulesCancelled: z.array(z.string().min(1).max(64)).max(50),
      unavailableSources: z.array(limitationSchema).max(100),
      aiOmittedCategories: z.array(z.string().min(1).max(64)).max(50),
      aiOmittedEvidenceCount: z.number().int().min(0).max(100000),
    }),

    deterministicFindings: z.array(
      z.object({
        findingId: z.string().min(1).max(120),
        category: z.string().min(1).max(64),
        ruleId: z.string().min(1).max(80),
        ruleVersion: z.string().min(1).max(40).nullable(),
        gameProfile: z.string().min(1).max(64).nullable(),
        severity: z.string().min(1).max(40),
        classification: z.enum([
          "INFORMATIONAL_OBSERVATION",
          "CONFIGURATION_OR_INTEGRITY_ANOMALY",
          "SUSPICIOUS_EVIDENCE_REQUIRING_REVIEW",
          "STRONGLY_SUPPORTED_RULE_VIOLATION",
          "INCONCLUSIVE_OBSERVATION",
        ]),
        confidence: z.enum(["LOW", "MODERATE", "HIGH"]),
        confidenceBasis: z.string().min(1).max(500),
        title: z.string().min(1).max(300),
        summary: z.string().min(1).max(2000),
        explanation: z.object({
          observed: z.string().min(1).max(2000),
          rule: z.string().min(1).max(80),
          rationale: z.string().min(1).max(2000),
          evidence: z.array(z.string().min(1).max(200)).max(50),
          notConcluded: z.array(z.string().min(1).max(1000)).max(20),
          nextStep: z.string().min(1).max(1000),
        }),
        evidenceReferences: z.array(z.string().min(1).max(200)).max(50),
        observedAt: z.string().min(1).max(40).nullable(),
        alternativeExplanations: z.array(z.string().min(1).max(1000)).max(20),
        limitations: z.array(z.string().min(1).max(1000)).max(20),
        remediation: z.array(z.string().min(1).max(1000)).max(10),
      }),
    ),

    integrityAnalysis: z.object({
      baselineAvailable: z.boolean(),
      baselineStatus: z.string().min(1).max(64).nullable(),
      baselineReferenceCount: z.number().int().min(0).max(100000),
      verifiedMatches: z.number().int().min(0).max(100000),
      verifiedMismatches: z.number().int().min(0).max(100000),
      unverifiedFiles: z.number().int().min(0).max(100000),
      inconclusiveComparisons: z.number().int().min(0).max(100000),
      conflictingReferences: z.number().int().min(0).max(100000),
      limitations: z.array(limitationSchema).max(50),
    }),

    historicalChanges: z.object({
      previousScanId: z.string().min(1).max(64).nullable(),
      previousCompletedAt: z.string().min(1).max(40).nullable(),
      comparisonStatus: z.string().min(1).max(40),
      comparisonAvailable: z.boolean(),
      changes: z.array(
        z.object({
          changeId: z.string().min(1).max(200),
          category: z.string().min(1).max(64),
          domain: z.string().min(1).max(64),
          itemLabel: z.string().min(1).max(300),
          previousEvidenceId: z.string().min(1).max(200).nullable(),
          currentEvidenceId: z.string().min(1).max(200).nullable(),
          explanation: z.string().min(1).max(2000),
          alternativeExplanations: z.array(limitationSchema).max(20),
        }),
      ),
      changesNotEvaluated: z.array(limitationSchema).max(50),
      scopeDifferences: z.array(limitationSchema).max(50),
      missingHistoricalEvidence: z.array(limitationSchema).max(50),
    }),

    /**
     * Phase 4A — the per-source evidence coverage of the scan.
     */
    coverage: z.array(
      z.object({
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
        startedAt: z.string().min(1).max(40).nullable(),
        completedAt: z.string().min(1).max(40).nullable(),
        durationMs: z.number().int().min(0).max(86_400_000).nullable(),
        evidenceCount: z.number().int().min(0).max(1_000_000),
        failureReason: z.string().min(1).max(500).nullable(),
        limitations: z.array(z.string().min(1).max(500)).max(20),
        details: z.record(
          z.string().max(80),
          z.union([z.string().max(500), z.number(), z.boolean(), z.null()]),
        ),
      }),
    ),

    aiInterpretations: z.array(
      z.object({
        analysisId: z.string().min(1).max(160),
        analysisType: z.string().min(1).max(64),
        status: z.string().min(1).max(40),
        provider: z.string().min(1).max(64),
        model: z.string().min(1).max(120),
        promptVersion: z.number().int().min(1).max(100000),
        summary: z.string().min(1).max(4000),
        evidenceIds: z.array(evidenceIdSchema).max(200),
        observations: z.array(z.string().min(1).max(2000)).max(50),
        alternativeExplanations: z.array(limitationSchema).max(30),
        uncertainties: z.array(limitationSchema).max(30),
        nextSteps: z.array(z.string().min(1).max(1000)).max(30),
        advisory: z.literal(true),
      }),
    ),

    unresolvedQuestions: z.array(limitationSchema).max(100),

    methodology: z.object({
      collectionMethods: z.array(z.string().min(1).max(120)).max(50),
      gameProfileNote: z.string().min(1).max(1000),
      detectionCoverage: z.array(z.string().min(1).max(200)).max(50),
      unsupportedChecks: z.array(z.string().min(1).max(200)).max(50),
      evidenceSelectionLimitations: z.array(limitationSchema).max(50),
      aiProvider: z.string().min(1).max(64).nullable(),
      aiModel: z.string().min(1).max(120).nullable(),
      aiPromptVersion: z.number().int().min(1).max(100000).nullable(),
    }),

    finalSummary: z.object({
      established: z.array(z.string().min(1).max(1000)).max(50),
      uncertain: z.array(z.string().min(1).max(1000)).max(50),
      investigateNext: z.array(z.string().min(1).max(1000)).max(50),
    }),
  })
  .superRefine((report, ctx) => {
    if (report.aiInterpretations.some((analysis) => analysis.advisory !== true)) {
      ctx.addIssue({
        code: "custom",
        path: ["aiInterpretations"],
        message: "AI content must stay advisory.",
      });
    }
  });

export type InvestigationReport = z.infer<typeof investigationReportSchema>;

export function parseInvestigationReport(input: unknown): InvestigationReport {
  const parsed = investigationReportSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_INVESTIGATION_REPORT",
      500,
      "The investigation report does not match its schema.",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

/**
 * Phase 2E.3 — redaction for exported report text.
 *
 * The report is a document that leaves the machine, so personal profile
 * segments and credential-shaped arguments are removed while the rest of the
 * observation stays intact.
 */
export function redactReportText(value: string): string {
  return value
    .replace(/[A-Za-z]:\\Users\\[^\\\s"']+/gi, "%USERPROFILE%\\...")
    .replace(/%USERPROFILE%\\[^\s"']*/gi, "%USERPROFILE%\\...")
    .replace(
      /(--?(?:api[-_]?key|token|secret|password|passwd|authorization)\s*[= ]\s*)(\S+)/gi,
      "$1[redacted]",
    )
    .replace(/\bsk-[A-Za-z0-9_-]{12,}/g, "[redacted-api-key]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]{16,}/gi, "Bearer [redacted]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[redacted-email]");
}

function redactList(values: readonly string[]): string[] {
  return values.map((value) => redactReportText(value));
}

export type InvestigationReportOptions = {
  now?: () => string;
  analysisLimit?: number;
};

const MODULE_ORDER = [
  "process-inventory",
  "emulator-discovery",
  "emulator-file-integrity",
  "baseline-comparison",
  "security-posture",
  "startup-persistence",
  "historical-comparison",
] as const;

function sortModules(modules: readonly ScanModuleStatusRecord[]): ScanModuleStatusRecord[] {
  return [...modules].sort((left, right) => {
    const leftIndex = MODULE_ORDER.indexOf(left.module as never);
    const rightIndex = MODULE_ORDER.indexOf(right.module as never);
    if (leftIndex !== rightIndex) {
      return (leftIndex === -1 ? 99 : leftIndex) - (rightIndex === -1 ? 99 : rightIndex);
    }
    return left.module.localeCompare(right.module);
  });
}

function moduleNames(
  modules: readonly ScanModuleStatusRecord[],
  predicate: (module: ScanModuleStatusRecord) => boolean,
): string[] {
  return modules.filter(predicate).map((module) => module.module);
}

function changeEntry(change: HistoryChange) {
  return {
    changeId: change.changeId,
    category: change.category,
    domain: change.domain,
    itemLabel: change.itemLabel,
    previousEvidenceId: change.previousEvidenceId,
    currentEvidenceId: change.currentEvidenceId,
    explanation: change.explanation,
    alternativeExplanations: change.alternativeExplanations,
  };
}

/**
 * Builds the deterministic investigation report for one scan.
 *
 * The function is pure with respect to the database: it only reads persisted
 * state, and it never writes to the scanner tables.
 */
export async function buildInvestigationReport(
  persistence: ScanPersistencePort,
  scanId: string,
  options: InvestigationReportOptions = {},
): Promise<InvestigationReport> {
  const now = options.now ?? (() => new Date().toISOString());
  const job = await persistence.getJob(scanId);
  if (job === null) {
    throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${scanId}" does not exist.`);
  }

  const modules = sortModules(await persistence.listScanModuleStatuses(scanId));
  const findings = await persistence.listFindings(scanId);
  const assessments = await persistence.listIntegrityAssessments(scanId, {
    limit: 1000,
    offset: 0,
  });
  const baseline = await persistence.getBaselineState(scanId);
  const comparison: HistoryComparison | null = await persistence.getHistoryComparison(scanId);
  const changes = await persistence.listHistoryChanges(scanId, { limit: 500, offset: 0 });
  const analyses = await persistence.listScanAnalyses(scanId, {
    limit: options.analysisLimit ?? 20,
    offset: 0,
  });
  const coverageRecords = await persistence.listEvidenceCoverage(scanId);

  // Phase 2D.4 — a report may only reference evidence that actually exists.
  // The known evidence ids are collected from the persisted stores; anything
  // else (for example a stale or invented id from an older analysis) is
  // dropped instead of being presented as a real reference.
  const knownEvidenceIds = new Set<string>();
  for (const module of modules) {
    knownEvidenceIds.add(`module:${module.module}`);
  }
  for (const installation of await persistence.listEmulatorEvidence(scanId)) {
    knownEvidenceIds.add(installation.evidenceId);
  }
  for (const file of await persistence.listEmulatorFileEvidence(scanId, {
    limit: 1000,
    offset: 0,
  })) {
    knownEvidenceIds.add(file.evidenceId);
  }
  for (const observation of await persistence.listSecurityObservations(scanId, {
    limit: 1000,
    offset: 0,
  })) {
    knownEvidenceIds.add(observation.observationId);
  }
  for (const entry of await persistence.listStartupEntries(scanId, { limit: 1000, offset: 0 })) {
    knownEvidenceIds.add(entry.entryId);
  }
  for (const record of await persistence.listProcessEvidence(scanId, { limit: 1000, offset: 0 })) {
    knownEvidenceIds.add(record.evidenceId);
  }
  for (const change of changes) {
    knownEvidenceIds.add(change.changeId);
  }
  for (const finding of findings) {
    for (const reference of finding.evidenceReferences) {
      knownEvidenceIds.add(reference.refId);
    }
  }

  const completed = moduleNames(modules, (module) => module.status === "COMPLETED");
  const partial = moduleNames(modules, (module) => module.status === "PARTIAL");
  const skipped = moduleNames(modules, (module) => module.status === "SKIPPED");
  const unavailable = moduleNames(modules, (module) => module.status === "UNAVAILABLE");
  const failed = moduleNames(modules, (module) => module.status === "FAILED");
  const cancelled = moduleNames(modules, (module) => module.status === "CANCELLED");

  const unavailableSources = modules
    .filter(
      (module) =>
        module.status === "PARTIAL" ||
        module.status === "UNAVAILABLE" ||
        module.status === "SKIPPED" ||
        module.status === "FAILED",
    )
    .map((module) => module.skippedReason ?? `${module.module}: ${module.status}`);

  const majorLimitations = [
    ...job.limitations,
    ...modules
      .filter((module) => module.status !== "COMPLETED")
      .map((module) => `${module.module}: ${module.status}`),
  ].slice(0, 50);

  const completeness: InvestigationReport["executiveSummary"]["completeness"] =
    failed.length > 0 || cancelled.length > 0
      ? "INCOMPLETE"
      : partial.length > 0 || skipped.length > 0 || unavailable.length > 0
        ? "PARTIAL"
        : completed.length > 0
          ? "COMPLETE"
          : "UNAVAILABLE";

  const deterministicFindingCount = findings.length;
  const executiveSummaryText =
    deterministicFindingCount === 0
      ? `The scan completed with no deterministic findings. ${completed.length} of ${modules.length} recorded modules completed successfully. This is not proof that the system is clean: ${majorLimitations.length} limitation(s) were recorded.`
      : `The scan produced ${deterministicFindingCount} deterministic finding(s). ${completed.length} of ${modules.length} recorded modules completed successfully and ${majorLimitations.length} limitation(s) were recorded.`;

  const aiInterpretations = analyses
    .filter((analysis) => analysis.status === "COMPLETED" && analysis.result !== null)
    .map((analysis) => {
      const result = analysis.result as {
        summary: string;
        observations?: { statement: string }[];
        possibleExplanations?: string[];
        alternativeLegitimateExplanations?: string[];
        uncertainties?: string[];
        missingInformation?: string[];
        nextSteps?: { action: string }[] | string[];
      };
      const nextSteps = Array.isArray(result.nextSteps)
        ? result.nextSteps.map((step) => (typeof step === "string" ? step : step.action))
        : [];
      return {
        analysisId: analysis.analysisId,
        analysisType: analysis.analysisType,
        status: analysis.status,
        provider: analysis.provider,
        model: analysis.model,
        promptVersion: analysis.promptVersion,
        summary: redactReportText(result.summary),
        evidenceIds: analysis.evidenceIds.filter((id) => knownEvidenceIds.has(id)),
        observations: (result.observations ?? []).map((observation) =>
          redactReportText(observation.statement),
        ),
        alternativeExplanations: redactList([
          ...(result.alternativeLegitimateExplanations ?? []),
          ...(result.possibleExplanations ?? []),
        ]),
        uncertainties: redactList([
          ...(result.uncertainties ?? []),
          ...(result.missingInformation ?? []),
        ]),
        nextSteps: nextSteps.map((step) => redactReportText(step)),
        advisory: true as const,
      };
    });

  const aiOmittedCategories: string[] = [];
  let aiOmittedEvidenceCount = 0;

  const established: string[] = [];
  if (completed.length > 0) {
    established.push(`${completed.length} scan module(s) completed successfully.`);
  }
  if (baseline !== null && baseline.status === "VERIFIED_AVAILABLE") {
    established.push(
      `${baseline.verifiedEntries} verified baseline reference(s) were available for comparison.`,
    );
  }
  if (deterministicFindingCount > 0) {
    established.push(`${deterministicFindingCount} deterministic finding(s) were recorded.`);
  }
  if (comparison !== null && comparison.status !== "NO_HISTORY") {
    established.push(
      `The scan was compared with ${comparison.previousScanId ?? "a previous scan"} (${comparison.status}).`,
    );
  }

  const uncertain: string[] = [
    ...modules
      .filter((module) => module.status !== "COMPLETED")
      .map((module) => `${module.module}: ${module.status}`),
    ...(baseline === null || baseline.status !== "VERIFIED_AVAILABLE"
      ? ["No verified baseline reference was available for file comparison."]
      : []),
    ...(comparison === null
      ? ["No historical comparison was recorded for this scan."]
      : comparison.status === "NO_HISTORY"
        ? ["This was the first completed scan, so nothing could be compared."]
        : []),
  ].slice(0, 50);

  const investigateNext: string[] = [
    ...aiInterpretations.flatMap((analysis) => analysis.nextSteps),
    ...modules
      .filter((module) => module.status === "SKIPPED" || module.status === "UNAVAILABLE")
      .map(
        (module) =>
          `Repeat the ${module.module} check in an environment where it can run: ${
            module.skippedReason ?? module.status
          }.`,
      ),
  ].slice(0, 50);

  const report = {
    reportId: `report:${scanId}:v${INVESTIGATION_REPORT_SCHEMA_VERSION}`,
    scanId,
    reportSchemaVersion: INVESTIGATION_REPORT_SCHEMA_VERSION,
    gameProfile: job.gameProfile,
    gameCoverage: gameCoverage(job.gameProfile),
    coverage: coverageRecords.map((record) => ({
      sourceId: record.sourceId,
      label: record.label,
      status: record.status,
      required: record.required,
      startedAt: record.startedAt,
      completedAt: record.completedAt,
      durationMs: record.durationMs,
      evidenceCount: record.evidenceCount,
      failureReason: record.failureReason,
      limitations: record.limitations,
      details: record.details,
    })),
    status:
      completeness === "COMPLETE"
        ? ("COMPLETE" as const)
        : completeness === "PARTIAL"
          ? ("PARTIAL" as const)
          : completeness === "INCOMPLETE"
            ? ("INCOMPLETE" as const)
            : ("UNAVAILABLE" as const),
    createdAt: now(),
    scanStartedAt: job.startedAt,
    scanCompletedAt: job.completedAt,
    scanStatus: job.status,

    executiveSummary: {
      summary: redactReportText(executiveSummaryText),
      completeness,
      majorLimitations: redactList(majorLimitations),
      aiAnalysisAvailable: aiInterpretations.length > 0,
      deterministicFindingCount,
    },

    scanCoverage: {
      modulesAttempted: modules.map((module) => module.module),
      modulesCompleted: completed,
      modulesPartiallyCompleted: partial,
      modulesSkipped: skipped,
      modulesUnavailable: unavailable,
      modulesFailed: failed,
      modulesCancelled: cancelled,
      unavailableSources: redactList(unavailableSources),
      aiOmittedCategories,
      aiOmittedEvidenceCount,
    },

    deterministicFindings: findings.map((finding) => {
      const explained = explainFinding(finding);
      return {
        findingId: finding.findingId,
        category: finding.category,
        ruleId: finding.ruleId,
        ruleVersion: finding.ruleSetVersion ?? null,
        gameProfile: finding.gameProfile ?? null,
        severity: finding.severity,
        classification: explained.classification,
        confidence: explained.confidence,
        confidenceBasis: explained.confidenceBasis,
        title: redactReportText(finding.title),
        summary: redactReportText(finding.description),
        explanation: {
          ...explained.explanation,
          observed: redactReportText(explained.explanation.observed),
          rationale: redactReportText(explained.explanation.rationale),
        },
        evidenceReferences: finding.evidenceReferences.map((reference) => reference.refId),
        observedAt: finding.createdAt,
        alternativeExplanations: redactList(finding.alternativeExplanations),
        limitations: redactList(finding.limitations),
        remediation: redactList(explained.remediation),
      };
    }),

    integrityAnalysis: {
      baselineAvailable: baseline !== null && baseline.status === "VERIFIED_AVAILABLE",
      baselineStatus: baseline?.status ?? null,
      baselineReferenceCount: baseline?.totalEntries ?? 0,
      verifiedMatches: assessments.filter(
        (assessment) => assessment.classification === "INTEGRITY_MATCH",
      ).length,
      verifiedMismatches: assessments.filter(
        (assessment) => assessment.classification === "INTEGRITY_MISMATCH",
      ).length,
      unverifiedFiles: assessments.filter(
        (assessment) => assessment.classification === "UNVERIFIED_FILE",
      ).length,
      inconclusiveComparisons: assessments.filter(
        (assessment) => assessment.comparisonStatus === "INCOMPLETE",
      ).length,
      conflictingReferences: assessments.filter(
        (assessment) => assessment.comparisonStatus === "CONFLICT",
      ).length,
      limitations: baseline?.limitations ?? [],
    },

    historicalChanges: {
      previousScanId: comparison?.previousScanId ?? null,
      previousCompletedAt: comparison?.previousCompletedAt ?? null,
      comparisonStatus: comparison?.status ?? "UNAVAILABLE",
      comparisonAvailable: comparison !== null,
      changes: changes
        .map(changeEntry)
        .map((change) => ({
          ...change,
          // The previous evidence id belongs to the *previous* scan, so it is
          // kept as recorded by the comparison; the current evidence id must
          // exist in this scan.
          currentEvidenceId:
            change.currentEvidenceId === null ||
            knownEvidenceIds.has(change.currentEvidenceId)
              ? change.currentEvidenceId
              : null,
        })),
      changesNotEvaluated: comparison === null
        ? ["No historical comparison was recorded for this scan."]
        : comparison.limitations.filter((limitation) =>
            /not asserted|not evaluated|suppressed|cap/i.test(limitation),
          ),
      scopeDifferences: modules
        .filter((module) => module.module === "historical-comparison")
        .flatMap((module) => module.limitations),
      missingHistoricalEvidence:
        comparison === null
          ? ["No previous completed scan is available for this scan."]
          : [],
    },

    aiInterpretations,

    unresolvedQuestions: redactList([
      ...modules
        .filter((module) => module.status !== "COMPLETED")
        .map(
          (module) =>
            `Which checks were affected by ${module.module} (${module.status})? ${
              module.skippedReason ?? ""
            }`.trim(),
        ),
      ...(baseline === null || baseline.status !== "VERIFIED_AVAILABLE"
        ? ["How does the installed build compare to a trusted reference? No verified baseline was available."]
        : []),
      ...aiInterpretations.flatMap((analysis) => analysis.uncertainties),
    ].slice(0, 100)),

    methodology: {
      collectionMethods: [
        "Read-only Windows process inventory with Authenticode and SHA-256 metadata.",
        "Read-only uninstall-registry and install-location emulator discovery.",
        "Read-only, root-confined emulator file hashing and signature verification.",
        "Deterministic, version-aware trusted-baseline comparison.",
        "Read-only Defender and Security Center posture and exclusion observations.",
        "Read-only Run/RunOnce, Startup-folder and bounded scheduled-task metadata.",
        "Deterministic comparison with the newest compatible completed scan.",
      ],
      // Phase 3A: the profile identifies the requested target, but the
      // collectors and the deterministic rules are still Windows-wide. The
      // report must say so instead of implying game-specific detection.
      gameProfileNote:
        job.gameProfile === null
          ? "The game profile of this scan is unknown (it was created before profiles were recorded). The scanner itself is game-agnostic."
          : `This scan was requested for the "${job.gameProfile}" profile. The collected evidence and the deterministic rules are still game-agnostic Windows-wide checks: no game-specific collector or detection rule is implemented yet.`,
      detectionCoverage: findings.map((finding) => `${finding.ruleId} (${finding.category})`),
      unsupportedChecks: modules
        .filter((module) => module.status === "SKIPPED" || module.status === "UNAVAILABLE")
        .map((module) => `${module.module}: ${module.skippedReason ?? module.status}`),
      evidenceSelectionLimitations: aiInterpretations.length > 0
        ? [
            "The AI analysis saw a bounded, relevance-selected subset of the scan evidence; the omitted count is reported with the analysis.",
          ]
        : ["No AI analysis was requested for this scan, so no evidence subset was sent to a model."],
      aiProvider: aiInterpretations[0]?.provider ?? null,
      aiModel: aiInterpretations[0]?.model ?? null,
      aiPromptVersion: aiInterpretations[0]?.promptVersion ?? null,
    },

    finalSummary: {
      established: redactList(established),
      uncertain: redactList(uncertain),
      investigateNext: redactList(investigateNext),
    },
  };

  return parseInvestigationReport(report);
}
