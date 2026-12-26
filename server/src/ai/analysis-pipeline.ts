import { randomBytes } from "node:crypto";
import { AppError } from "../errors.ts";
import type { ScanPersistencePort } from "../scanner/ports.ts";
import { sendProviderChat, type AiProviderId, type AiRetryDeps } from "./adapters.ts";
import {
  AI_ANALYSIS_TYPES,
  parseAiAnalysisRequest,
  parseAiFindingAnalysisResult,
  parseAiScanAnalysisResult,
  type AiAnalysisRequest,
  type AiAnalysisType,
  type AiFindingAnalysisResult,
  type AiScanAnalysisResult,
} from "./analysis-contract.ts";
import { buildAnalysisRequest, buildFindingAnalysisRequest } from "./evidence-context.ts";
import { buildAiGameContext } from "./game-context.ts";
import { loadPrompt } from "./prompts.ts";
import type { AiConfigService, AiConfigMetadata } from "./service.ts";

export const EVIDENCE_ANALYSIS_PROMPT_ID = "evidence-analysis";
export const FINDING_ANALYSIS_PROMPT_ID = "finding-analysis";

/**
 * Phase 3C — the request-size budget.
 *
 * The provider rejects an oversized request (HTTP 413). The pipeline measures
 * the serialized request and shrinks the *evidence selection* deterministically
 * until it fits, reporting the omission instead of failing the analysis.
 */
export const MAX_ANALYSIS_REQUEST_CHARS = 15_000;
const EVIDENCE_BUDGETS: { maxCharacters: number; maxRecords: number }[] = [
  { maxCharacters: 6_000, maxRecords: 60 },
  { maxCharacters: 4_000, maxRecords: 40 },
  { maxCharacters: 2_500, maxRecords: 25 },
  { maxCharacters: 1_500, maxRecords: 15 },
  { maxCharacters: 800, maxRecords: 10 },
];

export type AnalysisRecord = {
  analysisId: string;
  scanId: string;
  analysisType: string;
  provider: string;
  model: string;
  promptVersion: number;
  schemaVersion: number;
  evidenceIds: string[];
  status: "COMPLETED" | "FAILED";
  result: AiScanAnalysisResult | AiFindingAnalysisResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type ScanAnalysisPipelineOptions = {
  persistence: ScanPersistencePort;
  aiConfig: AiConfigService;
  fetchImpl?: typeof fetch;
  retryDeps?: AiRetryDeps;
  now?: () => string;
};

export type ScanAnalysisPipeline = {
  analyzeScan(input: {
    scanId: string;
    analysisType?: string;
  }): Promise<AnalysisRecord>;
  /** Phase 2D.4: cancels a running analysis for a scan. */
  cancelAnalysis(input: { scanId: string; analysisType?: string }): boolean;
  listAnalyses(input: { scanId: string; limit: number; offset: number }): Promise<AnalysisRecord[]>;
};

function isAnalysisType(value: string): value is AiAnalysisType {
  return (AI_ANALYSIS_TYPES as readonly string[]).includes(value);
}

/**
 * The serialized size of the request that is sent to the provider.
 */
function serializedRequestSize(request: AiAnalysisRequest, promptContent: string): number {
  return (
    promptContent.length +
    JSON.stringify({
      analysisType: request.analysisType,
      scanId: request.scanId,
      scanStatus: request.scanStatus,
      evidenceSchemaVersion: request.evidenceSchemaVersion,
      coverage: request.coverage,
      gameContext: request.gameContext ?? null,
      deterministicFindings: request.findings,
      trustedGuidance: request.guidance ?? [],
      limitations: request.limitations,
      evidence: request.evidence,
    }).length
  );
}

/**
 * Computes the closing brackets that are still open at the end of a fragment.
 */
function openClosers(fragment: string): string {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (const character of fragment) {
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "{" || character === "[") {
      stack.push(character === "{" ? "}" : "]");
      continue;
    }
    if (character === "}" || character === "]") {
      stack.pop();
    }
  }
  return stack.reverse().join("");
}

/**
 * Conservative repair for a response the provider cut off at the token
 * limit. Only the *complete* prefix of the model answer is kept; nothing is
 * invented, completed or guessed. The caller is told that a repair happened.
 */
export function repairTruncatedJson(text: string): { value: unknown; truncated: boolean } | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let inString = false;
  let escaped = false;
  let lastComplete = -1;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "}" || character === "]") {
      lastComplete = index;
    }
  }
  if (lastComplete === -1) return null;
  const cut = text.slice(start, lastComplete + 1);
  try {
    return { value: JSON.parse(cut + openClosers(cut)), truncated: true };
  } catch {
    return null;
  }
}

/**
 * Extracts a JSON object from a model reply. Models sometimes wrap JSON in a
 * code fence or add a short preamble; both are tolerated, but the result is
 * always validated against the contract afterwards.
 */
export function parseModelJson(reply: string): unknown {
  const parsed = parseModelJsonDetailed(reply);
  if (parsed === null) {
    throw new AppError("INVALID_AI_RESPONSE", 502, "The AI response was not valid JSON.");
  }
  return parsed.value;
}

export function parseModelJsonDetailed(
  reply: string,
): { value: unknown; truncated: boolean } | null {
  const trimmed = reply.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return { value: JSON.parse(candidate.slice(start, end + 1)), truncated: false };
    } catch {
      // Fall through to the conservative truncation repair below.
    }
  }
  return repairTruncatedJson(candidate);
}

/**
 * Drops evidence references the model invented. A hallucinated ID must never
 * survive into the stored result; the dropped references are reported as an
 * uncertainty instead.
 */
export function enforceEvidenceReferences(
  result: AiScanAnalysisResult,
  allowed: ReadonlySet<string>,
): { result: AiScanAnalysisResult; dropped: string[] } {
  const dropped = new Set<string>();
  const keep = (ids: string[]): string[] => {
    const kept: string[] = [];
    for (const id of ids) {
      if (allowed.has(id)) {
        kept.push(id);
      } else {
        dropped.add(id);
      }
    }
    return kept;
  };
  const observations = result.observations.map((observation) => ({
    statement: observation.statement,
    evidenceIds: keep(observation.evidenceIds),
  }));
  const droppedList = [...dropped];
  return {
    result: {
      ...result,
      observations,
      evidenceIds: keep(result.evidenceIds),
      uncertainties:
        droppedList.length === 0
          ? result.uncertainties
          : [
              ...result.uncertainties,
              `${droppedList.length} evidence reference(s) in the AI response did not match the supplied evidence and were removed.`,
            ],
    },
    dropped: droppedList,
  };
}

/**
 * Phase 2D.2 — reference filter for a finding analysis.
 *
 * Evidence IDs, finding IDs and disagreements are validated against what was
 * actually sent and against the persisted findings. Anything the model
 * invented is removed and reported; the deterministic findings themselves are
 * never touched.
 */
export function enforceFindingAnalysisReferences(
  result: AiFindingAnalysisResult,
  allowedEvidence: ReadonlySet<string>,
  allowedFindings: ReadonlySet<string> = new Set(),
): AiFindingAnalysisResult {
  const droppedEvidence = new Set<string>();
  const droppedFindings = new Set<string>();
  const keepEvidence = (ids: string[]): string[] => {
    const kept: string[] = [];
    for (const id of ids) {
      if (allowedEvidence.has(id)) {
        kept.push(id);
      } else {
        droppedEvidence.add(id);
      }
    }
    return kept;
  };
  const keepFindings = (ids: string[]): string[] => {
    const kept: string[] = [];
    for (const id of ids) {
      // Only a finding that actually exists for this scan may be cited. An
      // empty allow-list means the scan has no findings, so nothing is kept.
      if (allowedFindings.has(id)) {
        kept.push(id);
      } else {
        droppedFindings.add(id);
      }
    }
    return kept;
  };

  const statements = result.statements.map((statement) => ({
    ...statement,
    evidenceIds: keepEvidence(statement.evidenceIds),
    findingId:
      statement.findingId !== undefined &&
      statement.findingId !== null &&
      allowedFindings.has(statement.findingId)
        ? statement.findingId
        : null,
  }));

  const disagreements = result.disagreements.filter((disagreement) =>
    allowedFindings.size === 0 ? false : allowedFindings.has(disagreement.findingId),
  );
  const droppedDisagreements = result.disagreements.length - disagreements.length;

  const uncertainties = [...result.uncertainties];
  if (droppedEvidence.size > 0) {
    uncertainties.push(
      `${droppedEvidence.size} evidence reference(s) in the AI response did not match the supplied evidence and were removed.`,
    );
  }
  if (droppedFindings.size > 0) {
    uncertainties.push(
      `${droppedFindings.size} finding reference(s) in the AI response did not match a deterministic finding and were removed.`,
    );
  }
  if (droppedDisagreements > 0) {
    uncertainties.push(
      `${droppedDisagreements} disagreement report(s) referenced an unknown finding and were removed.`,
    );
  }

  return {
    ...result,
    statements,
    evidenceIds: keepEvidence(result.evidenceIds),
    findingIds: keepFindings(result.findingIds),
    disagreements,
    uncertainties,
  };
}

export function createScanAnalysisPipeline(
  options: ScanAnalysisPipelineOptions,
): ScanAnalysisPipeline {
  const { persistence, aiConfig } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date().toISOString());
  const inFlight = new Map<string, { promise: Promise<AnalysisRecord>; controller: AbortController }>();

  async function runAnalysis(
    scanId: string,
    analysisType: AiAnalysisType,
    controller: AbortController,
  ): Promise<AnalysisRecord> {
    const job = await persistence.getJob(scanId);
    if (job === null) {
      throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${scanId}" does not exist.`);
    }
    if (job.status === "RUNNING" || job.status === "QUEUED") {
      throw new AppError(
        "SCAN_NOT_COMPLETE",
        409,
        "The scan is still running. Analyse it after it reaches a terminal state.",
      );
    }
    if (job.status === "CANCELLED" || job.status === "FAILED") {
      throw new AppError(
        "SCAN_NOT_ANALYSABLE",
        409,
        `The scan ended as ${job.status}; there is no completed evidence to analyse.`,
      );
    }

    const isFindingAnalysis = analysisType === "finding-analysis";
    const prompt = loadPrompt(
      isFindingAnalysis ? FINDING_ANALYSIS_PROMPT_ID : EVIDENCE_ANALYSIS_PROMPT_ID,
    );
    // Phase 3C: the game context is built from the persisted scan and the
    // versioned profile registry — never inferred.
    const gameContext = buildAiGameContext(job.gameProfile);
    const buildRequest = async (budget: { maxCharacters: number; maxRecords: number }) =>
      parseAiAnalysisRequest(
        isFindingAnalysis
          ? {
              ...(await buildFindingAnalysisRequest(persistence, scanId, prompt.version, budget))
                .request,
              gameContext,
            }
          : {
              ...(await buildAnalysisRequest(
                persistence,
                scanId,
                analysisType,
                prompt.version,
                budget,
              )),
              gameContext,
            },
      );

    // Shrink the evidence deterministically until the request fits the budget.
    let request: AiAnalysisRequest = await buildRequest(EVIDENCE_BUDGETS[0]!);
    for (const budget of EVIDENCE_BUDGETS.slice(1)) {
      if (serializedRequestSize(request, prompt.content) <= MAX_ANALYSIS_REQUEST_CHARS) break;
      request = await buildRequest(budget);
    }

    const metadata: AiConfigMetadata | null = aiConfig.getMetadata();
    if (metadata === null) {
      throw new AppError(
        "AI_NOT_CONFIGURED",
        409,
        "No AI provider is configured, so no analysis can be produced.",
      );
    }
    const credentials = aiConfig.getStoredCredentials();
    if (credentials === null || credentials.apiKey === null) {
      throw new AppError(
        "AI_NOT_CONFIGURED",
        409,
        "The AI provider has no usable credentials, so no analysis can be produced.",
      );
    }

    const analysisId = `analysis-${scanId}-${randomBytes(6).toString("hex")}`;
    const createdAt = now();

    // The trusted instruction lives in the system message; every collected
    // string travels inside a single JSON document in the user message, so
    // evidence can never be mistaken for an instruction.
    const reply = await sendProviderChat(
      {
        provider: credentials.provider as AiProviderId,
        baseUrl: credentials.baseUrl,
        model: credentials.model,
        apiKey: credentials.apiKey,
        timeoutMs: credentials.timeoutMs,
        maxRetries: credentials.maxRetries,
        organizationId: credentials.organizationId,
        maxTokens: 2000,
        signal: controller.signal,
        messages: [
          { role: "system", content: prompt.content },
          {
            role: "user",
            content: JSON.stringify({
              analysisType: request.analysisType,
              scanId: request.scanId,
              scanStatus: request.scanStatus,
              evidenceSchemaVersion: request.evidenceSchemaVersion,
              coverage: request.coverage,
              gameContext: request.gameContext ?? null,
              deterministicFindings: request.findings,
              trustedGuidance: request.guidance ?? [],
              limitations: request.limitations,
              evidence: request.evidence,
            }),
          },
        ],
      },
      fetchImpl,
      {
        ...(options.retryDeps ?? {}),
        // The wait between retries is cancellable as well, so a cancelled
        // analysis does not keep the request open until the wait ends.
        sleep: async (ms: number) => {
          if (controller.signal.aborted) {
            throw new AppError("ANALYSIS_CANCELLED", 409, "The analysis was cancelled.");
          }
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, ms);
            controller.signal.addEventListener(
              "abort",
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true },
            );
          });
          if (controller.signal.aborted) {
            throw new AppError("ANALYSIS_CANCELLED", 409, "The analysis was cancelled.");
          }
        },
      },
    );

    if (controller.signal.aborted) {
      const cancelled: AnalysisRecord = {
        analysisId,
        scanId,
        analysisType,
        provider: credentials.provider,
        model: credentials.model,
        promptVersion: prompt.version,
        schemaVersion: request.evidenceSchemaVersion,
        evidenceIds: request.evidence.map((record2) => record2.evidenceId),
        status: "FAILED",
        result: null,
        errorCode: "ANALYSIS_CANCELLED",
        errorMessage: "The analysis was cancelled before the provider answered.",
        createdAt,
        completedAt: now(),
      };
      await persistence.saveScanAnalysis(cancelled);
      throw new AppError("ANALYSIS_CANCELLED", 409, "The analysis was cancelled.");
    }

    if (!reply.ok || reply.reply === null) {
      const errorCode = reply.error?.code ?? "AI_PROVIDER_ERROR";
      const errorMessage = (reply.error?.message ?? "The AI provider did not return a result.").slice(
        0,
        300,
      );
      const record: AnalysisRecord = {
        analysisId,
        scanId,
        analysisType,
        provider: credentials.provider,
        model: credentials.model,
        promptVersion: prompt.version,
        schemaVersion: request.evidenceSchemaVersion,
        evidenceIds: request.evidence.map((record2) => record2.evidenceId),
        status: "FAILED",
        result: null,
        errorCode,
        errorMessage,
        createdAt,
        completedAt: now(),
      };
      await persistence.saveScanAnalysis(record);
      throw new AppError(errorCode, 502, errorMessage);
    }

    let parsed: AiScanAnalysisResult | AiFindingAnalysisResult;
    let truncated = false;
    try {
      const detailed = parseModelJsonDetailed(reply.reply);
      if (detailed === null) {
        throw new AppError("INVALID_AI_RESPONSE", 502, "The AI response was not valid JSON.");
      }
      truncated = detailed.truncated;
      parsed = isFindingAnalysis
        ? parseAiFindingAnalysisResult(detailed.value)
        : parseAiScanAnalysisResult(detailed.value);
    } catch (error) {
      // Server-side diagnostics only: the raw reply is never stored, never
      // returned to a client and never logged unless explicitly enabled.
      if (process.env.DYNIX_TRACE_DEBUG_AI === "1") {
        console.error("[dynix-trace] AI reply could not be parsed:", reply.reply.slice(0, 2000));
      }
      // A malformed reply is still an attempt: it is recorded as a failed
      // analysis so the history shows what happened.
      const failed: AnalysisRecord = {
        analysisId,
        scanId,
        analysisType,
        provider: credentials.provider,
        model: credentials.model,
        promptVersion: prompt.version,
        schemaVersion: request.evidenceSchemaVersion,
        evidenceIds: request.evidence.map((record2) => record2.evidenceId),
        status: "FAILED",
        result: null,
        errorCode:
          error instanceof AppError ? error.code : "INVALID_AI_RESPONSE",
        errorMessage:
          error instanceof AppError
            ? error.message.slice(0, 300)
            : "The AI response did not match the expected contract.",
        createdAt,
        completedAt: now(),
      };
      await persistence.saveScanAnalysis(failed);
      throw error;
    }
    const allowedEvidence = new Set(request.evidence.map((record2) => record2.evidenceId));
    let result: AiScanAnalysisResult | AiFindingAnalysisResult;
    if (isFindingAnalysis) {
      const findingAnalysis = parsed as AiFindingAnalysisResult;
      // Phase 3C: the model may not answer for a different profile than the
      // one the scan was started for.
      if (
        findingAnalysis.gameProfile !== undefined &&
        findingAnalysis.gameProfile !== null &&
        findingAnalysis.gameProfile !== job.gameProfile
      ) {
        throw new AppError(
          "INVALID_AI_RESPONSE",
          502,
          "The AI response refers to a different game profile than the scan.",
        );
      }
      result = enforceFindingAnalysisReferences(
        findingAnalysis,
        allowedEvidence,
        new Set(request.findings.map((finding) => finding.findingId)),
      );
    } else {
      result = enforceEvidenceReferences(
        parsed as AiScanAnalysisResult,
        allowedEvidence,
      ).result;
    }
    if (truncated) {
      result.uncertainties.push(
        "The provider response was cut off at the token limit; only the completed part of the answer was kept.",
      );
    }

    const record: AnalysisRecord = {
      analysisId,
      scanId,
      analysisType,
      provider: credentials.provider,
      model: credentials.model,
      promptVersion: prompt.version,
      schemaVersion: request.evidenceSchemaVersion,
      evidenceIds: request.evidence.map((record2) => record2.evidenceId),
      status: "COMPLETED",
      result,
      errorCode: null,
      errorMessage: null,
      createdAt,
      completedAt: now(),
    };
    await persistence.saveScanAnalysis(record);
    return record;
  }

  return {
    async analyzeScan(input) {
      const analysisType = input.analysisType ?? "evidence-summary";
      if (!isAnalysisType(analysisType)) {
        throw new AppError(
          "VALIDATION_ERROR",
          400,
          `Unsupported analysis type "${analysisType}".`,
        );
      }
      const key = `${input.scanId}:${analysisType}`;
      const existing = inFlight.get(key);
      if (existing !== undefined) {
        throw new AppError(
          "ANALYSIS_IN_PROGRESS",
          409,
          "An analysis for this scan and type is already running.",
        );
      }
      const controller = new AbortController();
      const promise = runAnalysis(input.scanId, analysisType, controller).finally(() => {
        if (inFlight.get(key)?.promise === promise) inFlight.delete(key);
      });
      inFlight.set(key, { promise, controller });
      return promise;
    },

    cancelAnalysis(input) {
      const analysisType = input.analysisType ?? "evidence-summary";
      const key = `${input.scanId}:${analysisType}`;
      const running = inFlight.get(key);
      if (running === undefined) return false;
      running.controller.abort();
      return true;
    },

    async listAnalyses(input) {
      const rows = await persistence.listScanAnalyses(input.scanId, {
        limit: input.limit,
        offset: input.offset,
      });
      return rows.map((row) => ({
        ...row,
        result: row.result as AiScanAnalysisResult | null,
      }));
    },
  };
}
