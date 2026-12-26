import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireLocalAdmin } from "../auth/local-admin.ts";
import { AppError } from "../errors.ts";
import { scanRequestSchema } from "../scanner/contracts.ts";
import { summarizeIntegrityAssessments } from "../scanner/analysis/integrity.ts";
import { buildScanReport } from "../scanner/analysis/report.ts";
import type { ScannerCapabilityProvider, ScanPersistencePort } from "../scanner/ports.ts";
import type { ScannerOrchestrator } from "../scanner/orchestrator.ts";
import type { ScanAnalysisPipeline } from "../ai/analysis-pipeline.ts";
import { buildInvestigationReport } from "../scanner/analysis/investigation-report.ts";
import { renderInvestigationReportMarkdown } from "../scanner/analysis/investigation-report-markdown.ts";
import { summarizeCoverage } from "../scanner/analysis/coverage.ts";
import {
  GAME_PROFILE_SCHEMA_VERSION,
  listGameProfiles,
} from "../scanner/game-profiles.ts";
import { explainFindings } from "../scanner/analysis/finding-explanation.ts";
import type { BaselineService } from "../scanner/analysis/baseline-service.ts";

const MAX_LIMIT = 100;
const MAX_EVIDENCE_LIMIT = 200;
const MAX_EMULATOR_FILES_LIMIT = 500;
const MAX_EVENTS_LIMIT = 500;
const REPORT_EVIDENCE_LIMIT = 25000;


const evidenceQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_EVIDENCE_LIMIT).default(50),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

const eventsQuerySchema = z.object({
  after: z.coerce.number().int().min(0).max(1000000).default(0),
  limit: z.coerce.number().int().min(1).max(MAX_EVENTS_LIMIT).default(200),
});

const emulatorFilesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_EMULATOR_FILES_LIMIT).default(200),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
  installationId: z.string().min(1).max(120).optional(),
});

const integrityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_EMULATOR_FILES_LIMIT).default(200),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

const securityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_EMULATOR_FILES_LIMIT).default(200),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

const startupQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_EMULATOR_FILES_LIMIT).default(200),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_EMULATOR_FILES_LIMIT).default(100),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

const analysisQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(20),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

const scanListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(20),
  profile: z.enum(["minecraft_java", "call_of_duty_mobile", "free_fire", "bgmi", "valorant"]).optional(),
  status: z
    .enum([
      "QUEUED",
      "RUNNING",
      "COMPLETED",
      "COMPLETED_WITH_WARNINGS",
      "FAILED",
      "CANCELLED",
    ])
    .optional(),
  search: z.string().min(1).max(64).optional(),
});

const baselineRequestSchema = z
  .object({
    scanId: z.string().min(1).max(64),
    /** Phase 4C: a baseline is only created after an explicit confirmation. */
    confirmed: z.boolean(),
    allowIncomplete: z.boolean().optional(),
  })
  .strict();

const investigationQuerySchema = z.object({
  format: z.enum(["json", "markdown"]).default("json"),
});

const analysisBodySchema = z  .object({
    analysisType: z
      .enum(["evidence-summary", "finding-review", "finding-analysis"])
      .default("evidence-summary"),
    /**
     * Optional operator context. It is clearly separated from scanner
     * evidence and is never presented as verified scanner evidence.
     */
    supplementalContext: z.string().max(2000).optional(),
  })
  .strict();

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(
      "VALIDATION_ERROR",
      400,
      `Invalid ${label}.`,
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

export type ScannerRouteDeps = {
  persistence: ScanPersistencePort;
  orchestrator: ScannerOrchestrator;
  capabilities: ScannerCapabilityProvider;
  analysis?: ScanAnalysisPipeline;
  baselines: BaselineService;
};

export function registerScannerRoutes(app: FastifyInstance, deps: ScannerRouteDeps): void {
  app.get("/api/scanner/capabilities", { preHandler: requireLocalAdmin }, async () => ({
    capabilities: await deps.capabilities.detectCapabilities(),
  }));

  app.post("/api/scanner/scans", { preHandler: requireLocalAdmin }, async (request, reply) => {
    // A strict body: only the validated game profile is accepted. Any
    // command, path, filter or unknown field is rejected here.
    const body = parseOrThrow(scanRequestSchema, request.body ?? {}, "scan request body");
    const result = await deps.orchestrator.startScan(body);
    reply.status(202);
    return {
      scan: {
        scanId: result.scanId,
        status: result.status,
        gameProfile: result.gameProfile,
      },
    };
  });

  app.get("/api/scanner/scans", { preHandler: requireLocalAdmin }, async (request) => {
    const { limit, profile, status, search } = parseOrThrow(
      scanListQuerySchema,
      request.query,
      "query",
    );
    const scans = await deps.persistence.listJobs({ limit: 200 });
    const filtered = scans.filter((scan) => {
      if (profile !== undefined && scan.gameProfile !== profile) return false;
      if (status !== undefined && scan.status !== status) return false;
      if (search !== undefined && !scan.scanId.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      return true;
    });
    return { scans: filtered.slice(0, limit), count: filtered.length, limit };
  });

  app.get("/api/scanner/overview", { preHandler: requireLocalAdmin }, async () => {
    const scans = await deps.persistence.listJobs({ limit: 50 });
    const latest = scans[0] ?? null;
    const coverage = latest === null ? [] : await deps.persistence.listEvidenceCoverage(latest.scanId);
    const findings = latest === null ? [] : await deps.persistence.listFindings(latest.scanId);
    const bySeverity: Record<string, number> = {};
    for (const finding of findings) {
      bySeverity[finding.severity] = (bySeverity[finding.severity] ?? 0) + 1;
    }
    const coverageSummary = summarizeCoverage(coverage);
    const comparison =
      latest === null
        ? null
        : await deps.baselines.compareWithBaseline({
            scanId: latest.scanId,
            now: new Date().toISOString(),
          });
    return {
      latestScan: latest,
      coverage: coverageSummary,
      findingsBySeverity: bySeverity,
      findingsTotal: findings.length,
      incompleteChecks: coverage.filter((record) => record.status !== "COMPLETE").length,
      collectionFailures: coverage.filter((record) => record.status === "FAILED").length,
      baselineComparison: comparison,
      recentScans: scans.slice(0, 10).map((scan) => ({
        scanId: scan.scanId,
        status: scan.status,
        gameProfile: scan.gameProfile,
        startedAt: scan.startedAt,
        completedAt: scan.completedAt,
        processCount: scan.processCount,
        findingsCount: scan.findingsCount,
      })),
    };
  });

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      return { scan: job };
    },
  );

  app.post<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/cancel",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const result = await deps.orchestrator.cancelScan(request.params.scanId);
      return {
        scan: {
          scanId: result.scanId,
          status: result.status,
          gameProfile: result.gameProfile,
        },
      };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/evidence",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { limit, offset } = parseOrThrow(evidenceQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const evidence = await deps.persistence.listProcessEvidence(request.params.scanId, {
        limit,
        offset,
      });
      return { evidence, count: evidence.length, limit, offset };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/emulators",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const discovery = await deps.persistence.getEmulatorDiscovery(request.params.scanId);
      const installations = await deps.persistence.listEmulatorEvidence(request.params.scanId);
      return { discovery, installations, count: installations.length };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/emulator-files",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { limit, offset, installationId } = parseOrThrow(
        emulatorFilesQuerySchema,
        request.query,
        "query",
      );
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const files = await deps.persistence.listEmulatorFileEvidence(request.params.scanId, {
        limit,
        offset,
        installationEvidenceId: installationId ?? null,
      });
      return { files, count: files.length, limit, offset };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/integrity",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { limit, offset } = parseOrThrow(integrityQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const all = await deps.persistence.listIntegrityAssessments(request.params.scanId, {
        limit: 1000,
        offset: 0,
      });
      const assessments = all.slice(offset, offset + limit);
      return {
        baseline: await deps.persistence.getBaselineState(request.params.scanId),
        assessments,
        count: all.length,
        limit,
        offset,
        summary: summarizeIntegrityAssessments(all),
      };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/security",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { limit, offset } = parseOrThrow(securityQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const posture = await deps.persistence.getSecurityPosture(request.params.scanId);
      const observations = await deps.persistence.listSecurityObservations(
        request.params.scanId,
        { limit, offset },
      );
      return {
        posture,
        observations,
        count: posture?.observationsCount ?? 0,
        limit,
        offset,
      };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/startup",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { limit, offset } = parseOrThrow(startupQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const inspection = await deps.persistence.getStartupInspection(request.params.scanId);
      const entries = await deps.persistence.listStartupEntries(request.params.scanId, {
        limit,
        offset,
      });
      return {
        inspection,
        entries,
        count: inspection?.entryCount ?? 0,
        limit,
        offset,
      };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/history",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { limit, offset } = parseOrThrow(historyQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const comparison = await deps.persistence.getHistoryComparison(request.params.scanId);
      const changes = await deps.persistence.listHistoryChanges(request.params.scanId, {
        limit,
        offset,
      });
      return {
        comparison,
        changes,
        count: comparison?.changeCount ?? 0,
        limit,
        offset,
      };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/modules",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const modules = await deps.persistence.listScanModuleStatuses(request.params.scanId);
      const summary: Record<string, number> = {
        total: modules.length,
        completed: 0,
        partial: 0,
        skipped: 0,
        unavailable: 0,
        failed: 0,
        pending: 0,
        running: 0,
        cancelled: 0,
      };
      for (const module of modules) {
        summary[module.status.toLowerCase()] = (summary[module.status.toLowerCase()] ?? 0) + 1;
      }
      return { modules, summary };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/analysis",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { limit, offset } = parseOrThrow(analysisQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      if (deps.analysis === undefined) {
        throw new AppError(
          "AI_PIPELINE_UNAVAILABLE",
          503,
          "The AI analysis pipeline is not available in this deployment.",
        );
      }
      const analyses = await deps.analysis.listAnalyses({
        scanId: request.params.scanId,
        limit,
        offset,
      });
      return { analyses, count: analyses.length, limit, offset };
    },
  );

  app.post<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/analysis",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const body = parseOrThrow(
        analysisBodySchema,
        request.body ?? {},
        "analysis request body",
      );
      if (deps.analysis === undefined) {
        throw new AppError(
          "AI_PIPELINE_UNAVAILABLE",
          503,
          "The AI analysis pipeline is not available in this deployment.",
        );
      }
      const analysis = await deps.analysis.analyzeScan({
        scanId: request.params.scanId,
        analysisType: body.analysisType,
      });
      return { analysis };
    },
  );

  app.post<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/analysis/cancel",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const body = parseOrThrow(
        analysisBodySchema.partial(),
        request.body ?? {},
        "analysis cancel request body",
      );
      if (deps.analysis === undefined) {
        throw new AppError(
          "AI_PIPELINE_UNAVAILABLE",
          503,
          "The AI analysis pipeline is not available in this deployment.",
        );
      }
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const cancelled = deps.analysis.cancelAnalysis({
        scanId: request.params.scanId,
        analysisType: body.analysisType,
      });
      return { cancelled };
    },
  );

  app.get("/api/scanner/game-profiles", { preHandler: requireLocalAdmin }, async () => {
    // The registry is the single source of truth for the profiles; the
    // frontend renders the same definitions instead of defining its own.
    return { profiles: listGameProfiles(), schemaVersion: GAME_PROFILE_SCHEMA_VERSION };
  });

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/coverage",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const records = await deps.persistence.listEvidenceCoverage(request.params.scanId);
      return {
        coverage: records,
        summary: summarizeCoverage(records),
        gameProfile: job.gameProfile,
      };
    },
  );

  app.get("/api/scanner/baselines", { preHandler: requireLocalAdmin }, async () => {
    return { baselines: await deps.baselines.listBaselines() };
  });

  app.post("/api/scanner/baselines", { preHandler: requireLocalAdmin }, async (request, reply) => {
    const body = parseOrThrow(
      baselineRequestSchema,
      request.body ?? {},
      "baseline request body",
    );
    const baseline = await deps.baselines.createBaseline({
      scanId: body.scanId,
      confirmed: body.confirmed,
      allowIncomplete: body.allowIncomplete,
      now: new Date().toISOString(),
    });
    reply.status(201);
    return { baseline };
  });

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/baseline-comparison",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const comparison = await deps.baselines.compareWithBaseline({
        scanId: request.params.scanId,
        now: new Date().toISOString(),
      });
      return { comparison };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/investigation",
    { preHandler: requireLocalAdmin },
    async (request, reply) => {
      const { format } = parseOrThrow(investigationQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const report = await buildInvestigationReport(deps.persistence, request.params.scanId);
      await deps.persistence.saveInvestigationReport(report);

      if (format === "markdown") {
        const markdown = renderInvestigationReportMarkdown(report);
        reply
          .header("content-type", "text/markdown; charset=utf-8")
          .header(
            "content-disposition",
            `attachment; filename="dynix-trace-${report.scanId}-report.md"`,
          );
        return markdown;
      }
      if (format === "json") {
        return { report };
      }
      throw new AppError(
        "UNSUPPORTED_EXPORT_FORMAT",
        400,
        `Unsupported export format "${format}". Supported formats: json, markdown.`,
      );
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/findings",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const findings = await deps.persistence.listFindings(request.params.scanId);
      // Phase 4B: the findings are returned with their classification,
      // confidence and structured explanation. The deterministic rows are
      // untouched.
      return {
        findings,
        explained: explainFindings(findings),
        count: findings.length,
      };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/events",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const { after, limit } = parseOrThrow(eventsQuerySchema, request.query, "query");
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const events = await deps.persistence.listScanEvents(request.params.scanId, {
        afterSeq: after,
        limit,
      });
      const last = events.length > 0 ? events[events.length - 1] : undefined;
      return { events, count: events.length, nextAfter: last?.seq ?? after };
    },
  );

  app.get<{ Params: { scanId: string } }>(
    "/api/scanner/scans/:scanId/report",
    { preHandler: requireLocalAdmin },
    async (request) => {
      const job = await deps.persistence.getJob(request.params.scanId);
      if (job === null) {
        throw new AppError("SCAN_NOT_FOUND", 404, `Scan "${request.params.scanId}" does not exist.`);
      }
      const evidence = await deps.persistence.listProcessEvidence(request.params.scanId, {
        limit: REPORT_EVIDENCE_LIMIT,
        offset: 0,
      });
      const evidenceTruncated =
        evidence.length === REPORT_EVIDENCE_LIMIT && job.processCount > REPORT_EVIDENCE_LIMIT;
      const findings = await deps.persistence.listFindings(request.params.scanId);
      const report = buildScanReport({
        job,
        findings,
        evidence,
        evidenceTruncated,
        generatedAt: new Date().toISOString(),
      });
      return { report };
    },
  );
}
