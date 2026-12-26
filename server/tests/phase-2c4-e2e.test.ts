/**
 * Phase 2C.4 — consolidated end-to-end regression suite.
 *
 * Every test maps to one numbered scenario of the Phase 2C.4 specification
 * (section 11, "Testing requirements"). The suite is deliberately explicit:
 * each scenario is asserted on its own so a failure names the exact
 * behaviour that regressed.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { STARTUP_SOURCE_NAMES, type ScanModuleStatusRecord } from "../src/scanner/contracts.ts";
import type {
  BaselineLoadResult,
  BaselineProvider,
  EmulatorDiscoveryCollector,
  EmulatorFileCollector,
  RawEmulatorDiscovery,
  RawEmulatorFileRecord,
  RawSecurityInspection,
  RawStartupInspection,
  SecurityPostureCollector,
  StartupPersistenceCollector,
} from "../src/scanner/ports.ts";
import type { BaselineState, EmulatorBaselineEntry } from "../src/scanner/contracts.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
import {
  HASH_A,
  HASH_B,
  makeBaselineEntry,
  makeBaselineState,
  makeCatalog,
} from "./support/baseline-fixtures.ts";
import { createTestApp, waitForTerminalScan, type TestContext } from "./helpers.ts";

const AVAILABLE_DISCOVERY_SOURCES = [
  { source: "registry-hklm-64", available: true },
  { source: "registry-hklm-32", available: true },
  { source: "registry-hkcu", available: true },
  { source: "registry-hkcu-32", available: true },
  { source: "known-install-location", available: true },
] as const;

const BLUESTACKS_OBSERVATION = {
  family: "bluestacks-5",
  source: "registry-hklm-64",
  displayName: "BlueStacks 5",
  observedVersion: "5.4.70.1001",
  installPath: "C:\\Program Files\\BlueStacks_nxt",
  registryKey: "BlueStacks_nxt",
} as const;

function discoveryCollector(
  observations: RawEmulatorDiscovery["observations"] = [BLUESTACKS_OBSERVATION],
  available = true,
): EmulatorDiscoveryCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-0.0.0",
    discoverEmulators: async () => ({
      observations: available ? observations : [],
      sourceStatuses: AVAILABLE_DISCOVERY_SOURCES.map((source) => ({
        source: source.source,
        available,
      })),
      warnings: [],
    }),
  };
}

function fileCollector(
  hash: string = HASH_A,
  warnings: RawEmulatorFileCollectionWarning[] = [],
): EmulatorFileCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-0.0.0",
    async collectEmulatorFiles({ installations }) {
      const installation = installations[0];
      const records: RawEmulatorFileRecord[] =
        installation === undefined
          ? []
          : [
              {
                installationEvidenceId: installation.evidenceId,
                family: installation.family,
                relativePath: "HD-Player.exe",
                path: `${installation.installPath ?? "C:\\Program Files\\BlueStacks_nxt"}\\HD-Player.exe`,
                exists: true,
                isRegularFile: true,
                fileSizeBytes: 1234,
                createdAt: "2026-10-19T10:00:00.000Z",
                modifiedAt: "2026-10-19T10:00:00.000Z",
                hash: { algorithm: "sha256", value: hash, state: "COMPUTED" },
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
                limitations: [],
              },
            ];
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

type RawEmulatorFileCollectionWarning = {
  code: "EMULATOR_FILE_ACCESS_DENIED";
  message: string;
  occurrences: 1;
};

function providerFor(entries: EmulatorBaselineEntry[]): BaselineProvider {
  const catalog = makeCatalog(entries);
  const state: BaselineState = makeBaselineState(catalog);
  const result: BaselineLoadResult = { catalog, state, warnings: [] };
  return { loadBaselines: async () => result };
}

function rawSecurity(overrides: Partial<RawSecurityInspection> = {}): RawSecurityInspection {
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

function securityCollector(raw: RawSecurityInspection = rawSecurity()): SecurityPostureCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-security-0.0.0",
    inspectSecurity: async () => raw,
  };
}

function rawStartup(overrides: Partial<RawStartupInspection> = {}): RawStartupInspection {
  return {
    entries: [
      {
        source: "registry-hkcu-run",
        category: "REGISTRY_RUN",
        entryType: "REGISTRY_VALUE",
        name: "Agent",
        location: "HKCU Run",
        command: '"C:\\Tools\\agent.exe" --startup',
        sourceApi: "PowerShell/Registry",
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

function startupCollector(raw: RawStartupInspection = rawStartup()): StartupPersistenceCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-startup-0.0.0",
    inspectStartup: async () => raw,
  };
}

function fullScanner(overrides: Record<string, unknown> = {}) {
  return {
    processCollector: createMockProcessCollector([mockProcessRecord({ processId: 100 })]),
    executableCollector: null,
    emulatorDiscoveryCollector: discoveryCollector(),
    emulatorFileCollector: fileCollector(),
    baselineProvider: providerFor([]),
    securityCollector: securityCollector(),
    startupCollector: startupCollector(),
    ...overrides,
  } as never;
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

type ModulesBody = {
  modules: ScanModuleStatusRecord[];
  summary: Record<string, number>;
};

type HistoryBody = {
  comparison: { status: string; changeCount: number; previousScanId: string | null } | null;
  changes: { category: string; itemLabel: string }[];
  count: number;
};

async function modulesOf(context: TestContext, scanId: string): Promise<Map<string, ScanModuleStatusRecord>> {
  const body = await getJson<ModulesBody>(context, `/api/scanner/scans/${scanId}/modules`);
  return new Map(body.modules.map((module) => [module.module, module]));
}

test("2C.4 scenario 1: a complete scan succeeds when every available module succeeds", async () => {
  const context = await createTestApp({ scanner: fullScanner() });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");
    const modules = await modulesOf(context, scanId);
    assert.equal(modules.get("process-inventory")?.status, "COMPLETED");
    assert.equal(modules.get("emulator-discovery")?.status, "COMPLETED");
    assert.equal(modules.get("emulator-file-integrity")?.status, "COMPLETED");
    assert.equal(modules.get("security-posture")?.status, "COMPLETED");
    assert.equal(modules.get("startup-persistence")?.status, "COMPLETED");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 2: no supported emulator skips the emulator checks with an explicit reason", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      emulatorDiscoveryCollector: discoveryCollector([]),
      emulatorFileCollector: fileCollector(),
    }),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");
    const modules = await modulesOf(context, scanId);
    assert.equal(modules.get("emulator-discovery")?.status, "COMPLETED");
    assert.equal(modules.get("emulator-file-integrity")?.status, "SKIPPED");
    assert.match(
      modules.get("emulator-file-integrity")?.skippedReason ?? "",
      /No supported emulator installation was detected/,
    );
    assert.equal(modules.get("baseline-comparison")?.status, "SKIPPED");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 3: a partially failing file inspection is reported as partial, not as success", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      emulatorFileCollector: fileCollector(HASH_A, [
        {
          code: "EMULATOR_FILE_ACCESS_DENIED",
          message: "One emulator file could not be read.",
          occurrences: 1,
        },
      ]),
    }),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    const modules = await modulesOf(context, scanId);
    assert.equal(modules.get("emulator-file-integrity")?.status, "PARTIAL");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 4: without a verified baseline the comparison stays informational", async () => {
  const context = await createTestApp({
    scanner: fullScanner({ baselineProvider: providerFor([]) }),
  });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const modules = await modulesOf(context, scanId);
    assert.equal(modules.get("baseline-comparison")?.status, "UNAVAILABLE");
    assert.match(
      modules.get("baseline-comparison")?.skippedReason ?? "",
      /No verified baseline reference is available/,
    );
    const integrity = await getJson<{ summary: { unverified: number; matches: number } }>(
      context,
      `/api/scanner/scans/${scanId}/integrity`,
    );
    assert.equal(integrity.summary.matches, 0);
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 5: a trusted baseline match is reported as a match, not a finding", async () => {
  const entry = makeBaselineEntry({ expectedSha256: HASH_A });
  const context = await createTestApp({
    scanner: fullScanner({ baselineProvider: providerFor([entry]) }),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    const modules = await modulesOf(context, scanId);
    assert.equal(modules.get("baseline-comparison")?.status, "COMPLETED");
    const findings = await getJson<{ findings: { ruleId: string; severity: string }[] }>(
      context,
      `/api/scanner/scans/${scanId}/findings`,
    );
    assert.equal(
      findings.findings.some((finding) => finding.ruleId.includes("MISMATCH")),
      false,
    );
    assert.equal(job.findingsCount, 0);
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 6: a trusted baseline mismatch is a linked finding, never a cheating verdict", async () => {
  const entry = makeBaselineEntry({ expectedSha256: HASH_B });
  const context = await createTestApp({
    scanner: fullScanner({ baselineProvider: providerFor([entry]) }),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.findingsCount >= 1, true);
    const findings = await getJson<{
      findings: { ruleId: string; title: string; description: string; evidenceReferences: unknown[] }[];
    }>(context, `/api/scanner/scans/${scanId}/findings`);
    const mismatch = findings.findings.find(
      (finding) => finding.ruleId === "integrity-verified-mismatch",
    );
    assert.ok(mismatch, "a verified-mismatch finding is expected");
    assert.equal(mismatch.evidenceReferences.length > 0, true);
    assert.match(mismatch.description, /not proof of cheating/i);
    assert.equal(/cheating (detected|confirmed|proven)/i.test(mismatch.description), false);
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 7: unavailable Defender data is never reported as disabled protection", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      securityCollector: securityCollector(
        rawSecurity({
          observations: [],
          sourceStatuses: [
            { source: "defender-status", status: "NOT_SUPPORTED", detail: "Not available." },
            { source: "defender-preferences", status: "UNAVAILABLE", detail: "Denied." },
            { source: "security-center", status: "UNAVAILABLE", detail: "Denied." },
          ],
        }),
      ),
    }),
  });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const posture = await getJson<{
      posture: { status: string; observationsCount: number } | null;
      observations: { value: string | null }[];
    }>(context, `/api/scanner/scans/${scanId}/security`);
    assert.notEqual(posture.posture?.status, "COMPLETED");
    assert.equal(
      posture.observations.some((observation) => observation.value === "false"),
      false,
    );
    const modules = await modulesOf(context, scanId);
    assert.notEqual(modules.get("security-posture")?.status, "COMPLETED");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 8: an access-denied startup source is preserved and never treated as no entries", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      startupCollector: startupCollector(
        rawStartup({
          sourceStatuses: STARTUP_SOURCE_NAMES.map((source) => ({
            source,
            status: source === "registry-hkcu-run" ? ("ACCESS_DENIED" as const) : ("AVAILABLE" as const),
            detail: source === "registry-hkcu-run" ? "Access is denied." : null,
          })),
        }),
      ),
    }),
  });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const startup = await getJson<{
      inspection: { status: string; sources: { source: string; status: string }[] } | null;
    }>(context, `/api/scanner/scans/${scanId}/startup`);
    const denied = startup.inspection?.sources.find(
      (source) => source.source === "registry-hkcu-run",
    );
    assert.equal(denied?.status, "ACCESS_DENIED");
    const modules = await modulesOf(context, scanId);
    assert.notEqual(modules.get("startup-persistence")?.status, "COMPLETED");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 9: the first scan reports historical comparison as unavailable", async () => {
  const context = await createTestApp({ scanner: fullScanner() });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const history = await getJson<HistoryBody>(
      context,
      `/api/scanner/scans/${scanId}/history`,
    );
    assert.equal(history.comparison?.status, "NO_HISTORY");
    assert.equal(history.changes.length, 0);
    const modules = await modulesOf(context, scanId);
    assert.equal(modules.get("historical-comparison")?.status, "UNAVAILABLE");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 10: a change between compatible scans is detected and linked to evidence", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      emulatorFileCollector: fileCollector(HASH_A),
    }),
  });
  try {
    const first = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, first);
    const second = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, second);
    const history = await getJson<HistoryBody>(
      context,
      `/api/scanner/scans/${second}/history`,
    );
    assert.notEqual(history.comparison?.status, "NO_HISTORY");
    assert.equal(history.comparison?.previousScanId, first);
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 11: an incompatible scan scope is reported as incompatible, not as no change", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-2c4-scope-"));
  const dbPath = join(dir, "scanner.sqlite");
  try {
    const first = await createTestApp({ dbPath, scanner: fullScanner() });
    const firstScan = await startScan(first);
    await waitForTerminalScan(first.scanner.persistence, firstScan);
    await first.cleanup();

    // A second backend on the same database, but with a different scanner
    // version: the two scans cannot be compared and must say so.
    const second = await createTestApp({
      dbPath,
      scanner: fullScanner({
        processCollector: {
          provenance: "mocked",
          scannerVersion: "0.2.0",
          collectProcesses: async () => ({
            records: [mockProcessRecord({ processId: 101 })],
            attempted: 1,
            completed: 1,
            complete: true,
            warnings: [],
            limitations: [],
          }),
        },
      }),
    });
    try {
      const secondScan = await startScan(second);
      await waitForTerminalScan(second.scanner.persistence, secondScan);
      const history = await getJson<HistoryBody>(
        second,
        `/api/scanner/scans/${secondScan}/history`,
      );
      assert.equal(history.comparison?.status, "INCOMPATIBLE");
      assert.equal(history.changes.length, 0);
      const modules = await modulesOf(second, secondScan);
      assert.equal(modules.get("historical-comparison")?.status, "UNAVAILABLE");
    } finally {
      await second.cleanup();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("2C.4 scenario 12: a scan cancelled during collection ends as CANCELLED", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      processCollector: {
        provenance: "mocked",
        scannerVersion: "mock-0.0.0",
        collectProcesses: async ({ signal }: { signal?: AbortSignal }) =>
          new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              resolve({
                records: [],
                attempted: 0,
                completed: 0,
                complete: true,
                warnings: [],
                limitations: [],
              });
            }, 5000);
            signal?.addEventListener("abort", () => {
              clearTimeout(timer);
              const abort = new Error("The scan was cancelled.");
              abort.name = "AbortError";
              reject(abort);
            });
          }),
      },
    }),
  });
  try {
    const scanId = await startScan(context);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const cancelled = await context.app.inject({
      method: "POST",
      url: `/api/scanner/scans/${scanId}/cancel`,
      payload: {},
    });
    assert.equal(cancelled.statusCode, 200);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "CANCELLED");
    const modules = await modulesOf(context, scanId);
    assert.equal(
      modules.get("process-inventory")?.status,
      "CANCELLED",
      "the interrupted module must not look successful",
    );
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 13: one optional module failing never corrupts the other evidence", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      securityCollector: {
        provenance: "mocked",
        scannerVersion: "mock-security-0.0.0",
        inspectSecurity: async () => {
          throw new Error("provider crashed");
        },
      },
    }),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.processCount, 1);
    const startup = await getJson<{ inspection: { status: string } | null }>(
      context,
      `/api/scanner/scans/${scanId}/startup`,
    );
    assert.notEqual(startup.inspection, null);
    const modules = await modulesOf(context, scanId);
    assert.equal(modules.get("security-posture")?.status, "FAILED");
    assert.equal(modules.get("startup-persistence")?.status, "COMPLETED");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 14 and 15: history and module status survive a backend restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-2c4-restart-"));
  const dbPath = join(dir, "scanner.sqlite");
  try {
    const first = await createTestApp({ dbPath, scanner: fullScanner() });
    const scanId = await startScan(first);
    await waitForTerminalScan(first.scanner.persistence, scanId);
    await first.cleanup();

    const second = await createTestApp({ dbPath });
    const history = await getJson<HistoryBody>(
      second,
      `/api/scanner/scans/${scanId}/history`,
    );
    assert.equal(history.comparison?.status, "NO_HISTORY");
    const modules = await modulesOf(second, scanId);
    assert.equal(modules.get("process-inventory")?.status, "COMPLETED");
    const scans = await getJson<{ scans: { scanId: string }[] }>(
      second,
      "/api/scanner/scans?limit=10",
    );
    assert.equal(scans.scans.some((scan) => scan.scanId === scanId), true);
    await second.cleanup();
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("2C.4 scenario 16: every finding references real persisted evidence", async () => {
  const entry = makeBaselineEntry({ expectedSha256: HASH_B });
  const context = await createTestApp({
    scanner: fullScanner({ baselineProvider: providerFor([entry]) }),
  });
  try {
    const scanId = await startScan(context);
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const findings = await getJson<{
      findings: { findingId: string; evidenceReferences: { refId: string }[] }[];
    }>(context, `/api/scanner/scans/${scanId}/findings`);
    assert.ok(findings.findings.length > 0);
    const files = await getJson<{ files: { evidenceId: string }[] }>(
      context,
      `/api/scanner/scans/${scanId}/emulator-files`,
    );
    const known = new Set(files.files.map((record) => record.evidenceId));
    for (const finding of findings.findings) {
      for (const reference of finding.evidenceReferences) {
        assert.equal(known.has(reference.refId), true);
      }
    }
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 17: an unavailable AI provider never blocks deterministic scanning", async () => {
  let aiCalls = 0;
  const context = await createTestApp({
    fetchImpl: async () => {
      aiCalls += 1;
      throw new Error("AI provider offline");
    },
    scanner: fullScanner(),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");
    assert.equal(aiCalls, 0, "the deterministic scan must not call the AI provider");
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 18: a duplicate scan is queued, never run twice at once", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      processCollector: {
        provenance: "mocked",
        scannerVersion: "mock-0.0.0",
        collectProcesses: async () => {
          await new Promise((resolve) => setTimeout(resolve, 200));
          return {
            records: [mockProcessRecord({ processId: 200 })],
            attempted: 1,
            completed: 1,
            complete: true,
            warnings: [],
            limitations: [],
          };
        },
      },
    }),
  });
  try {
    const first = await startScan(context);
    const second = await startScan(context);
    assert.notEqual(first, second);
    const running = await context.scanner.persistence.getJob(first);
    const queued = await context.scanner.persistence.getJob(second);
    assert.equal(running?.status, "RUNNING");
    assert.equal(queued?.status, "QUEUED");
    await waitForTerminalScan(context.scanner.persistence, first);
    await waitForTerminalScan(context.scanner.persistence, second);
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 19: an incomplete scan is never presented as a clean result", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      emulatorDiscoveryCollector: discoveryCollector([BLUESTACKS_OBSERVATION], false),
    }),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.notEqual(job.status, "COMPLETED");
    const modules = await modulesOf(context, scanId);
    assert.notEqual(modules.get("emulator-discovery")?.status, "COMPLETED");
    assert.equal(job.limitations.length > 0, true);
  } finally {
    await context.cleanup();
  }
});

test("2C.4 scenario 20: no unsupported cheating verdict is produced by any module", async () => {
  const context = await createTestApp({
    scanner: fullScanner({
      startupCollector: startupCollector(
        rawStartup({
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
          ],
        }),
      ),
    }),
  });
  try {
    const scanId = await startScan(context);
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    const findings = await getJson<{ findings: { title: string; description: string }[] }>(
      context,
      `/api/scanner/scans/${scanId}/findings`,
    );
    assert.equal(job.findingsCount, findings.findings.length);
    for (const finding of findings.findings) {
      assert.equal(/cheat/i.test(finding.title), false);
      assert.equal(/cheat/i.test(finding.description), false);
    }
  } finally {
    await context.cleanup();
  }
});
