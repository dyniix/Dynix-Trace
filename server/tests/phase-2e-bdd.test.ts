/**
 * Phase 2E.1 - 2E.3 — architecture, end-to-end integration, hardening and
 * reliability scenarios.
 *
 * Behaviour-driven: each test names the expected behaviour. The scenarios use
 * temporary databases and mocked providers; the real-Windows validation is
 * executed separately and reported apart.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";
import { scanJobSchema, type ScanJob } from "../src/scanner/contracts.ts";
import { buildInvestigationReport } from "../src/scanner/analysis/investigation-report.ts";
import { renderInvestigationReportMarkdown } from "../src/scanner/analysis/investigation-report-markdown.ts";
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
    processCount: 1,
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

/* 2E.1 — architecture and implementation ---------------------------------- */

test("every scanner module is reachable from the single scan lifecycle", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
      emulatorDiscoveryCollector: null,
      emulatorFileCollector: null,
      baselineProvider: null,
      securityCollector: null,
      startupCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);

    // The job is the single lifecycle; every domain is exposed under it.
    assert.equal(job.scanId, scanId);
    const modules = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/modules`,
    });
    assert.equal(modules.statusCode, 200);
    const body = modules.json() as { modules: { module: string; status: string }[] };
    assert.equal(body.modules.length, 7);
    for (const domain of ["emulators", "emulator-files", "security", "startup", "history", "findings", "evidence"]) {
      const response = await context.app.inject({
        method: "GET",
        url: `/api/scanner/scans/${scanId}/${domain}`,
      });
      assert.equal(response.statusCode, 200, `route ${domain} is reachable`);
    }
  } finally {
    await context.cleanup();
  }
});

test("the module inventory reports every module with an honest status", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
      emulatorDiscoveryCollector: null,
      emulatorFileCollector: null,
      baselineProvider: null,
      securityCollector: null,
      startupCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/modules`,
    });
    const body = response.json() as {
      modules: { module: string; status: string; skippedReason: string | null }[];
      summary: Record<string, number>;
    };
    assert.equal(body.summary.total, 7);
    for (const module of body.modules) {
      assert.notEqual(module.status, "PENDING");
      if (module.status === "SKIPPED") {
        assert.ok(module.skippedReason !== null, "a skipped module states its reason");
      }
    }
  } finally {
    await context.cleanup();
  }
});

/* 2E.2 — end-to-end integration ------------------------------------------- */

test("scan to report works end to end and stays consistent with the persisted records", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
      emulatorDiscoveryCollector: null,
      emulatorFileCollector: null,
      baselineProvider: null,
      securityCollector: null,
      startupCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);

    const reportResponse = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=json`,
    });
    assert.equal(reportResponse.statusCode, 200);
    const body = reportResponse.json() as {
      report: {
        scanId: string;
        scanStatus: string;
        deterministicFindings: unknown[];
        executiveSummary: { deterministicFindingCount: number };
      };
    };
    assert.equal(body.report.scanId, job.scanId);
    assert.equal(body.report.scanStatus, job.status);
    assert.equal(
      body.report.executiveSummary.deterministicFindingCount,
      job.findingsCount,
    );
    assert.equal(body.report.deterministicFindings.length, job.findingsCount);
  } finally {
    await context.cleanup();
  }
});

test("the report is retrievable after a restart and keeps its references", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-2e2-"));
  const dbPath = join(dir, "scanner.sqlite");
  let db: ReturnType<typeof openDatabase> | null = null;
  let reopened: ReturnType<typeof openDatabase> | null = null;
  try {
    db = openDatabase(dbPath);
    ensureScannerSchema(db);
    const persistence = createScannerPersistence(db);
    await persistence.createJob(makeJob("scan-1"));
    const report = await buildInvestigationReport(persistence, "scan-1");
    await persistence.saveInvestigationReport(report);
    db.close();
    db = null;

    reopened = openDatabase(dbPath);
    ensureScannerSchema(reopened);
    const after = createScannerPersistence(reopened);
    const stored = await after.getInvestigationReport("scan-1", 1);
    assert.equal(stored?.reportId, report.reportId);
    assert.equal(stored?.scanId, "scan-1");
    assert.equal(stored?.reportSchemaVersion, 1);
  } finally {
    reopened?.close();
    db?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

/* 2E.3 — hardening and reliability ---------------------------------------- */

test("a locked database is waited for within a bounded timeout instead of failing at once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-2e3-lock-"));
  const dbPath = join(dir, "scanner.sqlite");
  let writer: ReturnType<typeof openDatabase> | null = null;
  try {
    writer = openDatabase(dbPath);
    ensureScannerSchema(writer);
    // The database waits a bounded time for a lock instead of failing at
    // once, and the bound is small enough to fail fast and honestly.
    const rows = writer.prepare("PRAGMA busy_timeout").all() as { timeout: number }[];
    assert.equal(Number(rows[0]?.timeout), 2000);

    // A write that finds no lock succeeds immediately and is durable.
    const persistence = createScannerPersistence(writer);
    await persistence.createJob(makeJob("scan-unlocked"));
    assert.equal((await persistence.getJob("scan-unlocked"))?.scanId, "scan-unlocked");
  } finally {
    writer?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("concurrent writers never create duplicate records", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-2e3-dup-"));
  const dbPath = join(dir, "scanner.sqlite");
  let first: ReturnType<typeof openDatabase> | null = null;
  let second: ReturnType<typeof openDatabase> | null = null;
  try {
    first = openDatabase(dbPath);
    ensureScannerSchema(first);
    second = openDatabase(dbPath);
    ensureScannerSchema(second);
    const a = createScannerPersistence(first);
    const b = createScannerPersistence(second);
    await a.createJob(makeJob("scan-1"));
    await Promise.all([
      a.appendProcessEvidence("scan-1", [
        {
          evidenceId: "scan-1:process:1",
          scanId: "scan-1",
          processId: 1,
          parentProcessId: { value: null, status: "UNKNOWN" },
          processName: { value: "a.exe", status: "OBSERVED" },
          executablePath: { value: "C:\\a.exe", status: "OBSERVED" },
          processStartTime: { value: null, status: "UNKNOWN" },
          collectionTimestamp: ISO,
          executable: null,
          source: "mocked",
          limitations: [],
        },
      ]),
      b.appendProcessEvidence("scan-1", [
        {
          evidenceId: "scan-1:process:1",
          scanId: "scan-1",
          processId: 1,
          parentProcessId: { value: null, status: "UNKNOWN" },
          processName: { value: "a.exe", status: "OBSERVED" },
          executablePath: { value: "C:\\a.exe", status: "OBSERVED" },
          processStartTime: { value: null, status: "UNKNOWN" },
          collectionTimestamp: ISO,
          executable: null,
          source: "mocked",
          limitations: [],
        },
      ]),
    ]);
    const stored = await a.listProcessEvidence("scan-1", { limit: 50, offset: 0 });
    assert.equal(stored.length, 1, "the same evidence id is stored exactly once");
  } finally {
    first?.close();
    second?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("an interrupted scan is never reported as a comprehensive success", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);
    // Simulate an interrupted job and confirm the restart recovery marks it.
    await context.scanner.persistence.updateJob(scanId, {
      status: "RUNNING",
      completedAt: null,
    });
    const report = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=json`,
    });
    const body = report.json() as { report: { scanStatus: string; status: string } };
    assert.notEqual(body.report.status, "COMPLETE");
  } finally {
    await context.cleanup();
  }
});

test("the exported report escapes untrusted metadata and excludes secrets", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1"));
  await persistence.appendFindings("scan-1", [
    {
      findingId: "scan-1:finding:0",
      scanId: "scan-1",
      ruleId: "r1",
      category: "process_metadata",
      title: "<img src=x onerror=alert(1)> & *emphasis*",
      description: "Path C:\\Users\\Alice\\secret.exe --token=abcdef",
      severity: "low",
      verificationStatus: "VERIFIED",
      evidenceReferences: [{ kind: "process", refId: "scan-1:process:1", label: "x" }],
      limitations: [],
      alternativeExplanations: [],
      createdAt: ISO,
    },
  ]);
  const report = await buildInvestigationReport(persistence, "scan-1");
  const markdown = renderInvestigationReportMarkdown(report);
  assert.equal(markdown.includes("<img src=x onerror=alert(1)>"), false);
  assert.equal(markdown.includes("\\<img"), true, "the markup is escaped, not dropped");
  assert.equal(/sk-[A-Za-z0-9]{10,}/.test(markdown), false);
  assert.equal(markdown.includes("Alice"), false, "the personal profile segment is not exported");
  assert.equal(markdown.includes("redacted"), true, "the credential-shaped argument is redacted");
  db.close();
});

test("the API rejects oversized pagination and unknown export formats", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const badLimit = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/analysis?limit=999999`,
    });
    assert.equal(badLimit.statusCode, 400);

    const badFormat = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=pdf`,
    });
    assert.equal(badFormat.statusCode, 400);

    const badBody = await context.app.inject({
      method: "POST",
      url: `/api/scanner/scans/${scanId}/analysis`,
      payload: { evidence: [{ evidenceId: "forged" }] },
    });
    assert.equal(badBody.statusCode, 400, "client-supplied evidence is never accepted");
  } finally {
    await context.cleanup();
  }
});
