import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db.ts";
import {
  SCAN_MODULE_NAMES,
  parseScanModuleStatusContract,
  scanJobSchema,
  type ScanJob,
  type ScanModuleStatusRecord,
} from "../src/scanner/contracts.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";

const ISO = "2026-10-20T12:00:00.000Z";

function makeJob(scanId: string): ScanJob {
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
  });
}

function moduleRecord(
  overrides: Partial<ScanModuleStatusRecord> = {},
): ScanModuleStatusRecord {
  return {
    scanId: "scan-1",
    module: "process-inventory",
    status: "COMPLETED",
    startedAt: ISO,
    completedAt: ISO,
    durationMs: 12,
    observedCount: 3,
    checkedCount: 3,
    skippedReason: null,
    detail: "3 process record(s) collected.",
    limitations: [],
    warnings: [],
    ...overrides,
  };
}

test("the module-status contract accepts a known module and status", () => {
  const parsed = parseScanModuleStatusContract(moduleRecord());
  assert.equal(parsed.module, "process-inventory");
  assert.equal(parsed.status, "COMPLETED");
  assert.equal(parsed.durationMs, 12);
});

test("a skipped module must state why it was not performed", () => {
  assert.throws(() =>
    parseScanModuleStatusContract(
      moduleRecord({ status: "SKIPPED", skippedReason: null, completedAt: null }),
    ),
  );
});

test("an unknown module or status is rejected", () => {
  assert.throws(() =>
    parseScanModuleStatusContract(moduleRecord({ module: "unknown-module" as never })),
  );
  assert.throws(() =>
    parseScanModuleStatusContract(moduleRecord({ status: "DONE" as never })),
  );
});

test("module status writes are idempotent per scan and module and survive a restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-modules-"));
  const dbPath = join(dir, "scanner.sqlite");
  let db: ReturnType<typeof openDatabase> | null = null;
  let reopened: ReturnType<typeof openDatabase> | null = null;
  try {
    db = openDatabase(dbPath);
    ensureScannerSchema(db);
    const persistence = createScannerPersistence(db);
    await persistence.createJob(makeJob("scan-1"));
    await persistence.saveScanModuleStatus(moduleRecord());
    await persistence.saveScanModuleStatus(moduleRecord());
    await persistence.saveScanModuleStatus(
      moduleRecord({
        module: "security-posture",
        status: "SKIPPED",
        skippedReason: "No security collector is registered.",
        completedAt: ISO,
      }),
    );

    const rows = await persistence.listScanModuleStatuses("scan-1");
    assert.equal(rows.length, 2);
    assert.equal(rows.filter((row) => row.module === "process-inventory").length, 1);
    assert.equal(rows.find((row) => row.module === "security-posture")?.status, "SKIPPED");
    db.close();
    db = null;

    reopened = openDatabase(dbPath);
    ensureScannerSchema(reopened);
    const after = createScannerPersistence(reopened);
    const restored = await after.listScanModuleStatuses("scan-1");
    assert.equal(restored.length, 2);
    assert.equal(restored.find((row) => row.module === "process-inventory")?.observedCount, 3);
  } finally {
    reopened?.close();
    db?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

async function scanModuleStatuses(
  context: Awaited<ReturnType<typeof createTestApp>>,
  scanId: string,
): Promise<Map<string, ScanModuleStatusRecord>> {
  const response = await context.app.inject({
    method: "GET",
    url: `/api/scanner/scans/${scanId}/modules`,
  });
  assert.equal(response.statusCode, 200);
  const body = response.json() as {
    modules: ScanModuleStatusRecord[];
    summary: Record<string, number>;
  };
  assert.equal(body.modules.length, SCAN_MODULE_NAMES.length);
  return new Map(body.modules.map((module) => [module.module, module]));
}

test("a scan records an honest status for every module", async () => {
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
    assert.equal(job.status, "COMPLETED");

    const modules = await scanModuleStatuses(context, scanId);
    assert.equal(modules.get("process-inventory")?.status, "COMPLETED");
    assert.equal(modules.get("emulator-discovery")?.status, "SKIPPED");
    assert.equal(modules.get("emulator-file-integrity")?.status, "SKIPPED");
    assert.equal(modules.get("baseline-comparison")?.status, "SKIPPED");
    assert.equal(modules.get("security-posture")?.status, "SKIPPED");
    assert.equal(modules.get("startup-persistence")?.status, "SKIPPED");
    assert.equal(modules.get("historical-comparison")?.status, "UNAVAILABLE");

    for (const module of modules.values()) {
      if (module.status === "SKIPPED") {
        assert.ok(
          module.skippedReason !== null && module.skippedReason.length > 0,
          "a skipped module must explain itself",
        );
      }
    }
    assert.equal(modules.get("process-inventory")?.durationMs !== null, true);
    assert.equal(modules.get("process-inventory")?.observedCount, 1);
  } finally {
    await context.cleanup();
  }
});

test("a profile-skipped emulator collector is recorded as SKIPPED, never PENDING", async () => {
  let discoveryCalls = 0;
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      emulatorDiscoveryCollector: {
        provenance: "mocked",
        scannerVersion: "mock-emulator-0.0.0",
        discoverEmulators: async () => {
          discoveryCalls += 1;
          return { observations: [], sourceStatuses: [], warnings: [] };
        },
      },
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "minecraft_java" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");

    const modules = await scanModuleStatuses(context, scanId);
    const discovery = modules.get("emulator-discovery");
    assert.equal(discovery?.status, "SKIPPED");
    assert.match(discovery?.skippedReason ?? "", /not applicable/);
    assert.equal(discoveryCalls, 0);
    assert.equal([...modules.values()].some((module) => module.status === "PENDING"), false);
  } finally {
    await context.cleanup();
  }
});

test("an optional module failure is recorded as FAILED without corrupting other modules", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
      emulatorDiscoveryCollector: null,
      emulatorFileCollector: null,
      baselineProvider: null,
      startupCollector: null,
      securityCollector: {
        provenance: "mocked",
        scannerVersion: "mock-security-0.0.0",
        inspectSecurity: async () => {
          throw new Error("security provider crashed");
        },
      },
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
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.processCount, 1);

    const modules = await scanModuleStatuses(context, scanId);
    assert.equal(modules.get("security-posture")?.status, "FAILED");
    assert.equal(modules.get("process-inventory")?.status, "COMPLETED");
    assert.equal(modules.get("startup-persistence")?.status, "SKIPPED");
  } finally {
    await context.cleanup();
  }
});

test("the module status endpoint reports a structured error for an unknown scan", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
    },
  });
  try {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/scan-does-not-exist/modules",
    });
    assert.equal(response.statusCode, 404);
    const body = response.json() as { error: { code: string } };
    assert.equal(body.error.code, "SCAN_NOT_FOUND");
  } finally {
    await context.cleanup();
  }
});

test("module status is readable after a backend restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-modules-restart-"));
  const dbPath = join(dir, "scanner.sqlite");
  try {
    const first = await createTestApp({
      dbPath,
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
    const started = await first.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(first.scanner.persistence, scanId);
    await first.cleanup();

    const second = await createTestApp({ dbPath });
    const response = await second.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/modules`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as { modules: ScanModuleStatusRecord[] };
    assert.equal(body.modules.length, SCAN_MODULE_NAMES.length);
    assert.equal(
      body.modules.find((module) => module.module === "process-inventory")?.status,
      "COMPLETED",
    );
    await second.cleanup();
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
