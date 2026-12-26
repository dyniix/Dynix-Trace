import assert from "node:assert/strict";
import { test } from "node:test";
import { STARTUP_SOURCE_NAMES, type StartupEntry } from "../src/scanner/contracts.ts";
import type {
  RawStartupInspection,
  StartupPersistenceCollector,
} from "../src/scanner/ports.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";

function rawStartup(overrides: Partial<RawStartupInspection> = {}): RawStartupInspection {
  return {
    entries: [
      {
        source: "registry-hkcu-run",
        category: "REGISTRY_RUN",
        entryType: "REGISTRY_VALUE",
        name: "DefinitelyCheat",
        location: "HKCU Run",
        command: '"C:\\Tools\\DefinitelyCheat.exe" --token=secret-value',
        sourceApi: "PowerShell/Registry",
      },
      {
        source: "startup-folder-user",
        category: "STARTUP_FOLDER",
        entryType: "SHORTCUT",
        name: "Demo.lnk",
        location: "Per-user Startup folder",
        command: '"C:\\Tools\\demo.exe" --background',
        executablePath: "C:\\Tools\\demo.exe",
        arguments: "--background",
      },
    ],
    sourceStatuses: STARTUP_SOURCE_NAMES.map((source) => ({
      source,
      status: "AVAILABLE" as const,
      detail: null,
    })),
    warnings: [],
    limitations: [],
    ...overrides,
  };
}

function startupCollector(
  raw: RawStartupInspection = rawStartup(),
): StartupPersistenceCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-startup-0.0.0",
    inspectStartup: async () => raw,
  };
}

function mockScanner(
  raw: RawStartupInspection = rawStartup(),
  overrideCollector?: StartupPersistenceCollector,
) {
  return {
    processCollector: createMockProcessCollector([mockProcessRecord()]),
    executableCollector: null,
    emulatorDiscoveryCollector: null,
    emulatorFileCollector: null,
    baselineProvider: null,
    securityCollector: null,
    startupCollector: overrideCollector ?? startupCollector(raw),
  };
}

async function startScan(context: Awaited<ReturnType<typeof createTestApp>>): Promise<string> {
  const started = await context.app.inject({
    method: "POST",
    url: "/api/scanner/scans",
    payload: { gameProfile: "free_fire" },
  });
  assert.equal(started.statusCode, 202);
  return (started.json() as { scan: { scanId: string } }).scan.scanId;
}

test("startup evidence is collected, persisted and never becomes a cheating finding", async () => {
  const context = await createTestApp({ scanner: mockScanner() });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(
      job.warnings.some((warning) => warning.code === "STARTUP_COMMAND_REDACTED"),
      true,
    );
    assert.equal(job.findingsCount, 0);

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/startup?limit=1&offset=0`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      inspection: {
        status: string;
        source: string;
        entryCount: number;
        sources: { source: string; status: string }[];
      } | null;
      entries: StartupEntry[];
      count: number;
      limit: number;
      offset: number;
    };
    assert.equal(body.inspection?.status, "COMPLETED");
    assert.equal(body.inspection?.source, "mocked");
    assert.equal(body.inspection?.entryCount, 2);
    assert.equal(body.count, 2);
    assert.equal(body.entries.length, 1);
    assert.equal(body.entries[0]?.name, "DefinitelyCheat");
    assert.equal(body.entries[0]?.executablePath, "C:\\Tools\\DefinitelyCheat.exe");
    assert.doesNotMatch(body.entries[0]?.command ?? "", /secret-value/);
    assert.match(body.entries[0]?.command ?? "", /\[REDACTED\]/);

    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal((findings.json() as { count: number }).count, 0);

    const stored = await context.scanner.persistence.getStartupInspection(scanId);
    assert.equal(stored?.entryCount, 2);
    await context.scanner.persistence.saveStartupInspection(scanId, stored!);
    await context.scanner.persistence.appendStartupEntries(scanId, body.entries);
    const idempotent = await context.scanner.persistence.listStartupEntries(scanId, {
      limit: 200,
      offset: 0,
    });
    assert.equal(idempotent.length, 2);
  } finally {
    await context.cleanup();
  }
});

test("a partial startup inspection keeps access-denied state and does not fail the scan", async () => {
  const raw = rawStartup({
    sourceStatuses: STARTUP_SOURCE_NAMES.map((source) => ({
      source,
      status: source === "registry-hklm-run" ? ("ACCESS_DENIED" as const) : ("AVAILABLE" as const),
      detail: source === "registry-hklm-run" ? "Access is denied." : null,
    })),
    warnings: [
      {
        code: "STARTUP_SOURCE_ACCESS_DENIED",
        message: "The machine-wide Run key could not be read.",
        occurrences: 1,
      },
    ],
  });
  const context = await createTestApp({ scanner: mockScanner(raw) });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(
      job.warnings.some((warning) => warning.code === "STARTUP_SOURCE_ACCESS_DENIED"),
      true,
    );

    const body = (
      await context.app.inject({
        method: "GET",
        url: `/api/scanner/scans/${scanId}/startup`,
      })
    ).json() as {
      inspection: { status: string; sources: { source: string; status: string }[] } | null;
    };
    assert.equal(body.inspection?.status, "PARTIAL");
    assert.equal(
      body.inspection?.sources.find((source) => source.source === "registry-hklm-run")?.status,
      "ACCESS_DENIED",
    );
  } finally {
    await context.cleanup();
  }
});

test("an unexpected startup failure is isolated and no empty successful result is claimed", async () => {
  const collector: StartupPersistenceCollector = {
    provenance: "mocked",
    scannerVersion: "mock-startup-0.0.0",
    inspectStartup: async () => {
      throw new Error("mocked provider broke");
    },
  };
  const context = await createTestApp({ scanner: mockScanner(rawStartup(), collector) });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.processCount, 1);
    assert.equal(job.findingsCount, 0);
    assert.equal(
      job.warnings.some((warning) => warning.code === "STARTUP_INSPECTION_FAILED"),
      true,
    );

    const body = (
      await context.app.inject({
        method: "GET",
        url: `/api/scanner/scans/${scanId}/startup`,
      })
    ).json() as {
      inspection: { status: string; entryCount: number } | null;
      entries: StartupEntry[];
    };
    assert.equal(body.inspection?.status, "FAILED");
    assert.equal(body.inspection?.entryCount, 0);
    assert.equal(body.entries.length, 0);
  } finally {
    await context.cleanup();
  }
});

test("cancelling a scan during startup inspection cancels the job and stores no posture", async () => {
  let startedResolve: (() => void) | null = null;
  const started = new Promise<void>((resolve) => {
    startedResolve = resolve;
  });
  const collector: StartupPersistenceCollector = {
    provenance: "mocked",
    scannerVersion: "mock-startup-0.0.0",
    inspectStartup: async ({ signal }) => {
      startedResolve?.();
      return new Promise<RawStartupInspection>((_resolve, reject) => {
        const abort = (): void => {
          const error = new Error("The scan was cancelled.");
          error.name = "AbortError";
          reject(error);
        };
        if (signal?.aborted) abort();
        else signal?.addEventListener("abort", abort, { once: true });
      });
    },
  };
  const context = await createTestApp({ scanner: mockScanner(rawStartup(), collector) });
  try {
    const scanId = await startScan(context);
    await started;
    const cancelled = await context.app.inject({
      method: "POST",
      url: `/api/scanner/scans/${scanId}/cancel`,
    });
    assert.equal(cancelled.statusCode, 200);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "CANCELLED");
    assert.equal(await context.scanner.persistence.getStartupInspection(scanId), null);

    const body = (
      await context.app.inject({
        method: "GET",
        url: `/api/scanner/scans/${scanId}/startup`,
      })
    ).json() as { inspection: unknown; entries: unknown[]; count: number };
    assert.equal(body.inspection, null);
    assert.equal(body.entries.length, 0);
    assert.equal(body.count, 0);
  } finally {
    await context.cleanup();
  }
});

test("startup API validation and missing scans return explicit errors", async () => {
  const context = await createTestApp({ scanner: mockScanner() });
  try {
    const missing = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/scan-missing/startup",
    });
    assert.equal(missing.statusCode, 404);

    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const invalid = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/startup?limit=0`,
    });
    assert.equal(invalid.statusCode, 400);
    const tooBig = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/startup?offset=-1`,
    });
    assert.equal(tooBig.statusCode, 400);
  } finally {
    await context.cleanup();
  }
});

test("a scan with no startup collector reports no inspection rather than an empty success", async () => {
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
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const body = (
      await context.app.inject({
        method: "GET",
        url: `/api/scanner/scans/${scanId}/startup`,
      })
    ).json() as { inspection: unknown; entries: unknown[]; count: number };
    assert.equal(body.inspection, null);
    assert.equal(body.entries.length, 0);
    assert.equal(body.count, 0);
  } finally {
    await context.cleanup();
  }
});
