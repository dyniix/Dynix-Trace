import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  BaselineLoadResult,
  BaselineProvider,
  EmulatorDiscoveryCollector,
  EmulatorFileCollector,
  RawEmulatorDiscovery,
  RawEmulatorFileRecord,
} from "../src/scanner/ports.ts";
import type {
  BaselineState,
  EmulatorBaselineEntry,
  EmulatorFileEvidence,
  EmulatorInstallationEvidence,
  Finding,
} from "../src/scanner/contracts.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
import {
  HASH_A,
  HASH_B,
  makeBaselineEntry,
  makeBaselineState,
  makeCatalog,
  makeFileEvidence,
} from "./support/baseline-fixtures.ts";
import { createTestApp, waitForTerminalScan, type TestContext } from "./helpers.ts";

const AVAILABLE_SOURCES = [
  { source: "registry-hklm-64", available: true },
  { source: "registry-hklm-32", available: true },
  { source: "registry-hkcu", available: true },
  { source: "registry-hkcu-32", available: true },
  { source: "known-install-location", available: true },
] as const;

const MOCK_COLLECTOR = () =>
  createMockProcessCollector([mockProcessRecord({ processId: 100 })]);

function discoveryCollector(observations: RawEmulatorDiscovery["observations"]): EmulatorDiscoveryCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-0.0.0",
    discoverEmulators: async () => ({
      observations,
      sourceStatuses: [...AVAILABLE_SOURCES],
      warnings: [],
    }),
  };
}

const BLUESTACKS_OBSERVATION = {
  family: "bluestacks-5",
  source: "registry-hklm-64",
  displayName: "BlueStacks 5",
  observedVersion: "5.4.70.1001",
  installPath: "C:\\Program Files\\BlueStacks_nxt",
  registryKey: "BlueStacks_nxt",
} as const;

const SECOND_OBSERVATION = {
  ...BLUESTACKS_OBSERVATION,
  installPath: "D:\\BlueStacks",
} as const;

function toRawFile(
  file: EmulatorFileEvidence,
  installation: EmulatorInstallationEvidence,
  overrides: Partial<RawEmulatorFileRecord> = {},
): RawEmulatorFileRecord {
  return {
    installationEvidenceId: installation.evidenceId,
    family: installation.family,
    relativePath: file.relativePath,
    path: file.path,
    pathValidation: file.pathValidation,
    exists: file.exists,
    isRegularFile: file.isRegularFile,
    fileSizeBytes: file.fileSizeBytes,
    createdAt: file.createdAt,
    modifiedAt: file.modifiedAt,
    hash: file.hash,
    signature: file.signature,
    versionInfo: file.versionInfo,
    collectedAt: file.collectedAt,
    limitations: file.limitations,
    ...overrides,
  };
}

function fileCollector(
  build: (installations: readonly EmulatorInstallationEvidence[]) => RawEmulatorFileRecord[],
  warnings: { code: "EMULATOR_FILE_ACCESS_DENIED"; message: string; occurrences: 1 }[] = [],
): EmulatorFileCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-0.0.0",
    async collectEmulatorFiles({ installations }) {
      const records = build(installations);
      return {
        records,
        installationsConsidered: installations.length,
        filesSelected: records.length,
        filesInspected: records.length,
        warnings,
        limitations: [],
      };
    },
  };
}

function providerFor(entries: EmulatorBaselineEntry[]): BaselineProvider {
  const catalog = makeCatalog(entries);
  const state: BaselineState = makeBaselineState(catalog);
  const result: BaselineLoadResult = { catalog, state, warnings: [] };
  return { loadBaselines: async () => result };
}

async function startScan(context: TestContext): Promise<string> {
  const started = await context.app.inject({
    method: "POST",
    url: "/api/scanner/scans",
    payload: { gameProfile: "free_fire" },
  });
  assert.equal(started.statusCode, 202);
  return (started.json() as { scan: { scanId: string } }).scan.scanId;
}

async function getJson<T>(context: TestContext, url: string): Promise<T> {
  const response = await context.app.inject({ method: "GET", url });
  assert.equal(response.statusCode, 200);
  return response.json() as T;
}

type EmulatorBody = {
  discovery: { status: string; installationsFound: number } | null;
  installations: EmulatorInstallationEvidence[];
  count: number;
};

type EmulatorFilesBody = {
  files: EmulatorFileEvidence[];
  count: number;
};

type IntegrityBody = {
  baseline: BaselineState | null;
  assessments: {
    relativePath: string;
    classification: string;
    comparisonStatus: string;
    fileEvidenceId: string;
  }[];
  summary: {
    filesAssessed: number;
    matches: number;
    mismatches: number;
    unverified: number;
    missingExpected: number;
    collectionWarnings: number;
  };
};

test("workflow: no supported emulator completes honestly without inventing files", async () => {
  let fileCalls = 0;
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: discoveryCollector([]),
      emulatorFileCollector: {
        provenance: "mocked",
        scannerVersion: "mock-0.0.0",
        async collectEmulatorFiles() {
          fileCalls += 1;
          return { records: [], warnings: [], limitations: [] };
        },
      },
      baselineProvider: providerFor([]),
    },
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");
    assert.equal(job.processCount, 1);

    const emulators = await getJson<EmulatorBody>(
      context,
      `/api/scanner/scans/${scanId}/emulators`,
    );
    assert.equal(emulators.discovery?.status, "COMPLETED");
    assert.equal(emulators.discovery?.installationsFound, 0);
    assert.equal(emulators.count, 0);

    const files = await getJson<EmulatorFilesBody>(
      context,
      `/api/scanner/scans/${scanId}/emulator-files`,
    );
    assert.equal(files.count, 0);
    assert.equal(fileCalls, 0);

    const integrity = await getJson<IntegrityBody>(
      context,
      `/api/scanner/scans/${scanId}/integrity`,
    );
    assert.equal(integrity.baseline, null);
    assert.equal(integrity.summary.filesAssessed, 0);

    const findings = await getJson<{ findings: Finding[] }>(
      context,
      `/api/scanner/scans/${scanId}/findings`,
    );
    assert.equal(
      findings.findings.some((finding) => finding.category === "file_integrity"),
      false,
    );

    const history = await getJson<{ scans: { scanId: string }[] }>(context, "/api/scanner/scans");
    assert.equal(history.scans.some((scan) => scan.scanId === scanId), true);
  } finally {
    await context.cleanup();
  }
});

test("workflow: two installations flow through discovery, file evidence, verified baseline and linked findings", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: discoveryCollector([
        BLUESTACKS_OBSERVATION,
        SECOND_OBSERVATION,
      ]),
      emulatorFileCollector: fileCollector(
        (installations) => {
          const [first, second] = installations;
          assert.ok(first);
          assert.ok(second);
          const match = makeFileEvidence({ relativePath: "HD-Player.exe" });
          const mismatch = makeFileEvidence({
            evidenceId: "unused",
            relativePath: "BlueStacks.exe",
            fileName: "BlueStacks.exe",
            hash: { algorithm: "sha256", value: HASH_B, state: "COMPUTED" },
          });
          const denied = makeFileEvidence({
            evidenceId: "unused",
            path: `${second.installPath}\\HD-Player.exe`,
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
          const missing = makeFileEvidence({
            evidenceId: "unused",
            relativePath: "BstkVMMgr.exe",
            fileName: "BstkVMMgr.exe",
            path: `${first.installPath}\\BstkVMMgr.exe`,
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
          });
          return [
            toRawFile(match, first),
            toRawFile(mismatch, first, {
              path: `${first.installPath}\\BlueStacks.exe`,
            }),
            toRawFile(denied, second),
            toRawFile(missing, first),
          ];
        },
        [
          {
            code: "EMULATOR_FILE_ACCESS_DENIED",
            message: "One selected file could not be read.",
            occurrences: 1,
          },
        ],
      ),
      baselineProvider: providerFor([
        makeBaselineEntry(),
        makeBaselineEntry({
          baselineEntryId: "fixture-bluestacks-5.4-bluestacks",
          relativePath: "BlueStacks.exe",
        }),
        makeBaselineEntry({
          baselineEntryId: "fixture-bluestacks-5.4-vm-manager",
          relativePath: "BstkVMMgr.exe",
        }),
      ]),
    },
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.error, null);

    const emulators = await getJson<EmulatorBody>(
      context,
      `/api/scanner/scans/${scanId}/emulators`,
    );
    assert.equal(emulators.discovery?.status, "COMPLETED");
    assert.equal(emulators.count, 2);
    assert.deepEqual(
      emulators.installations.map((installation) => installation.installPath).sort(),
      ["C:\\Program Files\\BlueStacks_nxt", "D:\\BlueStacks"],
    );

    const files = await getJson<EmulatorFilesBody>(
      context,
      `/api/scanner/scans/${scanId}/emulator-files`,
    );
    assert.equal(files.count, 4);

    const integrity = await getJson<IntegrityBody>(
      context,
      `/api/scanner/scans/${scanId}/integrity`,
    );
    assert.equal(integrity.baseline?.status, "VERIFIED_AVAILABLE");
    assert.equal(integrity.summary.filesAssessed, 4);
    assert.equal(integrity.summary.matches, 1);
    assert.equal(integrity.summary.mismatches, 1);
    assert.equal(integrity.summary.missingExpected, 1);

    const mismatchAssessment = integrity.assessments.find(
      (assessment) => assessment.relativePath === "BlueStacks.exe",
    );
    assert.ok(mismatchAssessment);
    assert.equal(mismatchAssessment.classification, "INTEGRITY_MISMATCH");
    assert.equal(mismatchAssessment.comparisonStatus, "MISMATCHED_VERIFIED");
    assert.equal(
      files.files.some((file) => file.evidenceId === mismatchAssessment.fileEvidenceId),
      true,
    );

    const findings = await getJson<{ findings: Finding[] }>(
      context,
      `/api/scanner/scans/${scanId}/findings`,
    );
    const mismatchFinding = findings.findings.find(
      (finding) => finding.ruleId === "integrity-verified-mismatch",
    );
    assert.ok(mismatchFinding);
    assert.equal(
      mismatchFinding.evidenceReferences.some(
        (reference) =>
          reference.kind === "emulator-file" &&
          reference.refId === mismatchAssessment.fileEvidenceId,
      ),
      true,
    );
    assert.equal(
      findings.findings.some((finding) => finding.title.toLowerCase().includes("cheat")),
      false,
    );

    const report = await getJson<{
      report: { job: { status: string }; findings: Finding[]; risk: { basis: string } };
    }>(context, `/api/scanner/scans/${scanId}/report`);
    assert.equal(report.report.job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(report.report.risk.basis, "heuristic");
    assert.equal(
      report.report.findings.some(
        (finding) => finding.findingId === mismatchFinding.findingId,
      ),
      true,
    );
  } finally {
    await context.cleanup();
  }
});

test("workflow: conflicting verified references stay a conflict, never a cheating verdict", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: discoveryCollector([BLUESTACKS_OBSERVATION]),
      emulatorFileCollector: fileCollector((installations) => {
        const first = installations[0];
        assert.ok(first);
        return [toRawFile(makeFileEvidence(), first)];
      }),
      baselineProvider: providerFor([
        makeBaselineEntry({ expectedSha256: HASH_A }),
        makeBaselineEntry({
          baselineEntryId: "fixture-conflicting-reference",
          expectedSha256: HASH_B,
        }),
      ]),
    },
  });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const integrity = await getJson<IntegrityBody>(
      context,
      `/api/scanner/scans/${scanId}/integrity`,
    );
    assert.equal(integrity.assessments[0]?.classification, "BASELINE_CONFLICT");
    assert.equal(integrity.assessments[0]?.comparisonStatus, "CONFLICT");

    const findings = await getJson<{ findings: Finding[] }>(
      context,
      `/api/scanner/scans/${scanId}/findings`,
    );
    assert.equal(
      findings.findings.some((finding) => finding.ruleId === "integrity-baseline-conflict"),
      true,
    );
    assert.equal(
      findings.findings.some((finding) => finding.ruleId === "integrity-verified-mismatch"),
      false,
    );
  } finally {
    await context.cleanup();
  }
});

test("workflow: no verified baseline is reported as unverified, never as a clean machine", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: discoveryCollector([BLUESTACKS_OBSERVATION]),
      emulatorFileCollector: fileCollector((installations) => {
        const first = installations[0];
        assert.ok(first);
        return [toRawFile(makeFileEvidence(), first)];
      }),
      baselineProvider: providerFor([]),
    },
  });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const integrity = await getJson<IntegrityBody>(
      context,
      `/api/scanner/scans/${scanId}/integrity`,
    );
    assert.equal(integrity.baseline?.status, "NO_VERIFIED_BASELINE_AVAILABLE");
    assert.equal(integrity.summary.unverified, 1);
    assert.equal(integrity.assessments[0]?.classification, "UNVERIFIED_FILE");
    assert.equal(integrity.assessments[0]?.comparisonStatus, "NO_REFERENCE");

    const findings = await getJson<{ findings: Finding[] }>(
      context,
      `/api/scanner/scans/${scanId}/findings`,
    );
    assert.equal(
      findings.findings.some((finding) => finding.ruleId === "integrity-baseline-unavailable"),
      true,
    );
    assert.equal(
      findings.findings.some((finding) => finding.ruleId === "integrity-verified-mismatch"),
      false,
    );
    assert.equal(
      findings.findings.some(
        (finding) =>
          finding.description.includes("Zero verified mismatches must not be read as proof") ||
          finding.limitations.some((limitation) => limitation.includes("verification limitation")),
      ),
      true,
    );
  } finally {
    await context.cleanup();
  }
});
