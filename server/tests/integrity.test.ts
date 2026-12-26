import assert from "node:assert/strict";
import { test } from "node:test";
import {
  emulatorBaselineEntrySchema,
  emulatorFileEvidenceSchema,
  parseFileIntegrityAssessmentContract,
  type EmulatorFileEvidence,
} from "../src/scanner/contracts.ts";
import {
  evaluateFileIntegrity,
  summarizeIntegrityAssessments,
  type IntegrityEvaluationResult,
} from "../src/scanner/analysis/integrity.ts";
import {
  HASH_A,
  HASH_B,
  INSTALLATION_ID,
  SCAN_ID,
  makeBaselineEntry,
  makeBaselineState,
  makeCatalog,
  makeFileEvidence,
  makeInstallation,
} from "./support/baseline-fixtures.ts";

const CREATED_AT = "2026-10-20T00:00:00.000Z";

function evaluate(
  files: EmulatorFileEvidence[],
  entries = [makeBaselineEntry()],
  installations = [makeInstallation()],
): IntegrityEvaluationResult {
  const catalog = makeCatalog(entries);
  return evaluateFileIntegrity({
    scanId: SCAN_ID,
    files,
    installations,
    catalog,
    baselineState: makeBaselineState(catalog),
    createdAt: CREATED_AT,
  });
}

test("a complete hash matching a verified baseline produces an explicit match, not a finding", () => {
  const result = evaluate([makeFileEvidence()]);
  assert.equal(result.assessments.length, 1);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "INTEGRITY_MATCH");
  assert.equal(assessment.comparisonStatus, "MATCHED_VERIFIED");
  assert.deepEqual(assessment.baselineReferenceIds, ["fixture-bluestacks-5.4-hd-player"]);
  assert.equal(assessment.confidence, "HIGH");
  assert.equal(result.summary.matches, 1);
  assert.equal(result.findings.length, 0);
  assert.doesNotThrow(() => parseFileIntegrityAssessmentContract(assessment));
});

test("a differing complete hash is an investigation-worthy mismatch, never a cheating verdict", () => {
  const result = evaluate([makeFileEvidence()], [makeBaselineEntry({ expectedSha256: HASH_B })]);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "INTEGRITY_MISMATCH");
  assert.equal(assessment.comparisonStatus, "MISMATCHED_VERIFIED");
  assert.equal(assessment.updatePossible, false);
  const finding = result.findings.find((entry) => entry.ruleId === "integrity-verified-mismatch");
  assert.ok(finding);
  assert.equal(finding.category, "file_integrity");
  assert.equal(finding.severity, "medium");
  assert.equal(finding.integrity?.classification, "INTEGRITY_MISMATCH");
  assert.equal(finding.evidenceReferences[0]?.kind, "emulator-file");
  assert.equal(finding.evidenceReferences[0]?.refId, `${SCAN_ID}:file:0`);
  assert.equal(
    finding.alternativeExplanations.some((line) => line.includes("legitimate") || line.includes("vendor update")),
    true,
  );
  assert.equal(/cheat(er|ing) detected/i.test(finding.description), false);
});

test("a file with no applicable trusted reference is unverified, not tampered", () => {
  const catalog = makeCatalog([]);
  const result = evaluateFileIntegrity({
    scanId: SCAN_ID,
    files: [makeFileEvidence()],
    installations: [makeInstallation()],
    catalog,
    baselineState: makeBaselineState(catalog),
    createdAt: CREATED_AT,
  });
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "UNVERIFIED_FILE");
  assert.equal(assessment.comparisonStatus, "NO_REFERENCE");
  assert.equal(result.summary.unverified, 1);
  assert.equal(result.findings.some((finding) => finding.ruleId === "integrity-baseline-unavailable"), true);
  assert.equal(
    result.findings.some((finding) => finding.ruleId === "integrity-verified-mismatch"),
    false,
  );
  assert.equal(
    result.findings.some((finding) => /cheat/i.test(finding.title)),
    false,
  );
});

test("an imported unverified reference is compared informationally only", () => {
  const unverified = makeBaselineEntry({
    trustState: "USER_IMPORTED_UNVERIFIED",
    verificationMethod: "administrator-import",
    verifiedAt: null,
    confidence: "LOW",
    expectedSha256: HASH_B,
  });
  const result = evaluate([makeFileEvidence()], [unverified]);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "UNVERIFIED_FILE");
  assert.equal(assessment.comparisonStatus, "MISMATCHED_UNVERIFIED");
  assert.equal(assessment.confidence, "LOW");
  assert.equal(result.summary.mismatches, 0);
  assert.equal(result.findings.some((finding) => finding.ruleId === "integrity-verified-mismatch"), false);
  assert.equal(result.findings.some((finding) => finding.ruleId === "integrity-baseline-unavailable"), true);
});

test("incomplete hash collection is inconclusive when a verified reference exists", () => {
  const file = makeFileEvidence({
    hash: { algorithm: "sha256", value: null, state: "ACCESS_DENIED" },
    signature: {
      status: "ACCESS_DENIED",
      method: "none",
      subject: null,
      issuer: null,
      thumbprint: null,
      rawStatus: null,
      checkedAt: "2026-10-19T10:00:00.000Z",
    },
  });
  const result = evaluate([file]);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "INSUFFICIENT_EVIDENCE");
  assert.equal(assessment.comparisonStatus, "INCOMPLETE");
  assert.equal(result.findings.some((finding) => finding.ruleId === "integrity-comparison-inconclusive"), true);
});

test("a missing expected file is only reported when the baseline expected it", () => {
  const file = makeFileEvidence({
    exists: false,
    isRegularFile: false,
    fileSizeBytes: null,
    createdAt: null,
    modifiedAt: null,
    hash: { algorithm: "sha256", value: null, state: "FILE_UNAVAILABLE" },
    signature: {
      status: "FILE_MISSING",
      method: "none",
      subject: null,
      issuer: null,
      thumbprint: null,
      rawStatus: null,
      checkedAt: "2026-10-19T10:00:00.000Z",
    },
    versionInfo: { fileVersion: null, productVersion: null, productName: null, companyName: null },
  });
  const result = evaluate([file]);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "MISSING_EXPECTED_FILE");
  assert.equal(assessment.comparisonStatus, "MISSING");
  const finding = result.findings.find((entry) => entry.ruleId === "integrity-missing-expected-file");
  assert.ok(finding);
  assert.equal(finding.severity, "medium");
});

test("an inaccessible or unsafe path is inconclusive and never treated as missing", () => {
  const file = makeFileEvidence({
    path: null,
    pathValidation: "OUTSIDE_ROOT",
    exists: null,
    isRegularFile: false,
    fileSizeBytes: null,
    hash: { algorithm: "sha256", value: null, state: "FILE_UNAVAILABLE" },
    signature: {
      status: "UNKNOWN",
      method: "none",
      subject: null,
      issuer: null,
      thumbprint: null,
      rawStatus: null,
      checkedAt: "2026-10-19T10:00:00.000Z",
    },
  });
  const result = evaluate([file]);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "INSUFFICIENT_EVIDENCE");
  assert.equal(assessment.comparisonStatus, "INCOMPLETE");
  assert.equal(result.summary.missingExpected, 0);
});

test("unsigned and invalid signatures are independent signature anomalies", () => {
  const unsigned = evaluate([
    makeFileEvidence({
      signature: {
        status: "UNSIGNED",
        method: "mock",
        subject: null,
        issuer: null,
        thumbprint: null,
        rawStatus: "NotSigned",
        checkedAt: "2026-10-19T10:00:00.000Z",
      },
    }),
  ]);
  const unsignedAssessment = unsigned.assessments[0];
  assert.ok(unsignedAssessment);
  assert.equal(unsignedAssessment.signatureAnomaly, true);
  assert.equal(unsignedAssessment.classification, "INTEGRITY_MATCH");
  const unsignedFinding = unsigned.findings.find(
    (finding) => finding.ruleId === "integrity-signature-anomaly",
  );
  assert.ok(unsignedFinding);
  assert.equal(unsignedFinding.integrity?.classification, "SIGNATURE_ANOMALY");
  assert.equal(
    unsigned.findings.some((finding) => /cheat(er|ing)? detected/i.test(finding.description)),
    false,
  );

  const invalid = evaluate([
    makeFileEvidence({
      signature: {
        status: "INVALID",
        method: "mock",
        subject: "CN=BlueStack Systems, Inc.",
        issuer: "CN=Test CA",
        thumbprint: "ABC123",
        rawStatus: "HashMismatch",
        checkedAt: "2026-10-19T10:00:00.000Z",
      },
    }),
  ]);
  assert.equal(invalid.assessments[0]?.signatureAnomaly, true);
  assert.equal(
    invalid.findings.some((finding) => finding.ruleId === "integrity-signature-anomaly"),
    true,
  );
});

test("a newer file version turns a hash difference into a possible legitimate update", () => {
  const result = evaluate([
    makeFileEvidence({
      hash: { algorithm: "sha256", value: HASH_B, state: "COMPUTED" },
      versionInfo: {
        fileVersion: "5.4.80.2000",
        productVersion: "5.4.80.2000",
        productName: "BlueStacks 5",
        companyName: "BlueStack Systems, Inc.",
      },
    }),
  ]);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "LEGITIMATE_UPDATE_MISMATCH");
  assert.equal(assessment.updatePossible, true);
  const finding = result.findings.find((entry) => entry.ruleId === "integrity-version-mismatch");
  assert.ok(finding);
  assert.equal(finding.severity, "low");
  assert.equal(result.summary.updateMismatches, 1);
  assert.equal(result.summary.mismatches, 0);
});

test("two verified baselines that disagree produce a conflict, not a mismatch finding", () => {
  const entries = [
    makeBaselineEntry({ baselineEntryId: "baseline-a", expectedSha256: HASH_A }),
    makeBaselineEntry({ baselineEntryId: "baseline-b", expectedSha256: HASH_B }),
  ];
  const result = evaluate([makeFileEvidence()], entries);
  const assessment = result.assessments[0];
  assert.ok(assessment);
  assert.equal(assessment.classification, "BASELINE_CONFLICT");
  assert.equal(assessment.comparisonStatus, "CONFLICT");
  assert.equal(result.summary.conflicts, 1);
  assert.equal(result.findings.some((finding) => finding.ruleId === "integrity-baseline-conflict"), true);
  assert.equal(
    result.warnings.some((warning) => warning.code === "BASELINE_CONFLICT_DETECTED"),
    true,
  );
});

test("multiple installations and versions are compared independently", () => {
  const msiInstallation = makeInstallation({
    evidenceId: `${SCAN_ID}:emulator:msi-app-player:0`,
    family: "msi-app-player",
    productName: "MSI App Player",
    observedVersion: "5.4.100.1054",
    normalizedVersion: { major: 5, minor: 4, build: 100, revision: 1054 },
    installPath: "C:\\Program Files\\BlueStacks_msi5",
  });
  const oldInstallation = makeInstallation({
    evidenceId: `${SCAN_ID}:emulator:bluestacks-5:1`,
    observedVersion: "5.3.10.1001",
    normalizedVersion: { major: 5, minor: 3, build: 10, revision: 1001 },
  });
  const files = [
    makeFileEvidence(),
    makeFileEvidence({
      evidenceId: `${SCAN_ID}:file:1`,
      installationEvidenceId: msiInstallation.evidenceId,
      family: "msi-app-player",
      relativePath: "HD-Player.exe",
    }),
    makeFileEvidence({
      evidenceId: `${SCAN_ID}:file:2`,
      installationEvidenceId: oldInstallation.evidenceId,
    }),
  ];
  const result = evaluate(files, [makeBaselineEntry()], [
    makeInstallation(),
    msiInstallation,
    oldInstallation,
  ]);
  assert.equal(result.assessments.length, 3);
  assert.equal(result.summary.matches, 1);
  assert.equal(result.summary.unverified, 2);
  assert.equal(
    result.assessments.find((assessment) => assessment.fileEvidenceId === `${SCAN_ID}:file:2`)
      ?.comparisonStatus,
    "NO_REFERENCE",
  );
});

test("duplicate evidence is normalized exactly once", () => {
  const file = makeFileEvidence();
  const result = evaluate([file, file]);
  assert.equal(result.assessments.length, 1);
  assert.equal(result.summary.filesAssessed, 1);
  assert.equal(result.limitations.some((line) => line.includes("duplicate file evidence")), true);
  const findingIds = result.findings.map((finding) => finding.findingId);
  assert.equal(new Set(findingIds).size, findingIds.length);
});

test("incomplete file evidence can never smuggle in a computed hash", () => {
  const parsed = emulatorFileEvidenceSchema.safeParse(
    makeFileEvidence({
      exists: false,
      hash: { algorithm: "sha256", value: HASH_A, state: "COMPUTED" },
    }),
  );
  assert.equal(parsed.success, false);
});

test("malformed hashes and unsupported hash algorithms are rejected at the contract boundary", () => {
  const malformed = emulatorFileEvidenceSchema.safeParse(
    makeFileEvidence({ hash: { algorithm: "sha256", value: "not-a-hash", state: "COMPUTED" } }),
  );
  assert.equal(malformed.success, false);

  const unsupported = emulatorFileEvidenceSchema.safeParse(
    makeFileEvidence({
      hash: { algorithm: "md5", value: HASH_A, state: "COMPUTED" } as never,
    }),
  );
  assert.equal(unsupported.success, false);

  const baseline = emulatorBaselineEntrySchema.safeParse(
    makeBaselineEntry({ expectedSha256: "g".repeat(64) }),
  );
  assert.equal(baseline.success, false);
});

test("summary counts match the assessments they describe", () => {
  const result = evaluate([makeFileEvidence()]);
  const summary = summarizeIntegrityAssessments(result.assessments);
  assert.deepEqual(summary, result.summary);
  assert.equal(INSTALLATION_ID.length > 0, true);
});
