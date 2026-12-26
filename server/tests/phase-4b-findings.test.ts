/**
 * Phase 4B — explainable findings: classifications, confidence, structured
 * explanations and evidence traceability.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Finding } from "../src/scanner/contracts.ts";
import {
  classifyFinding,
  confidenceForFinding,
  explainFinding,
  explainFindings,
} from "../src/scanner/analysis/finding-explanation.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    findingId: "scan-1:finding:0",
    scanId: "scan-1",
    ruleId: "unsigned-executable-user-location",
    category: "file_integrity",
    title: "Unsigned executable in a user-writable location",
    description: "The executable at C:\\Users\\test\\tool.exe has no valid signature.",
    severity: "high",
    verificationStatus: "OBSERVED",
    evidenceReferences: [{ kind: "executable", refId: "scan-1:process:7", label: "tool.exe" }],
    limitations: ["An unsigned binary is not necessarily malicious."],
    alternativeExplanations: ["Many legitimate tools are unsigned."],
    gameProfile: "free_fire",
    ruleSetVersion: "1.0.0",
    createdAt: "2026-07-20T10:00:00.000Z",
    ...overrides,
  } as Finding;
}

test("4B: a finding carries a classification, a confidence and its basis", () => {
  const explained = explainFinding(finding());
  assert.equal(explained.classification, "CONFIGURATION_OR_INTEGRITY_ANOMALY");
  assert.equal(explained.confidence, "HIGH");
  assert.ok(explained.confidenceBasis.length > 0);
  assert.equal(explained.ruleVersion, "1.0.0");
  assert.equal(explained.gameProfile, "free_fire");
  assert.equal(explained.ruleExecutionStatus, "EVALUATED");
});

test("4B: severity and confidence stay separate", () => {
  const lowConfidenceHighSeverity = explainFinding(
    finding({ severity: "high", verificationStatus: "UNKNOWN" }),
  );
  assert.equal(lowConfidenceHighSeverity.severity, "high");
  assert.equal(lowConfidenceHighSeverity.confidence, "LOW");
});

test("4B: the explanation states what cannot be concluded", () => {
  const explained = explainFinding(finding());
  assert.ok(explained.explanation.observed.length > 0);
  assert.equal(explained.explanation.rule, "unsigned-executable-user-location");
  assert.ok(explained.explanation.notConcluded.length > 0);
  assert.ok(explained.explanation.nextStep.length > 0);
  assert.ok(
    explained.explanation.notConcluded.some((value) => value.includes("not proof")),
    "the explanation refuses the cheating conclusion",
  );
});

test("4B: a suspicious observation is never classified as a proven violation", () => {
  const masquerade = explainFinding(
    finding({ ruleId: "masquerading-system-binary", category: "process_metadata" }),
  );
  assert.equal(masquerade.classification, "SUSPICIOUS_EVIDENCE_REQUIRING_REVIEW");
  assert.notEqual(
    masquerade.classification,
    "STRONGLY_SUPPORTED_RULE_VIOLATION",
  );
  assert.ok(
    masquerade.explanation.notConcluded.some((value) => value.includes("does not prove")),
  );
});

test("4B: an unknown verification status is an inconclusive observation", () => {
  assert.equal(
    classifyFinding({ ruleId: "unknown-rule", verificationStatus: "UNKNOWN" }),
    "INCONCLUSIVE_OBSERVATION",
  );
  assert.equal(
    confidenceForFinding({ ruleId: "unknown-rule", verificationStatus: "UNKNOWN" }).level,
    "LOW",
  );
});

test("4B: explanations are deterministic for identical findings", () => {
  const first = explainFindings([finding(), finding({ findingId: "scan-1:finding:1" })]);
  const second = explainFindings([finding(), finding({ findingId: "scan-1:finding:1" })]);
  assert.deepEqual(second, first);
});

test("4B: the findings API returns the deterministic rows and their explanation", async () => {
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
      payload: { gameProfile: "valorant" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      findings: unknown[];
      explained: { findingId: string; classification: string; confidence: string }[];
      count: number;
    };
    assert.equal(body.count, body.findings.length);
    assert.equal(body.explained.length, body.findings.length);
    for (const explained of body.explained) {
      assert.ok(explained.classification.length > 0);
      assert.ok(["LOW", "MODERATE", "HIGH"].includes(explained.confidence));
    }
  } finally {
    await context.cleanup();
  }
});

test("4B: the investigation report carries the classification and the coverage", async () => {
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
      payload: { gameProfile: "minecraft_java" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=json`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      report: {
        coverage: { sourceId: string; status: string }[];
        deterministicFindings: unknown[];
        gameProfile: string;
      };
    };
    assert.equal(body.report.gameProfile, "minecraft_java");
    assert.ok(body.report.coverage.length >= 5);
    assert.equal(
      body.report.coverage.some((record) => record.sourceId === "emulator-installation"),
      true,
    );
  } finally {
    await context.cleanup();
  }
});
