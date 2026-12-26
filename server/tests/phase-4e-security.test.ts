/**
 * Phase 4E — security and reliability hardening.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLoopbackHostHeader, MAX_REQUEST_BODY_BYTES } from "../src/app.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";

test("4E: only loopback Host headers are accepted", () => {
  assert.equal(isLoopbackHostHeader("127.0.0.1:3001"), true);
  assert.equal(isLoopbackHostHeader("localhost:3001"), true);
  assert.equal(isLoopbackHostHeader("[::1]:3001"), true);
  assert.equal(isLoopbackHostHeader("evil.example.com"), false);
  assert.equal(isLoopbackHostHeader("attacker.tunnel"), false);
  assert.equal(isLoopbackHostHeader("10.0.0.5:3001"), false);
});

test("4E: a request with a foreign Host header is refused", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/scanner/capabilities",
      headers: { host: "attacker.example.com" },
    });
    assert.equal(response.statusCode, 403);
    const body = response.json() as { error: { code: string } };
    assert.equal(body.error.code, "INVALID_HOST_HEADER");
  } finally {
    await context.cleanup();
  }
});

test("4E: the loopback Host header still works", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/scanner/capabilities",
      headers: { host: "127.0.0.1:3001" },
    });
    assert.equal(response.statusCode, 200);
  } finally {
    await context.cleanup();
  }
});

test("4E: an oversized request body is refused before it is parsed", async () => {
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
      payload: { gameProfile: "free_fire", padding: "x".repeat(MAX_REQUEST_BODY_BYTES + 1024) },
    });
    assert.equal(response.statusCode, 413);
  } finally {
    await context.cleanup();
  }
});

test("4E: a malformed request is rejected with a structured error", async () => {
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
      payload: { gameProfile: "free_fire", extra: "field" },
    });
    assert.equal(response.statusCode, 400);
    const body = response.json() as { error: { code: string; details: unknown } };
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.ok(body.error.details !== undefined);
  } finally {
    await context.cleanup();
  }
});

test("4E: a repeated scan submission is queued, not duplicated", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const first = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "bgmi" },
    });
    const second = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "bgmi" },
    });
    assert.equal(first.statusCode, 202);
    assert.equal(second.statusCode, 202);
    const firstId = (first.json() as { scan: { scanId: string } }).scan.scanId;
    const secondId = (second.json() as { scan: { scanId: string } }).scan.scanId;
    assert.notEqual(firstId, secondId);
    await waitForTerminalScan(context.scanner.persistence, firstId);
    await waitForTerminalScan(context.scanner.persistence, secondId);
    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${firstId}/findings`,
    });
    const body = findings.json() as { count: number };
    assert.equal(typeof body.count, "number");
  } finally {
    await context.cleanup();
  }
});

test("4E: an API error never leaks a stack trace or an internal path", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/scan-nope/investigation",
    });
    assert.equal(response.statusCode, 404);
    const text = response.body;
    assert.equal(text.includes("at "), false);
    assert.equal(text.includes("C:\\"), false);
    assert.equal(text.includes("node_modules"), false);
  } finally {
    await context.cleanup();
  }
});

test("4E: the deterministic scan survives an AI pipeline failure", async () => {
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
    fetchImpl: (async () => {
      throw new Error("provider offline");
    }) as unknown as typeof fetch,
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "valorant" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(["COMPLETED", "COMPLETED_WITH_WARNINGS"].includes(job.status), true);

    const analysis = await context.app.inject({
      method: "POST",
      url: `/api/scanner/scans/${scanId}/analysis`,
      payload: { analysisType: "finding-analysis" },
    });
    assert.equal(analysis.statusCode >= 400, true);

    const report = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=json`,
    });
    assert.equal(report.statusCode, 200);
  } finally {
    await context.cleanup();
  }
});
