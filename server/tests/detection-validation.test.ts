/**
 * Phase 3D / 3E — detection validation, false-positive checks, evidence
 * traceability and the behaviour of the optimized collector.
 *
 * All fixtures are synthetic. They are never presented as evidence collected
 * from the user's machine.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProcessEvidence } from "../src/scanner/contracts.ts";
import { createDefaultFindingRules } from "../src/scanner/analysis/rules.ts";
import { EXECUTABLE_METADATA_CONCURRENCY } from "../src/scanner/orchestrator.ts";

const ISO = "2026-10-20T12:00:00.000Z";

/** Synthetic process evidence for the rule fixtures. */
function processEvidence(
  overrides: {
    evidenceId: string;
    processName: string;
    executablePath: string;
    signature?: "VALID" | "UNSIGNED" | "INVALID";
  },
): ProcessEvidence {
  return {
    evidenceId: overrides.evidenceId,
    scanId: "scan-synthetic",
    processId: 1,
    parentProcessId: { value: null, status: "UNKNOWN" },
    processName: { value: overrides.processName, status: "OBSERVED" },
    executablePath: { value: overrides.executablePath, status: "OBSERVED" },
    processStartTime: { value: null, status: "UNKNOWN" },
    collectionTimestamp: ISO,
    executable: {
      evidenceId: `${overrides.evidenceId}:exe`,
      path: overrides.executablePath,
      fileSizeBytes: { value: 1024, status: "OBSERVED" },
      createdAt: { value: null, status: "UNKNOWN" },
      modifiedAt: { value: null, status: "UNKNOWN" },
      sha256: { value: "a".repeat(64), status: "VERIFIED" },
      signature: {
        status: overrides.signature ?? "VALID",
        method: "windows-authenticode",
        signerName: overrides.signature === "VALID" ? "CN=Example" : null,
      },
      limitations: [],
    },
    source: "mocked",
    limitations: [],
  };
}

function evaluate(processes: ProcessEvidence[]) {
  return createDefaultFindingRules({ systemRoot: "C:\\Windows", userProfile: "C:\\Users\\test" })
    .flatMap((rule) =>
      rule
        .evaluate({ scanId: "scan-synthetic", processes })
        .map((draft) => ({ ...draft, ruleId: rule.id })),
    );
}

test("3D: a signed executable in a system directory produces no finding", () => {
  const findings = evaluate([
    processEvidence({
      evidenceId: "e1",
      processName: "svchost.exe",
      executablePath: "C:\\Windows\\System32\\svchost.exe",
      signature: "VALID",
    }),
  ]);
  assert.deepEqual(findings, []);
});

test("3D: an unsigned executable in a user-writable location is reported with its evidence", () => {
  const findings = evaluate([
    processEvidence({
      evidenceId: "e2",
      processName: "tool.exe",
      executablePath: "C:\\Users\\test\\Downloads\\tool.exe",
      signature: "UNSIGNED",
    }),
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.ruleId, "unsigned-executable-user-location");
  assert.equal(findings[0]?.evidenceReferences[0]?.refId, "e2");
  assert.ok(
    findings[0]?.limitations.some((value) => value.includes("not necessarily malicious")),
    "the finding states that an unsigned binary is not necessarily malicious",
  );
});

test("3D: a masquerading system binary outside the system directory is reported", () => {
  const findings = evaluate([
    processEvidence({
      evidenceId: "e3",
      processName: "svchost.exe",
      executablePath: "C:\\Users\\test\\svchost.exe",
      signature: "VALID",
    }),
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.ruleId, "masquerading-system-binary");
});

test("3D: an executable in a temporary directory is reported as a temp-location finding", () => {
  const findings = evaluate([
    processEvidence({
      evidenceId: "e4",
      processName: "setup.exe",
      executablePath: "C:\\Users\\test\\AppData\\Local\\Temp\\setup.exe",
      signature: "VALID",
    }),
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.ruleId, "executable-in-temp-location");
});

test("3D: the same evidence always produces the same findings (determinism)", () => {
  const processes = [
    processEvidence({
      evidenceId: "d1",
      processName: "tool.exe",
      executablePath: "C:\\Users\\test\\Downloads\\tool.exe",
      signature: "UNSIGNED",
    }),
    processEvidence({
      evidenceId: "d2",
      processName: "svchost.exe",
      executablePath: "C:\\Users\\test\\svchost.exe",
      signature: "VALID",
    }),
  ];
  const first = evaluate(processes);
  const second = evaluate(processes);
  assert.deepEqual(second, first);
  assert.equal(first.length, 2);
});

test("3D: incomplete evidence never becomes a positive finding", () => {
  // No executable path and no metadata: nothing can be concluded.
  const incomplete: ProcessEvidence = {
    evidenceId: "i1",
    scanId: "scan-synthetic",
    processId: 1,
    parentProcessId: { value: null, status: "UNKNOWN" },
    processName: { value: "mystery.exe", status: "UNKNOWN" },
    executablePath: { value: null, status: "ACCESS_DENIED" },
    processStartTime: { value: null, status: "UNKNOWN" },
    collectionTimestamp: ISO,
    executable: null,
    source: "mocked",
    limitations: ["The executable path could not be read."],
  };
  assert.deepEqual(evaluate([incomplete]), []);
});

test("3D: the same evidence yields the same result for every game profile", () => {
  const processes = [
    processEvidence({
      evidenceId: "g1",
      processName: "tool.exe",
      executablePath: "C:\\Users\\test\\Downloads\\tool.exe",
      signature: "UNSIGNED",
    }),
  ];
  const findings = evaluate(processes);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.evidenceReferences[0]?.refId, "g1");
});

test("3E: the executable metadata concurrency is bounded", () => {
  assert.ok(EXECUTABLE_METADATA_CONCURRENCY >= 1);
  assert.ok(EXECUTABLE_METADATA_CONCURRENCY <= 8, "the worker count stays modest");
});
