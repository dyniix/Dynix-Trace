/**
 * Phase 2D.3 — investigation reports.
 *
 * One test per numbered requirement of the Phase 2D.3 specification
 * (section 12). AI responses are mocked; no live provider call is made.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db.ts";
import {
  buildInvestigationReport,
  INVESTIGATION_REPORT_SCHEMA_VERSION,
  parseInvestigationReport,
} from "../src/scanner/analysis/investigation-report.ts";
import { renderInvestigationReportMarkdown } from "../src/scanner/analysis/investigation-report-markdown.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";
import { scanJobSchema, type ScanJob } from "../src/scanner/contracts.ts";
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

type Db = ReturnType<typeof openDatabase>;

async function seed(
  overrides: Partial<ScanJob> = {},
): Promise<{ db: Db; persistence: ReturnType<typeof createScannerPersistence> }> {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-1", overrides));
  // A previous completed scan exists so that historical comparisons can
  // reference a real job (the history table has a foreign key).
  await persistence.createJob(
    makeJob("scan-0", { createdAt: "2026-10-19T10:00:00.000Z" }),
  );
  return { db, persistence };
}

async function addModule(
  persistence: ReturnType<typeof createScannerPersistence>,
  module: string,
  status: string,
  extra: { skippedReason?: string | null; detail?: string } = {},
): Promise<void> {
  await persistence.saveScanModuleStatus({
    scanId: "scan-1",
    module: module as never,
    status: status as never,
    startedAt: ISO,
    completedAt: ISO,
    durationMs: 25,
    observedCount: 1,
    checkedCount: 1,
    skippedReason: extra.skippedReason ?? null,
    detail: extra.detail ?? `${module} detail`,
    limitations: [],
    warnings: [],
  });
}

test("2D.3 requirement 1: a report is generated from a completed scan", async () => {
  const { db, persistence } = await seed();
  await addModule(persistence, "process-inventory", "COMPLETED");
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.scanId, "scan-1");
  assert.equal(report.reportSchemaVersion, INVESTIGATION_REPORT_SCHEMA_VERSION);
  assert.equal(report.status, "COMPLETE");
  assert.equal(report.executiveSummary.completeness, "COMPLETE");
  assert.equal(report.scanCoverage.modulesCompleted.includes("process-inventory"), true);
  assert.equal(report.executiveSummary.deterministicFindingCount, 0);
  db.close();
});

test("2D.3 requirement 2: a partial scan report names the incomplete modules", async () => {
  const { db, persistence } = await seed({ status: "COMPLETED_WITH_WARNINGS" });
  await addModule(persistence, "process-inventory", "COMPLETED");
  await addModule(persistence, "startup-persistence", "PARTIAL", {
    skippedReason: "The scheduled-task action cap was reached.",
  });
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.status, "PARTIAL");
  assert.equal(report.scanCoverage.modulesPartiallyCompleted.includes("startup-persistence"), true);
  assert.equal(
    report.scanCoverage.unavailableSources.some((value) => value.includes("action cap")),
    true,
  );
  db.close();
});

test("2D.3 requirement 3: a failed scan is reported as incomplete, not as clean", async () => {
  const { db, persistence } = await seed({
    status: "FAILED",
    error: { code: "SCAN_FAILED", message: "Collection failed." },
  });
  await addModule(persistence, "process-inventory", "FAILED");
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.status, "INCOMPLETE");
  assert.equal(report.scanStatus, "FAILED");
  assert.equal(report.scanCoverage.modulesFailed.includes("process-inventory"), true);
  db.close();
});

test("2D.3 requirement 4: a cancelled scan is reported as cancelled", async () => {
  const { db, persistence } = await seed({ status: "CANCELLED" });
  await addModule(persistence, "process-inventory", "CANCELLED");
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.scanStatus, "CANCELLED");
  assert.equal(report.scanCoverage.modulesCancelled.includes("process-inventory"), true);
  db.close();
});

test("2D.3 requirement 5: a machine without an emulator is reported as such", async () => {
  const { db, persistence } = await seed();
  await addModule(persistence, "emulator-discovery", "COMPLETED", {
    detail: "0 installation(s) found",
  });
  await addModule(persistence, "emulator-file-integrity", "SKIPPED", {
    skippedReason: "No supported emulator installation was detected.",
  });
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.scanCoverage.modulesSkipped.includes("emulator-file-integrity"), true);
  assert.equal(
    report.scanCoverage.unavailableSources.some((value) =>
      value.includes("No supported emulator installation was detected"),
    ),
    true,
  );
  db.close();
});

test("2D.3 requirement 6: without a verified baseline the integrity section stays empty", async () => {
  const { db, persistence } = await seed();
  await addModule(persistence, "baseline-comparison", "SKIPPED", {
    skippedReason: "No emulator file evidence exists.",
  });
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.integrityAnalysis.baselineAvailable, false);
  assert.equal(report.integrityAnalysis.baselineStatus, null);
  assert.equal(report.integrityAnalysis.verifiedMismatches, 0);
  db.close();
});

test("2D.3 requirement 7: a trusted baseline mismatch appears with its evidence references", async () => {
  const { db, persistence } = await seed();
  await persistence.appendFindings("scan-1", [
    {
      findingId: "scan-1:finding:0",
      scanId: "scan-1",
      ruleId: "integrity-verified-mismatch",
      category: "file_integrity",
      title: "File differs from a trusted reference: HD-Player.exe",
      description: "The complete SHA-256 hash differs from a verified baseline reference.",
      severity: "medium",
      verificationStatus: "VERIFIED",
      evidenceReferences: [
        { kind: "emulator-file", refId: "scan-1:file:0", label: "HD-Player.exe" },
      ],
      limitations: ["A digest difference alone does not establish intent."],
      alternativeExplanations: ["A legitimate update may have replaced the file."],
      createdAt: ISO,
    },
  ]);
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.deterministicFindings.length, 1);
  assert.equal(report.deterministicFindings[0]?.severity, "medium");
  assert.equal(report.deterministicFindings[0]?.classification, "CONFIGURATION_OR_INTEGRITY_ANOMALY");
  assert.deepEqual(report.deterministicFindings[0]?.evidenceReferences, ["scan-1:file:0"]);
  db.close();
});

test("2D.3 requirement 8: incomplete evidence is listed as an unresolved question", async () => {
  const { db, persistence } = await seed();
  await addModule(persistence, "security-posture", "UNAVAILABLE", {
    skippedReason: "The Defender query was denied.",
  });
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.scanCoverage.modulesUnavailable.includes("security-posture"), true);
  assert.equal(
    report.unresolvedQuestions.some((question) => question.includes("security-posture")),
    true,
  );
  db.close();
});

test("2D.3 requirement 9: a first scan reports that no history exists", async () => {
  const { db, persistence } = await seed();
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.historicalChanges.comparisonAvailable, false);
  assert.equal(report.historicalChanges.previousScanId, null);
  assert.equal(
    report.historicalChanges.missingHistoricalEvidence.some((value) =>
      value.includes("No previous completed scan"),
    ),
    true,
  );
  db.close();
});

test("2D.3 requirement 10: a compatible comparison is included with both evidence ids", async () => {
  const { db, persistence } = await seed();
  // The current evidence of a change must exist in this scan, otherwise the
  // report refuses to present it as a real reference.
  await persistence.appendEmulatorFileEvidence("scan-1", [
    {
      evidenceId: "scan-1:file:0",
      scanId: "scan-1",
      installationEvidenceId: "scan-1:emulator:bluestacks-5:0",
      family: "bluestacks-5",
      relativePath: "HD-Player.exe",
      fileName: "HD-Player.exe",
      fileExtension: ".exe",
      path: "C:\\Program Files\\BlueStacks_nxt\\HD-Player.exe",
      pathValidation: "WITHIN_ROOT",
      exists: true,
      isRegularFile: true,
      fileSizeBytes: 1234,
      createdAt: "2026-10-19T10:00:00.000Z",
      modifiedAt: "2026-10-19T10:00:00.000Z",
      hash: { algorithm: "sha256", value: "b".repeat(64), state: "COMPUTED" },
      signature: {
        status: "VALID",
        method: "windows-authenticode",
        subject: "CN=BlueStack Systems, Inc.",
        issuer: "CN=Test CA",
        thumbprint: "ABC123",
        rawStatus: "Valid",
        checkedAt: "2026-10-19T10:00:00.000Z",
      },
      versionInfo: {
        fileVersion: "5.4.70.1001",
        productVersion: "5.4.70.1001",
        productName: "BlueStacks 5",
        companyName: "BlueStack Systems, Inc.",
      },
      collectedAt: "2026-10-19T10:00:00.000Z",
      collectionMethod: "mock",
      source: "mocked",
      limitations: [],
    },
  ]);
  await persistence.saveHistoryComparison(
    "scan-1",
    {
      comparisonId: "scan-1:history",
      scanId: "scan-1",
      previousScanId: "scan-0",
      status: "PARTIAL",
      previousPlatform: "win32",
      previousScannerVersion: "0.1.0",
      previousCollectorProvenance: "windows-native",
      previousCompletedAt: "2026-10-19T10:00:00.000Z",
      domains: [],
      changeCount: 1,
      changesTruncated: false,
      limitations: ["A startup entry or task limit was reached; additions and removals are not asserted."],
      comparedAt: ISO,
      createdAt: ISO,
    },
    [
      {
        changeId: "scan-1:history:0",
        scanId: "scan-1",
        previousScanId: "scan-0",
        category: "FILE_HASH_CHANGED",
        domain: "emulator-files",
        evidenceKind: "emulator-file",
        matchStatus: "MATCHED",
        itemKey: "HD-Player.exe",
        itemLabel: "HD-Player.exe",
        source: "emulator-files/bluestacks-5",
        previousEvidenceId: "scan-0:file:0",
        currentEvidenceId: "scan-1:file:0",
        previousValue: "sha256:aaa",
        currentValue: "sha256:bbb",
        explanation: "The digest differs between the two scans.",
        alternativeExplanations: ["A legitimate update may have replaced the file."],
        limitations: ["A digest difference does not establish a cause."],
        previousObservedAt: "2026-10-19T10:00:00.000Z",
        currentObservedAt: ISO,
        createdAt: ISO,
      },
    ],
  );
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.historicalChanges.comparisonStatus, "PARTIAL");
  assert.equal(report.historicalChanges.changes.length, 1);
  assert.equal(report.historicalChanges.changes[0]?.previousEvidenceId, "scan-0:file:0");
  assert.equal(report.historicalChanges.changes[0]?.currentEvidenceId, "scan-1:file:0");
  assert.equal(
    report.historicalChanges.changesNotEvaluated.some((value) => value.includes("not asserted")),
    true,
  );
  db.close();
});

test("2D.3 requirement 11: an incompatible scope is reported as incompatible", async () => {
  const { db, persistence } = await seed();
  await persistence.saveHistoryComparison(
    "scan-1",
    {
      comparisonId: "scan-1:history",
      scanId: "scan-1",
      previousScanId: "scan-0",
      status: "INCOMPATIBLE",
      previousPlatform: "linux",
      previousScannerVersion: "0.1.0",
      previousCollectorProvenance: "windows-native",
      previousCompletedAt: "2026-10-19T10:00:00.000Z",
      domains: [],
      changeCount: 0,
      changesTruncated: false,
      limitations: ["The scans used different collector provenance."],
      comparedAt: ISO,
      createdAt: ISO,
    },
    [],
  );
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.historicalChanges.comparisonStatus, "INCOMPATIBLE");
  assert.equal(report.historicalChanges.changes.length, 0);
  db.close();
});

test("2D.3 requirement 12: an unavailable AI analysis produces a deterministic report", async () => {
  const { db, persistence } = await seed();
  await addModule(persistence, "process-inventory", "COMPLETED");
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.aiInterpretations.length, 0);
  assert.equal(report.executiveSummary.aiAnalysisAvailable, false);
  assert.equal(report.methodology.aiProvider, null);
  assert.equal(
    report.methodology.evidenceSelectionLimitations.some((value) =>
      value.includes("No AI analysis was requested"),
    ),
    true,
  );
  db.close();
});

test("2D.3 requirement 13 and 14: a stored AI analysis is included as advisory content", async () => {
  const { db, persistence } = await seed();
  await persistence.saveScanModuleStatus({
    scanId: "scan-1",
    module: "process-inventory",
    status: "COMPLETED",
    startedAt: ISO,
    completedAt: ISO,
    durationMs: 10,
    observedCount: 1,
    checkedCount: 1,
    skippedReason: null,
    detail: "1 process record collected.",
    limitations: [],
    warnings: [],
  });
  await persistence.saveScanAnalysis({
    analysisId: "analysis-1",
    scanId: "scan-1",
    analysisType: "finding-analysis",
    provider: "custom",
    model: "test-model",
    promptVersion: 1,
    schemaVersion: 1,
    evidenceIds: ["module:process-inventory"],
    status: "COMPLETED",
    result: {
      advisory: true,
      summary: "The observed digest differs; the cause is not established.",
      interpretationCertainty: "LOW",
      statements: [],
      possibleExplanations: [],
      alternativeLegitimateExplanations: ["A legitimate update."],
      uncertainties: ["The update history is unknown."],
      missingInformation: [],
      evidenceIds: ["module:process-inventory"],
      findingIds: [],
      nextSteps: [],
      coverageLimitations: [],
      disagreements: [],
    },
    errorCode: null,
    errorMessage: null,
    createdAt: ISO,
    completedAt: ISO,
  });
  const report = await buildInvestigationReport(persistence, "scan-1");
  assert.equal(report.aiInterpretations.length, 1);
  assert.equal(report.aiInterpretations[0]?.advisory, true);
  assert.equal(report.executiveSummary.aiAnalysisAvailable, true);
  assert.equal(report.methodology.aiProvider, "custom");
  assert.deepEqual(report.aiInterpretations[0]?.evidenceIds, ["module:process-inventory"]);
  db.close();
});

test("2D.3 requirement 15: deterministic facts are unchanged by report generation", async () => {
  const { db, persistence } = await seed();
  await persistence.appendFindings("scan-1", [
    {
      findingId: "scan-1:finding:0",
      scanId: "scan-1",
      ruleId: "integrity-verified-mismatch",
      category: "file_integrity",
      title: "File differs",
      description: "Digest differs.",
      severity: "medium",
      verificationStatus: "VERIFIED",
      evidenceReferences: [{ kind: "emulator-file", refId: "scan-1:file:0", label: "x" }],
      limitations: [],
      alternativeExplanations: [],
      createdAt: ISO,
    },
  ]);
  const before = await persistence.listFindings("scan-1");
  await buildInvestigationReport(persistence, "scan-1");
  const after = await persistence.listFindings("scan-1");
  assert.deepEqual(after, before);
  db.close();
});

test("2D.3 requirement 16: the report validates against its schema", async () => {
  const { db, persistence } = await seed();
  const report = await buildInvestigationReport(persistence, "scan-1");
  const parsed = parseInvestigationReport(JSON.parse(JSON.stringify(report)));
  assert.equal(parsed.reportId, report.reportId);
  assert.throws(() => parseInvestigationReport({ reportId: "x" }));
  db.close();
});

test("2D.3 requirement 17: the JSON export round-trips through the schema", async () => {
  const { db, persistence } = await seed();
  const report = await buildInvestigationReport(persistence, "scan-1");
  const roundTrip = parseInvestigationReport(JSON.parse(JSON.stringify(report)));
  assert.deepEqual(roundTrip, report);
  db.close();
});

test("2D.3 requirement 18: the Markdown export escapes collected metadata", async () => {
  const { db, persistence } = await seed();
  await persistence.appendFindings("scan-1", [
    {
      findingId: "scan-1:finding:0",
      scanId: "scan-1",
      ruleId: "r1",
      category: "process_metadata",
      title: "Title with <script>alert(1)</script> and *markdown*",
      description: "Path C:\\Users\\Alice\\tool.exe",
      severity: "low",
      verificationStatus: "VERIFIED",
      evidenceReferences: [{ kind: "process", refId: "scan-1:process:1", label: "tool.exe" }],
      limitations: [],
      alternativeExplanations: [],
      createdAt: ISO,
    },
  ]);
  const report = await buildInvestigationReport(persistence, "scan-1");
  const markdown = renderInvestigationReportMarkdown(report);
  assert.equal(markdown.includes("<script>"), false);
  assert.equal(markdown.includes("\\*markdown\\*"), true);
  assert.equal(markdown.includes("DYNIX TRACE — Investigation Report"), true);
  assert.equal(markdown.includes(`Report schema version: ${report.reportSchemaVersion}`), true);
  db.close();
});

test("2D.3 requirement 20: the report contains no secret material", async () => {
  const { db, persistence } = await seed();
  const report = await buildInvestigationReport(persistence, "scan-1");
  const markdown = renderInvestigationReportMarkdown(report);
  assert.equal(/sk-[A-Za-z0-9]{10,}/.test(markdown), false);
  assert.equal(markdown.toLowerCase().includes("api key"), false);
  db.close();
});

test("2D.3 requirement 21: the report persists and survives a restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-2d3-restart-"));
  const dbPath = join(dir, "scanner.sqlite");
  let db: Db | null = null;
  let reopened: Db | null = null;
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
    const stored = await after.getInvestigationReport("scan-1", INVESTIGATION_REPORT_SCHEMA_VERSION);
    assert.equal(stored?.reportId, report.reportId);
  } finally {
    reopened?.close();
    db?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("2D.3 requirement 22: a repeated generation request does not duplicate the report", async () => {
  const { db, persistence } = await seed();
  const first = await buildInvestigationReport(persistence, "scan-1");
  await persistence.saveInvestigationReport(first);
  const second = await buildInvestigationReport(persistence, "scan-1");
  await persistence.saveInvestigationReport(second);
  const stored = await persistence.getInvestigationReport("scan-1", INVESTIGATION_REPORT_SCHEMA_VERSION);
  assert.equal(stored?.reportId, first.reportId);
  db.close();
});

test("2D.3 requirement 23: the API reports a missing scan and supports both formats", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const missing = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/scan-nope/investigation",
    });
    assert.equal(missing.statusCode, 404);

    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const json = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=json`,
    });
    assert.equal(json.statusCode, 200);
    const body = json.json() as { report: { scanId: string; reportSchemaVersion: number } };
    assert.equal(body.report.scanId, scanId);
    assert.equal(body.report.reportSchemaVersion, INVESTIGATION_REPORT_SCHEMA_VERSION);

    const markdown = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=markdown`,
    });
    assert.equal(markdown.statusCode, 200);
    assert.match(String(markdown.headers["content-type"]), /text\/markdown/);
    assert.match(markdown.body, /DYNIX TRACE — Investigation Report/);
  } finally {
    await context.cleanup();
  }
});

test("2D.3 requirement 24: an unsupported export format is rejected", async () => {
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
    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=pdf`,
    });
    assert.equal(response.statusCode, 400);
    const body = response.json() as { error: { code: string } };
    assert.equal(body.error.code, "VALIDATION_ERROR");
  } finally {
    await context.cleanup();
  }
});
