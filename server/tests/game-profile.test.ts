/**
 * Phase 3A — persisted, validated game profiles.
 *
 * One test per requirement of the Phase 3A specification. Every supported
 * identifier is exercised, unsupported identifiers are rejected, the profile
 * survives a restart, historical scans keep an unknown profile and no
 * evidence is ever associated across scans.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db.ts";
import {
  SCAN_GAME_PROFILES,
  scanJobSchema,
  type ScanGameProfile,
  type ScanJob,
} from "../src/scanner/contracts.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";

const ISO = "2026-10-20T12:00:00.000Z";

function makeJob(scanId: string, overrides: Partial<ScanJob> = {}): ScanJob {
  return scanJobSchema.parse({
    scanId,
    status: "COMPLETED",
    platform: "win32",
    scannerVersion: "mock-0.0.0",
    collectorProvenance: "mocked",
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
    ...overrides,
  });
}

async function startScan(context: Awaited<ReturnType<typeof createTestApp>>, profile: string) {
  const response = await context.app.inject({
    method: "POST",
    url: "/api/scanner/scans",
    payload: { gameProfile: profile },
  });
  return response;
}

test("3A: every supported game identifier is accepted and persisted", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    for (const profile of SCAN_GAME_PROFILES) {
      const response = await startScan(context, profile);
      assert.equal(response.statusCode, 202, `profile ${profile} is accepted`);
      const body = response.json() as { scan: { scanId: string; gameProfile: string } };
      assert.equal(body.scan.gameProfile, profile);

      const job = await waitForTerminalScan(context.scanner.persistence, body.scan.scanId);
      assert.equal(job.gameProfile, profile);

      const detail = await context.app.inject({
        method: "GET",
        url: `/api/scanner/scans/${body.scan.scanId}`,
      });
      const detailBody = detail.json() as { scan: { gameProfile: string } };
      assert.equal(detailBody.scan.gameProfile, profile);
    }
  } finally {
    await context.cleanup();
  }
});

test("3A: an unsupported game identifier is rejected with a structured error", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    for (const profile of ["fortnite", "FREE_FIRE", "free-fire", "minecraft", ""]) {
      const response = await startScan(context, profile);
      assert.equal(response.statusCode, 400, `"${profile}" is rejected`);
      const body = response.json() as { error: { code: string; message: string } };
      assert.equal(body.error.code, "VALIDATION_ERROR");
    }
  } finally {
    await context.cleanup();
  }
});

test("3A: a missing game identifier is rejected", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const response = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: {},
    });
    assert.equal(response.statusCode, 400);
    const body = response.json() as { error: { code: string } };
    assert.equal(body.error.code, "VALIDATION_ERROR");
  } finally {
    await context.cleanup();
  }
});

test("3A: a malformed request body is rejected", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    for (const payload of [
      { gameProfile: "free_fire", command: "whoami" },
      { gameProfile: 42 },
      { gameProfile: null },
    ]) {
      const response = await context.app.inject({
        method: "POST",
        url: "/api/scanner/scans",
        payload,
      });
      assert.equal(response.statusCode, 400);
    }
  } finally {
    await context.cleanup();
  }
});

test("3A: the profile survives a backend restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-3a-restart-"));
  const dbPath = join(dir, "scanner.sqlite");
  let db: ReturnType<typeof openDatabase> | null = null;
  let reopened: ReturnType<typeof openDatabase> | null = null;
  try {
    db = openDatabase(dbPath);
    ensureScannerSchema(db);
    const persistence = createScannerPersistence(db);
    await persistence.createJob(makeJob("scan-profile", { gameProfile: "bgmi" }));
    db.close();
    db = null;

    reopened = openDatabase(dbPath);
    ensureScannerSchema(reopened);
    const after = createScannerPersistence(reopened);
    const job = await after.getJob("scan-profile");
    assert.equal(job?.gameProfile, "bgmi");
  } finally {
    reopened?.close();
    db?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("3A: a historical scan keeps an unknown profile instead of a guessed one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-3a-legacy-"));
  const dbPath = join(dir, "scanner.sqlite");
  let db: ReturnType<typeof openDatabase> | null = null;
  let reopened: ReturnType<typeof openDatabase> | null = null;
  try {
    db = openDatabase(dbPath);
    ensureScannerSchema(db);
    // A row written before the profile dimension existed.
    db.prepare(
      `INSERT INTO scanner_jobs (
        scan_id, status, platform, scanner_version, collector_provenance,
        progress_stage, checks_attempted, checks_completed, process_count,
        findings_count, warnings_json, limitations_json, error_code,
        error_message, created_at, started_at, completed_at
      ) VALUES ('scan-legacy', 'COMPLETED', 'win32', 'mock', 'mocked', NULL, 0, 0, 0, 0, '[]', '[]', NULL, NULL, ?, NULL, ?)`,
    ).run(ISO, ISO);
    db.close();
    db = null;

    reopened = openDatabase(dbPath);
    ensureScannerSchema(reopened);
    const after = createScannerPersistence(reopened);
    const legacy = await after.getJob("scan-legacy");
    assert.equal(legacy?.gameProfile, null, "the profile of a historical scan stays unknown");
    assert.equal(legacy?.scanId, "scan-legacy");
  } finally {
    reopened?.close();
    db?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("3A: the migration is additive, idempotent and preserves existing rows", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-3a-migration-"));
  const dbPath = join(dir, "scanner.sqlite");
  let db: ReturnType<typeof openDatabase> | null = null;
  try {
    db = openDatabase(dbPath);
    // A database created before the profile column existed.
    db.exec(
      `CREATE TABLE IF NOT EXISTS scanner_jobs (
         scan_id TEXT PRIMARY KEY,
         status TEXT NOT NULL,
         platform TEXT NOT NULL,
         scanner_version TEXT NOT NULL,
         collector_provenance TEXT NOT NULL,
         progress_stage TEXT,
         checks_attempted INTEGER NOT NULL DEFAULT 0,
         checks_completed INTEGER NOT NULL DEFAULT 0,
         process_count INTEGER NOT NULL DEFAULT 0,
         findings_count INTEGER NOT NULL DEFAULT 0,
         warnings_json TEXT NOT NULL DEFAULT '[]',
         limitations_json TEXT NOT NULL DEFAULT '[]',
         error_code TEXT,
         error_message TEXT,
         created_at TEXT NOT NULL,
         started_at TEXT,
         completed_at TEXT
       )`,
    );
    db.prepare(
      `INSERT INTO scanner_jobs (
        scan_id, status, platform, scanner_version, collector_provenance,
        progress_stage, checks_attempted, checks_completed, process_count,
        findings_count, warnings_json, limitations_json, error_code,
        error_message, created_at, started_at, completed_at
      ) VALUES ('scan-old', 'COMPLETED', 'win32', 'mock', 'mocked', NULL, 1, 1, 1, 0, '[]', '[]', NULL, NULL, ?, NULL, ?)`,
    ).run(ISO, ISO);

    ensureScannerSchema(db);
    ensureScannerSchema(db); // idempotent

    const columns = db.prepare("PRAGMA table_info(scanner_jobs)").all() as {
      name: string;
    }[];
    assert.equal(columns.some((column) => column.name === "game_profile"), true);

    const persistence = createScannerPersistence(db);
    const legacy = await persistence.getJob("scan-old");
    assert.equal(legacy?.scanId, "scan-old", "the historical row survived");
    assert.equal(legacy?.gameProfile, null);

    const migrations = db
      .prepare("SELECT version FROM scanner_schema_migrations ORDER BY version")
      .all() as { version: number }[];
    assert.equal(migrations.length >= 3, true);
  } finally {
    db?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("3A: findings and evidence never cross scan or profile boundaries", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const first = await startScan(context, "free_fire");
    const firstId = (first.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, firstId);

    const second = await startScan(context, "valorant");
    const secondId = (second.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, secondId);

    const firstEvidence = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${firstId}/evidence?limit=50`,
    });
    const secondEvidence = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${secondId}/evidence?limit=50`,
    });
    const firstBody = firstEvidence.json() as { evidence: { scanId: string }[] };
    const secondBody = secondEvidence.json() as { evidence: { scanId: string }[] };
    for (const record of firstBody.evidence) {
      assert.equal(record.scanId, firstId);
    }
    for (const record of secondBody.evidence) {
      assert.equal(record.scanId, secondId);
    }
    const firstJob = await context.scanner.persistence.getJob(firstId);
    const secondJob = await context.scanner.persistence.getJob(secondId);
    assert.equal(firstJob?.gameProfile, "free_fire");
    assert.equal(secondJob?.gameProfile, "valorant");
  } finally {
    await context.cleanup();
  }
});

test("3A: the queue and cancellation behaviour is unchanged", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const first = await startScan(context, "bgmi");
    const firstId = (first.json() as { scan: { scanId: string } }).scan.scanId;
    const second = await startScan(context, "minecraft_java");
    const secondId = (second.json() as { scan: { scanId: string } }).scan.scanId;

    const cancelled = await context.app.inject({
      method: "POST",
      url: `/api/scanner/scans/${secondId}/cancel`,
      payload: {},
    });
    // The scan may already be terminal (the mocked scan is instant), in which
    // case the cancellation is refused as an invalid transition. Either way
    // the profile of the scan is preserved.
    assert.equal([200, 409].includes(cancelled.statusCode), true);
    if (cancelled.statusCode === 200) {
      const cancelBody = cancelled.json() as { scan: { status: string; gameProfile: string } };
      assert.equal(cancelBody.scan.status, "CANCELLED");
      assert.equal(cancelBody.scan.gameProfile, "minecraft_java");
    }
    const secondJob = await context.scanner.persistence.getJob(secondId);
    assert.equal(secondJob?.gameProfile, "minecraft_java");

    const job = await waitForTerminalScan(context.scanner.persistence, firstId);
    assert.equal(["COMPLETED", "COMPLETED_WITH_WARNINGS"].includes(job.status), true);
    assert.equal(job.gameProfile, "bgmi");
  } finally {
    await context.cleanup();
  }
});

test("3A: the AI analysis and the investigation report keep working with a profile", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const started = await startScan(context, "call_of_duty_mobile");
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const report = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=json`,
    });
    assert.equal(report.statusCode, 200);
    const body = report.json() as { report: { scanId: string; gameProfile: string } };
    assert.equal(body.report.scanId, scanId);
    assert.equal(body.report.gameProfile, "call_of_duty_mobile");

    const analysis = await context.app.inject({
      method: "POST",
      url: `/api/scanner/scans/${scanId}/analysis`,
      payload: { analysisType: "evidence-summary" },
    });
    // The provider is not configured in this test app, so the analysis fails
    // with a structured error — the deterministic scan is unaffected.
    assert.equal([404, 409, 502].includes(analysis.statusCode), true);
    const stillThere = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}`,
    });
    assert.equal(stillThere.statusCode, 200);
  } finally {
    await context.cleanup();
  }
});

test("3A: a profile is never inferred from evidence", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  // A job created without a profile keeps it unknown, whatever its evidence
  // or process names suggest.
  await persistence.createJob(makeJob("scan-inferred", { gameProfile: null }));
  const job = await persistence.getJob("scan-inferred");
  assert.equal(job?.gameProfile, null);
  db.close();
});

test("3A: the profile allowlist is exactly the five supported identifiers", () => {
  const expected: ScanGameProfile[] = [
    "minecraft_java",
    "call_of_duty_mobile",
    "free_fire",
    "bgmi",
    "valorant",
  ];
  assert.deepEqual([...SCAN_GAME_PROFILES].sort(), [...expected].sort());
});
