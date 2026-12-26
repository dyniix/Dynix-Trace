import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type {
  BaselineLoadResult,
  BaselineProvider,
  EmulatorDiscoveryCollector,
  EmulatorFileCollector,
  RawEmulatorDiscovery,
} from "../src/scanner/ports.ts";
import type { BaselineState, EmulatorBaselineEntry, Finding } from "../src/scanner/contracts.ts";
import { readEnv } from "../src/env.ts";
import { buildApp } from "../src/app.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
import {
  HASH_A,
  HASH_B,
  makeBaselineEntry,
  makeBaselineState,
  makeCatalog,
} from "./support/baseline-fixtures.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";

const CONFIRMED_DISCOVERY: RawEmulatorDiscovery = {
  observations: [
    {
      family: "bluestacks-5",
      source: "registry-hklm-64",
      displayName: "BlueStacks 5",
      observedVersion: "5.4.70.1001",
      installPath: "C:\\Program Files\\BlueStacks_nxt",
      registryKey: "BlueStacks_nxt",
    },
  ],
  sourceStatuses: [
    { source: "registry-hklm-64", available: true },
    { source: "registry-hklm-32", available: true },
    { source: "registry-hkcu", available: true },
    { source: "registry-hkcu-32", available: true },
    { source: "known-install-location", available: true },
  ],
  warnings: [],
};

const MOCK_COLLECTOR = () =>
  createMockProcessCollector([mockProcessRecord({ processId: 100 })]);

const DISCOVERY_COLLECTOR: EmulatorDiscoveryCollector = {
  provenance: "mocked",
  scannerVersion: "mock-0.0.0",
  discoverEmulators: async () => CONFIRMED_DISCOVERY,
};

const FILE_COLLECTOR: EmulatorFileCollector = {
  provenance: "mocked",
  scannerVersion: "mock-0.0.0",
  async collectEmulatorFiles({ installations }) {
    const primary = installations[0];
    if (primary === undefined) {
      return { records: [], warnings: [], limitations: [] };
    }
    return {
      records: [
        {
          installationEvidenceId: primary.evidenceId,
          family: primary.family,
          relativePath: "HD-Player.exe",
          path: `${primary.installPath}\\HD-Player.exe`,
          exists: true,
          isRegularFile: true,
          fileSizeBytes: 4096,
          createdAt: "2026-10-01T00:00:00.000Z",
          modifiedAt: "2026-10-02T00:00:00.000Z",
          hash: { algorithm: "sha256", value: HASH_A, state: "COMPUTED" },
          signature: {
            status: "VALID",
            method: "mock",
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
          limitations: [],
        },
      ],
      installationsConsidered: installations.length,
      filesSelected: 1,
      filesInspected: 1,
      warnings: [],
      limitations: [],
    };
  },
};

function providerFor(entries: EmulatorBaselineEntry[]): BaselineProvider {
  const catalog = makeCatalog(entries);
  const state: BaselineState = makeBaselineState(catalog);
  const result: BaselineLoadResult = { catalog, state, warnings: [] };
  return { loadBaselines: async () => result };
}

const FAILING_PROVIDER: BaselineProvider = {
  loadBaselines: async () => {
    throw new Error("baseline storage exploded");
  },
};

async function startScan(context: Awaited<ReturnType<typeof createTestApp>>): Promise<string> {
  const started = await context.app.inject({
    method: "POST",
    url: "/api/scanner/scans",
    payload: { gameProfile: "free_fire" },
  });
  assert.equal(started.statusCode, 202);
  return (started.json() as { scan: { scanId: string } }).scan.scanId;
}

type IntegrityBody = {
  baseline: BaselineState | null;
  assessments: { classification: string; comparisonStatus: string; fileEvidenceId: string }[];
  count: number;
  summary: { filesAssessed: number; matches: number; mismatches: number; unverified: number };
};

test("integrity endpoint exposes baseline provenance, assessments and linked findings", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: DISCOVERY_COLLECTOR,
      emulatorFileCollector: FILE_COLLECTOR,
      baselineProvider: providerFor([makeBaselineEntry({ expectedSha256: HASH_B })]),
    },
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/integrity`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as IntegrityBody;
    assert.equal(body.baseline?.status, "VERIFIED_AVAILABLE");
    assert.equal(body.baseline?.verifiedEntries, 1);
    assert.equal(body.count, 1);
    assert.equal(body.assessments[0]?.classification, "INTEGRITY_MISMATCH");
    assert.equal(body.assessments[0]?.comparisonStatus, "MISMATCHED_VERIFIED");
    assert.equal(body.summary.filesAssessed, 1);
    assert.equal(body.summary.mismatches, 1);

    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    const integrityFinding = (findings.json() as { findings: Finding[] }).findings.find(
      (finding) => finding.ruleId === "integrity-verified-mismatch",
    );
    assert.ok(integrityFinding);
    assert.equal(integrityFinding.integrity?.baselineReferenceId, "fixture-bluestacks-5.4-hd-player");
    assert.equal(integrityFinding.evidenceReferences[0]?.kind, "emulator-file");
    assert.equal(
      integrityFinding.evidenceReferences[0]?.refId,
      body.assessments[0]?.fileEvidenceId,
    );

    const capabilities = await context.app.inject({
      method: "GET",
      url: "/api/scanner/capabilities",
    });
    const features = (
      capabilities.json() as {
        capabilities: { features: { baselineComparison: { available: boolean } } };
      }
    ).capabilities.features;
    assert.equal(features.baselineComparison.available, true);
  } finally {
    await context.cleanup();
  }
});

test("without a baseline provider the endpoint reports no comparison instead of a false verdict", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: DISCOVERY_COLLECTOR,
      emulatorFileCollector: FILE_COLLECTOR,
    },
  });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/integrity`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as IntegrityBody;
    assert.equal(body.baseline, null);
    assert.equal(body.count, 0);
    assert.equal(body.summary.filesAssessed, 0);

    const capabilities = await context.app.inject({
      method: "GET",
      url: "/api/scanner/capabilities",
    });
    const features = (
      capabilities.json() as {
        capabilities: { features: { baselineComparison: { available: boolean; reason: string | null } } };
      }
    ).capabilities.features;
    assert.equal(features.baselineComparison.available, false);
    assert.ok(features.baselineComparison.reason);
  } finally {
    await context.cleanup();
  }
});

test("a baseline provider failure is contained and never fails the scan", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: DISCOVERY_COLLECTOR,
      emulatorFileCollector: FILE_COLLECTOR,
      baselineProvider: FAILING_PROVIDER,
    },
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.error, null);
    assert.equal(
      job.warnings.some((warning) => warning.code === "BASELINE_LOAD_FAILED"),
      true,
    );
    assert.equal(
      job.limitations.some((line) => line.includes("Baseline comparison did not complete")),
      true,
    );
    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/integrity`,
    });
    assert.equal((response.json() as IntegrityBody).count, 0);
  } finally {
    await context.cleanup();
  }
});

test("unknown scans and invalid integrity limits return structured errors", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: null,
      emulatorFileCollector: null,
    },
  });
  try {
    const missing = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/does-not-exist/integrity",
    });
    assert.equal(missing.statusCode, 404);
    assert.equal(
      (missing.json() as { error: { code: string } }).error.code,
      "SCAN_NOT_FOUND",
    );

    const invalid = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/anything/integrity?limit=0",
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(
      (invalid.json() as { error: { code: string } }).error.code,
      "VALIDATION_ERROR",
    );
  } finally {
    await context.cleanup();
  }
});

test("baseline state and assessments survive a backend restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-trace-integrity-restart-"));
  const env = readEnv({}, dir);
  const dbPath = join(dir, "integrity.sqlite");
  const scanner = {
    processCollector: MOCK_COLLECTOR(),
    executableCollector: null,
    emulatorDiscoveryCollector: DISCOVERY_COLLECTOR,
    emulatorFileCollector: FILE_COLLECTOR,
    baselineProvider: providerFor([makeBaselineEntry({ expectedSha256: HASH_B })]),
  };

  let scanId: string;
  const first = await buildApp({ env, dbPath, scanner });
  await first.app.ready();
  try {
    const started = await first.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(first.scanner.persistence, scanId);
  } finally {
    await first.app.close();
  }

  const second = await buildApp({ env, dbPath, scanner });
  await second.app.ready();
  try {
    const response = await second.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/integrity`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as IntegrityBody;
    assert.equal(body.baseline?.status, "VERIFIED_AVAILABLE");
    assert.equal(body.assessments[0]?.classification, "INTEGRITY_MISMATCH");
    const findings = await second.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal(
      (findings.json() as { findings: Finding[] }).findings.some(
        (finding) => finding.ruleId === "integrity-verified-mismatch",
      ),
      true,
    );
  } finally {
    await second.app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
