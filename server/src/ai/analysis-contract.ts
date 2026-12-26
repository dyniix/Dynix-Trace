import { z } from "zod";
import { FINDING_SEVERITIES, FINDING_STATUSES, PLATFORMS } from "../domain.ts";
import { AppError } from "../errors.ts";

export const scanContextFindingSchema = z.object({
  findingId: z.string().min(1).max(64),
  title: z.string().min(1).max(300),
  category: z.string().min(1).max(64),
  severity: z.enum(FINDING_SEVERITIES),
  status: z.enum(FINDING_STATUSES),
  observedFacts: z.array(z.string().min(1).max(1000)),
  evidenceReferences: z.array(z.string().min(1).max(300)),
});

export const scanContextSchema = z.object({
  scanId: z.string().min(1).max(64),
  platform: z.enum(PLATFORMS),
  game: z.string().min(1).max(120),
  checksCompleted: z.array(z.string().min(1).max(300)),
  findings: z.array(scanContextFindingSchema),
  limitations: z.array(z.string().min(1).max(1000)),
});

export const aiAnalysisFindingSchema = z.object({
  findingId: z.string().min(1).max(64),
  assessment: z.string().min(1).max(2000),
  confidence: z.number().min(0).max(1),
  notes: z.string().max(2000).optional(),
});

export const aiAnalysisResultSchema = z.object({
  summary: z.string().min(1).max(6000),
  findings: z.array(aiAnalysisFindingSchema),
  evidenceReferences: z.array(z.string().min(1).max(300)),
  confidence: z.number().min(0).max(1),
  alternativeExplanations: z.array(z.string().min(1).max(2000)),
  limitations: z.array(z.string().min(1).max(2000)),
  recommendedChecks: z.array(z.string().min(1).max(1000)),
});

export type ScanContextFinding = z.infer<typeof scanContextFindingSchema>;
export type ScanContext = z.infer<typeof scanContextSchema>;
export type AIAnalysisFinding = z.infer<typeof aiAnalysisFindingSchema>;
export type AIAnalysisResult = z.infer<typeof aiAnalysisResultSchema>;

function issuesOf(error: z.ZodError): unknown {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export function parseScanContext(input: unknown): ScanContext {
  const parsed = scanContextSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_SCAN_CONTEXT",
      400,
      "Scan context does not match the expected shape.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseAiAnalysisResult(input: unknown): AIAnalysisResult {
  const parsed = aiAnalysisResultSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_AI_RESPONSE",
      502,
      "AI analysis response does not match the expected shape.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

/* ------------------------------------------------------------------ *
 * Phase 2D.1 — evidence-to-AI analysis contract
 * ------------------------------------------------------------------ */

/**
 * Version of the evidence payload that is sent to the model. Bumping it
 * invalidates cached/persisted analyses that were produced from a different
 * evidence shape.
 */
export const ANALYSIS_EVIDENCE_SCHEMA_VERSION = 1;

export const AI_ANALYSIS_TYPES = ["evidence-summary", "finding-review", "finding-analysis"] as const;
export type AiAnalysisType = (typeof AI_ANALYSIS_TYPES)[number];

/** One deterministic observation handed to the model. Untrusted by design. */
export const aiEvidenceRecordSchema = z.object({
  evidenceId: z.string().min(1).max(200),
  category: z.string().min(1).max(64),
  label: z.string().min(1).max(300),
  facts: z.array(z.string().min(1).max(1000)).max(20),
});
export type AiEvidenceRecord = z.infer<typeof aiEvidenceRecordSchema>;

/** What the selection layer included, and what it left out on purpose. */
export const aiEvidenceCoverageSchema = z.object({
  includedCategories: z.array(z.string().min(1).max(64)).max(30),
  omittedCategories: z.array(z.string().min(1).max(64)).max(30),
  includedEvidenceCount: z.number().int().min(0).max(100000),
  omittedEvidenceCount: z.number().int().min(0).max(100000),
  notes: z.array(z.string().min(1).max(1000)).max(20),
});
export type AiEvidenceCoverage = z.infer<typeof aiEvidenceCoverageSchema>;

export const aiAnalysisRequestSchema = z.object({
  analysisType: z.enum(AI_ANALYSIS_TYPES),
  scanId: z.string().min(1).max(64),
  evidenceSchemaVersion: z.number().int().min(1).max(1000),
  promptVersion: z.number().int().min(1).max(100000),
  scanStatus: z.string().min(1).max(40),
  evidence: z.array(aiEvidenceRecordSchema).max(2000),
  coverage: aiEvidenceCoverageSchema,
  findings: z
    .array(
      z.object({
        findingId: z.string().min(1).max(120),
        title: z.string().min(1).max(300),
        severity: z.string().min(1).max(40),
        status: z.string().min(1).max(40),
        summary: z.string().min(1).max(1000),
        evidenceIds: z.array(z.string().min(1).max(200)).max(50),
        alternativeExplanations: z.array(z.string().min(1).max(1000)).max(20),
        limitations: z.array(z.string().min(1).max(1000)).max(20),
      }),
    )
    .max(200),
  limitations: z.array(z.string().min(1).max(1000)).max(50),
  /**
   * Trusted, deterministic guidance for the analysis (Phase 2D.2). It is
   * instruction, never collected evidence.
   */
  guidance: z.array(z.string().min(1).max(2000)).max(30).optional(),
  /**
   * Phase 3C — the validated game profile of the scan and what it can
   * actually check. Assembled from the persisted scan and the versioned
   * profile registry; never inferred.
   */
  gameContext: z
    .object({
      profile: z.string().min(1).max(64).nullable(),
      displayName: z.string().min(1).max(120),
      category: z.string().min(1).max(40).nullable(),
      environment: z.string().min(1).max(1000),
      ruleSetVersion: z.string().min(1).max(40),
      applicableRuleIds: z.array(z.string().min(1).max(80)).max(50),
      notImplementedRuleIds: z.array(z.string().min(1).max(80)).max(50),
      implementedCapabilities: z.array(
        z.object({
          id: z.string().min(1).max(80),
          label: z.string().min(1).max(200),
          detail: z.string().min(1).max(1000),
        }),
      ),
      unavailableCapabilities: z.array(
        z.object({
          id: z.string().min(1).max(80),
          label: z.string().min(1).max(200),
          status: z.enum(["COMPLETE", "PARTIAL", "NOT_IMPLEMENTED", "UNSUPPORTED", "UNAVAILABLE", "PERMISSION_DENIED", "FAILED", "SKIPPED"]),
          reason: z.string().min(1).max(1000).nullable(),
        }),
      ),
      falsePositiveConsiderations: z.array(z.string().min(1).max(1000)).max(30),
      unsupportedDetectionCategories: z.array(z.string().min(1).max(1000)).max(30),
      notInspectedStatement: z.string().min(1).max(1000),
    })
    .optional(),
});
export type AiAnalysisRequest = z.infer<typeof aiAnalysisRequestSchema>;

export const aiScanAnalysisResultSchema = z.object({
  advisory: z.literal(true),
  summary: z.string().min(1).max(6000),
  observations: z
    .array(
      z.object({
        statement: z.string().min(1).max(2000),
        evidenceIds: z.array(z.string().min(1).max(200)).max(50),
      }),
    )
    .max(50),
  possibleExplanations: z.array(z.string().min(1).max(2000)).max(30),
  uncertainties: z.array(z.string().min(1).max(2000)).max(30),
  evidenceIds: z.array(z.string().min(1).max(200)).max(200),
  nextSteps: z.array(z.string().min(1).max(1000)).max(20),
  limitations: z.array(z.string().min(1).max(2000)).max(30),
  confidence: z.enum(["LOW", "MEDIUM", "HIGH"]),
});
export type AiScanAnalysisResult = z.infer<typeof aiScanAnalysisResultSchema>;

export function parseAiAnalysisRequest(input: unknown): AiAnalysisRequest {
  const parsed = aiAnalysisRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_AI_REQUEST",
      500,
      "AI analysis request does not match the expected shape.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

export function parseAiScanAnalysisResult(input: unknown): AiScanAnalysisResult {
  const parsed = aiScanAnalysisResultSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_AI_RESPONSE",
      502,
      "AI analysis response does not match the expected shape.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}

/* ------------------------------------------------------------------ *
 * Phase 2D.2 — evidence-grounded finding analysis
 * ------------------------------------------------------------------ */

/**
 * Interpretation certainty is deliberately separate from the deterministic
 * finding severity, the evidence quality and the classification status. A
 * HIGH certainty that a hash differs never implies a HIGH certainty that the
 * difference is malicious.
 */
export const AI_INTERPRETATION_CERTAINTY = [
  "LOW",
  "MODERATE",
  "HIGH",
  "INSUFFICIENT_EVIDENCE",
] as const;
export type AiInterpretationCertainty = (typeof AI_INTERPRETATION_CERTAINTY)[number];

/**
 * The four categories the model must keep apart. FACT is a scanner
 * observation, CLASSIFICATION is the deterministic result, INTERPRETATION is
 * the AI's reasoning and QUESTION is what the scanner does not know.
 */
export const AI_ANALYSIS_STATEMENT_KINDS = [
  "FACT",
  "CLASSIFICATION",
  "INTERPRETATION",
  "QUESTION",
] as const;
export type AiAnalysisStatementKind = (typeof AI_ANALYSIS_STATEMENT_KINDS)[number];

export const aiAnalysisStatementSchema = z.object({
  kind: z.enum(AI_ANALYSIS_STATEMENT_KINDS),
  statement: z.string().min(1).max(2000),
  evidenceIds: z.array(z.string().min(1).max(200)).max(50),
  findingId: z.string().min(1).max(120).nullable().optional(),
  generalAdvice: z.boolean().optional(),
});
export type AiAnalysisStatement = z.infer<typeof aiAnalysisStatementSchema>;

export const aiNextStepSchema = z.object({
  action: z.string().min(1).max(1000),
  resolves: z.string().min(1).max(1000),
});
export type AiNextStep = z.infer<typeof aiNextStepSchema>;

export const aiDisagreementSchema = z.object({
  findingId: z.string().min(1).max(120),
  aiStatement: z.string().min(1).max(1000),
});
export type AiDisagreement = z.infer<typeof aiDisagreementSchema>;

export const aiFindingAnalysisResultSchema = z.object({
  advisory: z.literal(true),
  summary: z.string().min(1).max(6000),
  interpretationCertainty: z.enum(AI_INTERPRETATION_CERTAINTY),
  /**
   * Phase 3C — the profile the analysis was produced for. It must match the
   * scanned profile; a mismatch is rejected by the backend.
   */
  gameProfile: z.string().min(1).max(64).nullable().optional(),
  /** Legitimate explanations the analyst should keep in mind. */
  potentialFalsePositives: z.array(z.string().min(1).max(2000)).max(20).optional(),
  statements: z.array(aiAnalysisStatementSchema).max(60),
  possibleExplanations: z.array(z.string().min(1).max(2000)).max(20),
  alternativeLegitimateExplanations: z.array(z.string().min(1).max(2000)).max(20),
  uncertainties: z.array(z.string().min(1).max(2000)).max(20),
  missingInformation: z.array(z.string().min(1).max(2000)).max(20),
  evidenceIds: z.array(z.string().min(1).max(200)).max(200),
  findingIds: z.array(z.string().min(1).max(120)).max(100),
  nextSteps: z.array(aiNextStepSchema).max(20),
  coverageLimitations: z.array(z.string().min(1).max(2000)).max(30),
  disagreements: z.array(aiDisagreementSchema).max(20),
});
export type AiFindingAnalysisResult = z.infer<typeof aiFindingAnalysisResultSchema>;

export function parseAiFindingAnalysisResult(input: unknown): AiFindingAnalysisResult {
  const parsed = aiFindingAnalysisResultSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_AI_RESPONSE",
      502,
      "AI finding analysis response does not match the expected shape.",
      issuesOf(parsed.error),
    );
  }
  return parsed.data;
}
