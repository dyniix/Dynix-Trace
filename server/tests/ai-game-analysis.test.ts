/**
 * Phase 3C — game-aware AI analysis.
 *
 * The AI must analyse the *validated* profile of the scan, keep the four
 * categories apart, never invent a reference and never turn missing evidence
 * into a confirmed detection.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db.ts";
import { readEnv } from "../src/env.ts";
import { createAiConfigService } from "../src/ai/service.ts";
import type { AiProviderId } from "../src/ai/adapters.ts";
import { createScanAnalysisPipeline } from "../src/ai/analysis-pipeline.ts";
import { buildAiGameContext, NOT_INSPECTED_STATEMENT } from "../src/ai/game-context.ts";
import { buildAnalysisRequest } from "../src/ai/evidence-context.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";
import { scanJobSchema, type ScanGameProfile, type ScanJob } from "../src/scanner/contracts.ts";

const ISO = "2026-10-20T12:00:00.000Z";

function makeJob(
  scanId: string,
  profile: ScanGameProfile | null,
): ScanJob {
  return scanJobSchema.parse({
    scanId,
    status: "COMPLETED",
    platform: "win32",
    scannerVersion: "mock-0.0.0",
    collectorProvenance: "mocked",
    gameProfile: profile,
    progress: null,
    checksAttempted: 1,
    checksCompleted: 1,
    processCount: 0,
    findingsCount: 0,
    warnings: [],
    limitations: [],
    error: null,
    createdAt: ISO,
    startedAt: ISO,
    completedAt: ISO,
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function providerReply(content: unknown): Response {
  return jsonResponse({ choices: [{ message: { content: JSON.stringify(content) } }] });
}

function analysisReply(overrides: Record<string, unknown> = {}) {
  return {
    advisory: true,
    summary: "The evidence shows the shared Windows state; nothing game-specific was inspected.",
    interpretationCertainty: "INSUFFICIENT_EVIDENCE",
    gameProfile: "free_fire",
    potentialFalsePositives: ["An installed emulator is normal software."],
    statements: [],
    possibleExplanations: [],
    alternativeLegitimateExplanations: [],
    uncertainties: [],
    missingInformation: [],
    evidenceIds: [],
    findingIds: [],
    nextSteps: [],
    coverageLimitations: [],
    disagreements: [],
    ...overrides,
  };
}

async function configuredPipeline(
  fetchImpl: typeof fetch,
  persistence: ReturnType<typeof createScannerPersistence>,
) {
  const dir = mkdtempSync(join(tmpdir(), "dynix-3c-"));
  const env = readEnv({}, dir);
  const aiConfig = createAiConfigService(env, fetchImpl);
  aiConfig.save({
    provider: "custom" as AiProviderId,
    baseUrl: "https://api.example.test/openai/v1",
    model: "test-model",
    apiKey: "test-secret-key-value",
  });
  const pipeline = createScanAnalysisPipeline({ persistence, aiConfig, fetchImpl });
  return {
    pipeline,
    cleanup: () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }),
  };
}

test("3C: the game context carries the validated profile and its honest limits", () => {
  const context = buildAiGameContext("free_fire");
  assert.equal(context.profile, "free_fire");
  assert.equal(context.displayName, "Free Fire");
  assert.equal(context.category, "android-emulator");
  assert.ok(context.applicableRuleIds.length > 0);
  assert.ok(context.notImplementedRuleIds.includes("game-process-integrity"));
  assert.ok(context.unavailableCapabilities.length > 0);
  assert.equal(context.notInspectedStatement, NOT_INSPECTED_STATEMENT);
  assert.ok(
    context.falsePositiveConsiderations.some((value) => value.includes("never a finding")),
  );
});

test("3C: an unknown profile produces an unknown context, not a guess", () => {
  const context = buildAiGameContext(null);
  assert.equal(context.profile, null);
  assert.equal(context.applicableRuleIds.length, 0);
  assert.equal(context.implementedCapabilities.length, 0);
  assert.ok(context.environment.includes("unknown"));
});

test("3C: the request carries the game context of the scanned profile", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", "valorant"));
  const request = await buildAnalysisRequest(persistence, "scan-1", "finding-analysis", 1);
  assert.equal(request.gameContext?.profile, "valorant");
  assert.equal(request.gameContext?.category, "desktop");
  assert.ok(
    request.gameContext?.unavailableCapabilities.some(
      (capability) => capability.status === "UNSUPPORTED",
    ),
    "the anti-cheat capability is reported as unsupported",
  );
  db.close();
});

test("3C: an AI answer for a different profile is rejected", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", "free_fire"));
  const fetchImpl = (async () =>
    providerReply(analysisReply({ gameProfile: "valorant" }))) as unknown as typeof fetch;
  const { pipeline, cleanup } = await configuredPipeline(fetchImpl, persistence);
  try {
    await assert.rejects(
      () => pipeline.analyzeScan({ scanId: "scan-1", analysisType: "finding-analysis" }),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, "INVALID_AI_RESPONSE");
        return true;
      },
    );
  } finally {
    db.close();
    cleanup();
  }
});

test("3C: a matching profile is accepted and the false positives are kept", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", "free_fire"));
  const fetchImpl = (async () =>
    providerReply(analysisReply())) as unknown as typeof fetch;
  const { pipeline, cleanup } = await configuredPipeline(fetchImpl, persistence);
  try {
    const record = await pipeline.analyzeScan({
      scanId: "scan-1",
      analysisType: "finding-analysis",
    });
    assert.equal(record.status, "COMPLETED");
    const result = record.result as { gameProfile: string; potentialFalsePositives: string[] };
    assert.equal(result.gameProfile, "free_fire");
    assert.equal(result.potentialFalsePositives.length, 1);
  } finally {
    db.close();
    cleanup();
  }
});

test("3C: the AI cannot invent evidence references or findings", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", "free_fire"));
  const fetchImpl = (async () =>
    providerReply(
      analysisReply({
        evidenceIds: ["module:invented"],
        findingIds: ["scan-1:finding:invented"],
        statements: [
          {
            kind: "FACT",
            statement: "invented",
            evidenceIds: ["module:invented"],
            findingId: "scan-1:finding:invented",
          },
        ],
      }),
    )) as unknown as typeof fetch;
  const { pipeline, cleanup } = await configuredPipeline(fetchImpl, persistence);
  try {
    const record = await pipeline.analyzeScan({
      scanId: "scan-1",
      analysisType: "finding-analysis",
    });
    const result = record.result as {
      evidenceIds: string[];
      findingIds: string[];
      statements: { evidenceIds: string[]; findingId: string | null }[];
      uncertainties: string[];
    };
    assert.deepEqual(result.evidenceIds, []);
    assert.deepEqual(result.findingIds, []);
    assert.deepEqual(result.statements[0]?.evidenceIds, []);
    assert.equal(result.statements[0]?.findingId, null);
    assert.ok(result.uncertainties.some((value) => value.includes("did not match")));
  } finally {
    db.close();
    cleanup();
  }
});

test("3C: a malformed AI response is rejected and the scanner keeps working", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", "bgmi"));
  const fetchImpl = (async () =>
    jsonResponse({ choices: [{ message: { content: "not json" } }] })) as unknown as typeof fetch;
  const { pipeline, cleanup } = await configuredPipeline(fetchImpl, persistence);
  try {
    await assert.rejects(
      () => pipeline.analyzeScan({ scanId: "scan-1", analysisType: "finding-analysis" }),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, "INVALID_AI_RESPONSE");
        return true;
      },
    );
    const job = await persistence.getJob("scan-1");
    assert.equal(job?.status, "COMPLETED", "the deterministic scan is untouched");
  } finally {
    db.close();
    cleanup();
  }
});

test("3C: an unavailable provider never touches the deterministic scan", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", "minecraft_java"));
  const fetchImpl = (async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;
  const { pipeline, cleanup } = await configuredPipeline(fetchImpl, persistence);
  try {
    await assert.rejects(() =>
      pipeline.analyzeScan({ scanId: "scan-1", analysisType: "finding-analysis" }),
    );
    const job = await persistence.getJob("scan-1");
    assert.equal(job?.status, "COMPLETED");
    assert.equal(job?.gameProfile, "minecraft_java");
  } finally {
    db.close();
    cleanup();
  }
});

test("3C: the game context never contains an API key or raw evidence", async () => {
  const bodies: string[] = [];
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", "free_fire"));
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    bodies.push(String(init?.body ?? ""));
    return providerReply(analysisReply());
  }) as unknown as typeof fetch;
  const { pipeline, cleanup } = await configuredPipeline(fetchImpl, persistence);
  try {
    await pipeline.analyzeScan({ scanId: "scan-1", analysisType: "finding-analysis" });
    const body = bodies[0] ?? "";
    assert.equal(body.includes("test-secret-key-value"), false);
    const chat = JSON.parse(body) as { messages: { role: string; content: string }[] };
    const userMessage = chat.messages.find((message) => message.role === "user");
    const parsed = JSON.parse(userMessage?.content ?? "{}") as {
      gameContext: { profile: string };
    };
    assert.equal(parsed.gameContext.profile, "free_fire");
  } finally {
    db.close();
    cleanup();
  }
});
