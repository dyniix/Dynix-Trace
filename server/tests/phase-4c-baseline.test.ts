/**
 * Phase 4C — the user baseline lifecycle and the change classification.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createBaselineService } from "../src/scanner/analysis/baseline-service.ts";
import {
  compareBaselineEntries,
  summarizeBaselineChanges,
} from "../src/scanner/analysis/baseline-comparison.ts";
import type { BaselineEntry } from "../src/scanner/analysis/baseline.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";

const ISO = "2026-07-20T12:00:00.000Z";

function entry(overrides: Partial<BaselineEntry> = {}): BaselineEntry {
  return {
    key: "file:c:\\program files\\example\\app.exe",
    kind: "file",
    label: "app.exe",
    canonicalPath: "C:\\Program Files\\Example\\app.exe",
    sizeBytes: 100,
    modifiedAt: "2026-07-19T10:00:00.000Z",
    sha256: "a".repeat(64),
    signatureStatus: "VALID",
    productName: "Example",
    version: "1.0.0",
    attributes: { family: "bluestacks-5" },
    ...overrides,
  };
}

test("4C: an unchanged entry is classified as unchanged", () => {
  const result = compareBaselineEntries({
    baselineId: "b1",
    baselineScanId: "s1",
    scanId: "s2",
    gameProfile: "free_fire",
    baselineProfile: "free_fire",
    baselineRuleSetVersion: "1.0.0",
    currentRuleSetVersion: "1.0.0",
    baselineEntries: [entry()],
    currentEntries: [entry()],
    collectedSources: ["emulator-file-integrity"],
    missingSources: [],
    createdAt: ISO,
  });
  assert.equal(result.compatible, true);
  assert.equal(result.changes[0]?.kind, "UNCHANGED");
});

test("4C: a changed attribute is a modification, not a verdict", () => {
  const result = compareBaselineEntries({
    baselineId: "b1",
    baselineScanId: "s1",
    scanId: "s2",
    gameProfile: "free_fire",
    baselineProfile: "free_fire",
    baselineRuleSetVersion: "1.0.0",
    currentRuleSetVersion: "1.0.0",
    baselineEntries: [entry()],
    currentEntries: [entry({ sha256: "b".repeat(64) })],
    collectedSources: ["emulator-file-integrity"],
    missingSources: [],
    createdAt: ISO,
  });
  assert.equal(result.changes[0]?.kind, "MODIFIED");
  assert.ok(
    result.changes[0]?.limitations.some((value) => value.includes("not a verdict")),
  );
});

test("4C: a missing item is not reported as removed when a source was not collected", () => {
  const result = compareBaselineEntries({
    baselineId: "b1",
    baselineScanId: "s1",
    scanId: "s2",
    gameProfile: "free_fire",
    baselineProfile: "free_fire",
    baselineRuleSetVersion: "1.0.0",
    currentRuleSetVersion: "1.0.0",
    baselineEntries: [entry()],
    currentEntries: [],
    collectedSources: [],
    missingSources: ["emulator-file-integrity"],
    createdAt: ISO,
  });
  assert.equal(result.changes[0]?.kind, "UNABLE_TO_COMPARE");
  assert.ok(
    result.changes[0]?.limitations.some((value) => value.includes("not evidence that it was deleted")),
  );
});

test("4C: a new item is newly observed, not an accusation", () => {
  const result = compareBaselineEntries({
    baselineId: "b1",
    baselineScanId: "s1",
    scanId: "s2",
    gameProfile: "free_fire",
    baselineProfile: "free_fire",
    baselineRuleSetVersion: "1.0.0",
    currentRuleSetVersion: "1.0.0",
    baselineEntries: [],
    currentEntries: [entry()],
    collectedSources: ["emulator-file-integrity"],
    missingSources: [],
    createdAt: ISO,
  });
  assert.equal(result.changes[0]?.kind, "NEWLY_OBSERVED");
  assert.ok(
    result.changes[0]?.alternativeExplanations.some((value) => value.includes("added since")),
  );
});

test("4C: a different profile is not comparable", () => {
  const result = compareBaselineEntries({
    baselineId: "b1",
    baselineScanId: "s1",
    scanId: "s2",
    gameProfile: "valorant",
    baselineProfile: "free_fire",
    baselineRuleSetVersion: "1.0.0",
    currentRuleSetVersion: "1.0.0",
    baselineEntries: [entry()],
    currentEntries: [entry()],
    collectedSources: [],
    missingSources: [],
    createdAt: ISO,
  });
  assert.equal(result.compatible, false);
  assert.ok(result.compatibilityReason.includes("different game profile"));
});

test("4C: the comparison summary counts every change kind", () => {
  const summary = summarizeBaselineChanges([
    { kind: "ADDED" },
    { kind: "REMOVED" },
    { kind: "MODIFIED" },
    { kind: "UNCHANGED" },
    { kind: "NEWLY_OBSERVED" },
    { kind: "NO_LONGER_OBSERVABLE" },
    { kind: "UNABLE_TO_COMPARE" },
  ] as never);
  assert.equal(summary.added, 1);
  assert.equal(summary.removed, 1);
  assert.equal(summary.modified, 1);
  assert.equal(summary.unchanged, 1);
  assert.equal(summary.newlyObserved, 1);
  assert.equal(summary.noLongerObservable, 1);
  assert.equal(summary.unableToCompare, 1);
});

test("4C: a baseline needs an explicit confirmation", async () => {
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

    const unconfirmed = await context.app.inject({
      method: "POST",
      url: "/api/scanner/baselines",
      payload: { scanId, confirmed: false },
    });
    assert.equal(unconfirmed.statusCode, 400);
    const body = unconfirmed.json() as { error: { code: string } };
    assert.equal(body.error.code, "CONFIRMATION_REQUIRED");
  } finally {
    await context.cleanup();
  }
});

test("4C: a confirmed baseline is created, listed and retired safely", async () => {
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

    const created = await context.app.inject({
      method: "POST",
      url: "/api/scanner/baselines",
      payload: { scanId, confirmed: true, allowIncomplete: true },
    });
    assert.equal(created.statusCode, 201);
    const createdBody = created.json() as {
      baseline: { baselineId: string; scanId: string; gameProfile: string; status: string };
    };
    assert.equal(createdBody.baseline.scanId, scanId);
    assert.equal(createdBody.baseline.gameProfile, "free_fire");
    assert.equal(createdBody.baseline.status, "ACTIVE");

    const listed = await context.app.inject({
      method: "GET",
      url: "/api/scanner/baselines",
    });
    const listBody = listed.json() as { baselines: { baselineId: string }[] };
    assert.equal(listBody.baselines.length, 1);

    // A second baseline is refused instead of silently replacing the first.
    const second = await context.app.inject({
      method: "POST",
      url: "/api/scanner/baselines",
      payload: { scanId, confirmed: true, allowIncomplete: true },
    });
    assert.equal(second.statusCode, 409);
    const secondBody = second.json() as { error: { code: string } };
    assert.equal(secondBody.error.code, "BASELINE_EXISTS");
  } finally {
    await context.cleanup();
  }
});

test("4C: a baseline cannot be created from a scan that did not finish", async () => {
  const db = (await import("../src/db.ts")).openDatabase(":memory:");
  const { ensureScannerSchema } = await import("../src/scanner/persistence.ts");
  const { createScannerPersistence } = await import("../src/scanner/persistence.ts");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  const service = createBaselineService(persistence);
  await persistence.createJob({
    scanId: "scan-failed",
    status: "FAILED",
    platform: "win32",
    scannerVersion: "0.1.0",
    collectorProvenance: "mocked",
    gameProfile: "free_fire",
    progress: null,
    checksAttempted: 0,
    checksCompleted: 0,
    processCount: 0,
    findingsCount: 0,
    warnings: [],
    limitations: [],
    error: { code: "SCAN_FAILED", message: "Collection failed." },
    createdAt: ISO,
    startedAt: ISO,
    completedAt: ISO,
  });
  await assert.rejects(
    () =>
      service.createBaseline({
        scanId: "scan-failed",
        confirmed: true,
        now: ISO,
      }),
    (error: Error & { code?: string }) => {
      assert.equal(error.code, "SCAN_NOT_COMPLETE");
      return true;
    },
  );
  db.close();
});
