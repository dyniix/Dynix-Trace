import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readEnv } from "../src/env.ts";
import { buildApp } from "../src/app.ts";
import type {
  RawSecurityInspection,
  SecurityPostureCollector,
} from "../src/scanner/ports.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";

function rawSecurity(
  overrides: Partial<RawSecurityInspection> = {},
): RawSecurityInspection {
  return {
    observations: [
      {
        category: "DEFENDER_REAL_TIME_PROTECTION",
        label: "Real-time protection enabled",
        value: "true",
        valueStatus: "OBSERVED",
        source: "defender-status",
        completeness: "COMPLETE",
        detail: null,
        limitations: [],
      },
      {
        category: "DEFENDER_EXCLUSION",
        label: "Excluded path",
        value: "C:\\Tools",
        valueStatus: "OBSERVED",
        source: "defender-preferences",
        completeness: "COMPLETE",
        detail: "Defender exclusion type: path",
        limitations: [],
      },
      {
        category: "ANTIVIRUS_PRODUCT",
        label: "Antivirus product (Microsoft Defender)",
        value: "Microsoft Defender Antivirus",
        valueStatus: "OBSERVED",
        source: "security-center",
        completeness: "COMPLETE",
        detail: "Windows Security Center providerState=397568",
        limitations: [],
      },
    ],
    sourceStatuses: [
      { source: "defender-status", status: "AVAILABLE", detail: null },
      { source: "defender-preferences", status: "AVAILABLE", detail: null },
      { source: "security-center", status: "AVAILABLE", detail: null },
    ],
    warnings: [],
    limitations: [],
    ...overrides,
  };
}

function securityCollector(
  raw: RawSecurityInspection = rawSecurity(),
): SecurityPostureCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-security-0.0.0",
    inspectSecurity: async () => raw,
  };
}

function mockScanner(raw: RawSecurityInspection = rawSecurity()) {
  return {
    processCollector: createMockProcessCollector([mockProcessRecord()]),
    executableCollector: null,
    emulatorDiscoveryCollector: null,
    emulatorFileCollector: null,
    baselineProvider: null,
    securityCollector: securityCollector(raw),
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

test("security observations are collected, linked to the scan and never produce a cheating finding", async () => {
  let aiCalls = 0;
  const context = await createTestApp({
    fetchImpl: async () => {
      aiCalls += 1;
      throw new Error("AI provider offline");
    },
    scanner: mockScanner(),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");
    assert.equal(job.findingsCount, 0);

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/security`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      posture: {
        status: string;
        source: string;
        observationsCount: number;
        exclusionCount: number;
        inspectedAt: string;
      } | null;
      observations: { category: string; value: string | null; source: string }[];
      count: number;
    };
    assert.equal(body.posture?.status, "COMPLETED");
    assert.equal(body.posture?.source, "mocked");
    assert.equal(body.posture?.observationsCount, 3);
    assert.equal(body.posture?.exclusionCount, 1);
    assert.equal(body.count, 3);
    assert.equal(body.observations[0]?.source, "defender-status");

    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal((findings.json() as { count: number }).count, 0);
    assert.equal(aiCalls, 0);
  } finally {
    await context.cleanup();
  }
});

test("a partial security inspection is honestly reported and preserved", async () => {
  const raw = rawSecurity({
    sourceStatuses: [
      { source: "defender-status", status: "AVAILABLE", detail: null },
      {
        source: "defender-preferences",
        status: "ACCESS_DENIED",
        detail: "Access is denied.",
      },
      { source: "security-center", status: "AVAILABLE", detail: null },
    ],
    warnings: [
      {
        code: "SECURITY_SOURCE_ACCESS_DENIED",
        message: "Microsoft Defender exclusions could not be read with the current permissions.",
        occurrences: 1,
      },
    ],
    limitations: ["Defender exclusions could not be read."],
  });
  const context = await createTestApp({
    scanner: mockScanner(raw),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.warnings.some((warning) => warning.code === "SECURITY_SOURCE_ACCESS_DENIED"), true);

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/security`,
    });
    const body = response.json() as {
      posture: { status: string; sources: { source: string; status: string }[] } | null;
    };
    assert.equal(body.posture?.status, "PARTIAL");
    assert.equal(
      body.posture?.sources.find((source) => source.source === "defender-preferences")
        ?.status,
      "ACCESS_DENIED",
    );
  } finally {
    await context.cleanup();
  }
});

test("an unexpected security failure does not break process evidence or invent observations", async () => {
  const context = await createTestApp({
    scanner: {
      ...mockScanner(),
      securityCollector: {
        provenance: "mocked",
        scannerVersion: "mock-security-0.0.0",
        inspectSecurity: async () => {
          throw new Error("provider crashed");
        },
      },
    },
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.processCount, 1);
    assert.equal(job.findingsCount, 0);

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/security`,
    });
    const body = response.json() as {
      posture: { status: string; observationsCount: number } | null;
      observations: unknown[];
      count: number;
    };
    assert.equal(body.posture?.status, "FAILED");
    assert.equal(body.posture?.observationsCount, 0);
    assert.deepEqual(body.observations, []);
    assert.equal(body.count, 0);
  } finally {
    await context.cleanup();
  }
});

test("cancelling during security collection records CANCELLED, not a fabricated posture", async () => {
  let startedResolve: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    startedResolve = resolve;
  });
  const collector: SecurityPostureCollector = {
    provenance: "mocked",
    scannerVersion: "mock-security-0.0.0",
    async inspectSecurity(context) {
      startedResolve?.();
      await new Promise<never>((_, reject) => {
        context.signal?.addEventListener(
          "abort",
          () => {
            const abort = new Error("The scan was cancelled.");
            abort.name = "AbortError";
            reject(abort);
          },
          { once: true },
        );
      });
      return rawSecurity();
    },
  };
  const context = await createTestApp({
    scanner: {
      ...mockScanner(),
      securityCollector: collector,
    },
  });
  try {
    const scanId = await startScan(context);
    await started;
    const cancel = await context.app.inject({
      method: "POST",
      url: `/api/scanner/scans/${scanId}/cancel`,
      payload: {},
    });
    assert.equal(cancel.statusCode, 200);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "CANCELLED");

    const security = await context.scanner.persistence.getSecurityPosture(scanId);
    assert.equal(security, null);
    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/security`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as { posture: null; observations: unknown[]; count: number };
    assert.equal(body.posture, null);
    assert.deepEqual(body.observations, []);
    assert.equal(body.count, 0);
  } finally {
    await context.cleanup();
  }
});

test("security posture and observations survive a backend restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-security-restart-"));
  const dbPath = join(dir, "scanner.sqlite");
  const env = readEnv({}, dir);
  let scanId: string | null = null;
  try {
    const first = await buildApp({
      env,
      dbPath,
      scanner: mockScanner(),
    });
    await first.app.ready();
    const response = await first.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    scanId = (response.json() as { scan: { scanId: string } }).scan.scanId;
    const completed = await waitForTerminalScan(first.scanner.persistence, scanId);
    assert.equal(completed.status, "COMPLETED");
    await first.app.close();

    const second = await buildApp({
      env,
      dbPath,
      scanner: mockScanner(),
    });
    await second.app.ready();
    try {
      const security = await second.app.inject({
        method: "GET",
        url: `/api/scanner/scans/${scanId}/security`,
      });
      assert.equal(security.statusCode, 200);
      const body = security.json() as {
        posture: { status: string; exclusionCount: number } | null;
        observations: { label: string }[];
        count: number;
      };
      assert.equal(body.posture?.status, "COMPLETED");
      assert.equal(body.posture?.exclusionCount, 1);
      assert.equal(body.count, 3);
      assert.equal(
        body.observations.some((observation) => observation.label === "Excluded path"),
        true,
      );

      const history = await second.app.inject({
        method: "GET",
        url: "/api/scanner/scans",
      });
      const listed = history.json() as { scans: { scanId: string; status: string }[] };
      assert.equal(listed.scans.some((scan) => scan.scanId === scanId), true);
    } finally {
      await second.app.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("the security endpoint returns 404 for an unknown scan", async () => {
  const context = await createTestApp({
    scanner: mockScanner(),
  });
  try {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/scan-missing/security",
    });
    assert.equal(response.statusCode, 404);
  } finally {
    await context.cleanup();
  }
});
