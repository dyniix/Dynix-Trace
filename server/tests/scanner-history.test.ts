import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db.ts";
import {
  STARTUP_SOURCE_NAMES,
  scanJobSchema,
  type EmulatorInstallationEvidence,
  type ScanJob,
  type StartupEntry,
} from "../src/scanner/contracts.ts";
import {
  compareHistoricalEvidence,
  MAX_HISTORY_CHANGES,
  type HistorySnapshot,
} from "../src/scanner/analysis/history.ts";
import { normalizeEmulatorDiscovery } from "../src/scanner/emulator-normalize.ts";
import { normalizeEmulatorFiles } from "../src/scanner/emulator-file-normalize.ts";
import { normalizeSecurityInspection } from "../src/scanner/security-normalize.ts";
import { normalizeStartupInspection } from "../src/scanner/startup-normalize.ts";
import { createScanOrchestrator } from "../src/scanner/orchestrator.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";
import type {
  RawEmulatorFileRecord,
  RawSecurityInspection,
  RawSecurityObservation,
  RawStartupEntry,
  RawStartupInspection,
  ScanPersistencePort,
} from "../src/scanner/ports.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";

const ISO_OLD = "2026-10-19T10:00:00.000Z";
const ISO_NEW = "2026-10-20T10:00:00.000Z";
const NOW = "2026-10-20T12:00:00.000Z";
const SCANNER_VERSION = "mock-0.0.0";

function makeJob(scanId: string, overrides: Partial<ScanJob> = {}): ScanJob {
  return scanJobSchema.parse({
    scanId,
    status: "COMPLETED",
    platform: "win32",
    scannerVersion: SCANNER_VERSION,
    collectorProvenance: "mocked",
    progress: null,
    checksAttempted: 1,
    checksCompleted: 1,
    processCount: 0,
    findingsCount: 0,
    warnings: [],
    limitations: [],
    error: null,
    createdAt: ISO_OLD,
    startedAt: ISO_OLD,
    completedAt: ISO_NEW,
    ...overrides,
  });
}

function emptySnapshot(scanId: string, overrides: Partial<HistorySnapshot> = {}): HistorySnapshot {
  return {
    job: makeJob(scanId),
    discovery: null,
    installations: [],
    files: [],
    startupInspection: null,
    startupEntries: [],
    securityPosture: null,
    securityObservations: [],
    ...overrides,
  };
}

function discoveryFor(
  scanId: string,
  options: {
    version?: string;
    installPath?: string;
    available?: boolean;
    withObservation?: boolean;
  } = {},
): { snapshot: Partial<HistorySnapshot>; installation: EmulatorInstallationEvidence | null } {
  const available = options.available ?? true;
  const withObservation = options.withObservation ?? true;
  const installPath = options.installPath ?? "C:\\Program Files\\BlueStacks_nxt";
  const result = normalizeEmulatorDiscovery(
    {
      observations:
        available && withObservation
          ? [
              {
                family: "bluestacks-5",
                source: "registry-hklm-64",
                displayName: "BlueStacks 5",
                observedVersion: options.version ?? "5.4.70.1001",
                installPath,
                registryKey: "BlueStacks_nxt",
              },
            ]
          : [],
      sourceStatuses: [
        {
          source: "registry-hklm-64",
          available,
          detail: available ? null : "Access is denied.",
        },
      ],
      warnings: [],
    },
    { scanId, discoveryTimestamp: ISO_NEW, source: "mocked" },
  );
  return {
    snapshot: {
      discovery: result.discovery,
      installations: result.installations,
    },
    installation: result.installations[0] ?? null,
  };
}

function rawFile(
  installation: EmulatorInstallationEvidence,
  overrides: Partial<RawEmulatorFileRecord> = {},
): RawEmulatorFileRecord {
  return {
    installationEvidenceId: installation.evidenceId,
    family: installation.family,
    relativePath: "HD-Player.exe",
    path: `${installation.installPath ?? "C:\\Program Files\\BlueStacks_nxt"}\\HD-Player.exe`,
    exists: true,
    isRegularFile: true,
    fileSizeBytes: 1234,
    createdAt: ISO_OLD,
    modifiedAt: ISO_OLD,
    hash: {
      algorithm: "sha256",
      value: "a".repeat(64),
      state: "COMPUTED",
    },
    signature: {
      status: "VALID",
      method: "windows-authenticode",
      subject: "CN=BlueStack Systems, Inc.",
      issuer: "CN=Test CA",
      thumbprint: "ABC123",
      rawStatus: "Valid",
      checkedAt: ISO_OLD,
    },
    versionInfo: {
      fileVersion: "5.4.70.1001",
      productVersion: "5.4.70.1001",
      productName: "BlueStacks 5",
      companyName: "BlueStack Systems, Inc.",
    },
    collectedAt: ISO_OLD,
    limitations: [],
    ...overrides,
  };
}

function filesFor(
  scanId: string,
  installation: EmulatorInstallationEvidence,
  records: RawEmulatorFileRecord[],
): Partial<HistorySnapshot> {
  const result = normalizeEmulatorFiles(
    {
      records,
      installationsConsidered: 1,
      filesSelected: records.length,
      filesInspected: records.length,
      warnings: [],
      limitations: [],
    },
    {
      scanId,
      collectionTimestamp: ISO_NEW,
      source: "mocked",
      installations: [installation],
    },
  );
  return { files: result.files };
}

function rawStartupEntry(overrides: Partial<RawStartupEntry> = {}): RawStartupEntry {
  return {
    source: "registry-hkcu-run",
    category: "REGISTRY_RUN",
    entryType: "REGISTRY_VALUE",
    name: "Agent",
    location: "HKCU Run",
    command: '"C:\\Tools\\agent.exe" --startup',
    sourceApi: "PowerShell/Registry",
    ...overrides,
  };
}

function rawStartup(
  entries: RawStartupEntry[],
  options: {
    unavailableSources?: readonly (typeof STARTUP_SOURCE_NAMES)[number][];
    warnings?: RawStartupInspection["warnings"];
  } = {},
): RawStartupInspection {
  const unavailable = new Set(options.unavailableSources ?? []);
  return {
    entries,
    sourceStatuses: STARTUP_SOURCE_NAMES.map((source) => ({
      source,
      status: unavailable.has(source) ? ("UNAVAILABLE" as const) : ("AVAILABLE" as const),
      detail: unavailable.has(source) ? "The source is unavailable." : null,
    })),
    warnings: options.warnings ?? [],
    limitations: [],
  };
}

function startupFor(
  scanId: string,
  raw: RawStartupInspection,
): Partial<HistorySnapshot> {
  const result = normalizeStartupInspection(raw, {
    scanId,
    source: "mocked",
    platform: "win32",
    scannerVersion: SCANNER_VERSION,
    inspectedAt: ISO_NEW,
    homePath: null,
  });
  return { startupInspection: result.inspection, startupEntries: result.entries };
}

function securityObservation(
  overrides: Partial<RawSecurityObservation> = {},
): RawSecurityObservation {
  return {
    category: "DEFENDER_REAL_TIME_PROTECTION",
    label: "Real-time protection",
    value: "true",
    valueStatus: "OBSERVED",
    source: "defender-status",
    completeness: "COMPLETE",
    detail: null,
    limitations: [],
    ...overrides,
  };
}

function securityFor(
  scanId: string,
  observations: RawSecurityObservation[],
  sourceStatuses: RawSecurityInspection["sourceStatuses"] = [
    { source: "defender-status", status: "AVAILABLE", detail: null },
    { source: "defender-preferences", status: "AVAILABLE", detail: null },
    { source: "security-center", status: "AVAILABLE", detail: null },
  ],
): Partial<HistorySnapshot> {
  const result = normalizeSecurityInspection(
    {
      observations,
      sourceStatuses,
      warnings: [],
      limitations: [],
    },
    {
      scanId,
      source: "mocked",
      platform: "win32",
      scannerVersion: SCANNER_VERSION,
      inspectedAt: ISO_NEW,
      homePath: null,
    },
  );
  return {
    securityPosture: result.posture,
    securityObservations: result.observations,
  };
}

function categories(snapshot: ReturnType<typeof compareHistoricalEvidence>): string[] {
  return snapshot.changes.map((change) => change.category);
}

test("the first compatible comparison is NO_HISTORY and asserts no change", () => {
  const current = emptySnapshot("scan-current");
  const result = compareHistoricalEvidence({ current, previous: null, now: NOW });
  assert.equal(result.comparison.status, "NO_HISTORY");
  assert.equal(result.comparison.previousScanId, null);
  assert.equal(result.comparison.changeCount, 0);
  assert.equal(result.changes.length, 0);
  assert.equal(result.comparison.domains.length, 0);
  assert.match(result.comparison.limitations.join(" "), /No previous completed scan/);
});

test("a comparison with no evidence produces no automatic finding or change", () => {
  const previous = emptySnapshot("scan-old");
  const current = emptySnapshot("scan-new");
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.comparison.status, "INCOMPLETE");
  assert.equal(result.changes.length, 0);
  assert.equal(result.comparison.changeCount, 0);
  assert.equal(result.comparison.previousScanId, "scan-old");
  assert.ok(result.comparison.limitations.length >= 3);
});

test("identical observations produce a complete comparison with no changes", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new");
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...filesFor("scan-old", oldDiscovery.installation, [rawFile(oldDiscovery.installation)]),
    ...startupFor("scan-old", rawStartup([rawStartupEntry()])),
    ...securityFor("scan-old", [securityObservation()]),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...filesFor("scan-new", newDiscovery.installation, [rawFile(newDiscovery.installation)]),
    ...startupFor("scan-new", rawStartup([rawStartupEntry()])),
    ...securityFor("scan-new", [securityObservation()]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.comparison.status, "COMPLETE");
  assert.deepEqual(result.changes, []);
  assert.equal(result.comparison.changeCount, 0);
  assert.equal(
    result.comparison.domains.every(
      (domain) => domain.status === "COMPLETE" && domain.changeCount === 0,
    ),
    true,
  );
});

test("an emulator version change is reported without asserting that the installation appeared", () => {
  const oldDiscovery = discoveryFor("scan-old", { version: "5.4.70.1001" });
  const newDiscovery = discoveryFor("scan-new", { version: "5.4.80.2002" });
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", oldDiscovery.snapshot);
  const current = emptySnapshot("scan-new", newDiscovery.snapshot);
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.comparison.status, "COMPLETE");
  assert.deepEqual(categories(result), ["EMULATOR_VERSION_CHANGED"]);
  assert.equal(result.changes[0]?.previousValue, "5.4.70.1001");
  assert.equal(result.changes[0]?.currentValue, "5.4.80.2002");
});

test("installation appearance and disappearance are only asserted when both scopes are complete", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new", { withObservation: false });
  const previous = emptySnapshot("scan-old", oldDiscovery.snapshot);
  const current = emptySnapshot("scan-new", newDiscovery.snapshot);
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["INSTALLATION_DISAPPEARED"]);

  const partial = discoveryFor("scan-new", { available: false });
  const partialResult = compareHistoricalEvidence({
    current: emptySnapshot("scan-new", partial.snapshot),
    previous,
    now: NOW,
  });
  assert.equal(
    partialResult.changes.some(
      (change) =>
        change.category === "INSTALLATION_DISAPPEARED" ||
        change.category === "INSTALLATION_APPEARED",
    ),
    false,
  );
  assert.match(partialResult.comparison.limitations.join(" "), /not interpreted|not asserted/);
});

test("installation appearance is reported only when the previous scope was complete", () => {
  const previousDiscovery = discoveryFor("scan-old", { withObservation: false });
  const currentDiscovery = discoveryFor("scan-new");
  assert.ok(currentDiscovery.installation);
  const result = compareHistoricalEvidence({
    current: emptySnapshot("scan-new", currentDiscovery.snapshot),
    previous: emptySnapshot("scan-old", previousDiscovery.snapshot),
    now: NOW,
  });
  assert.equal(result.comparison.status, "COMPLETE");
  assert.deepEqual(categories(result), ["INSTALLATION_APPEARED"]);
  assert.equal(result.changes[0]?.currentEvidenceId, currentDiscovery.installation.evidenceId);
  assert.match(
    result.changes[0]?.limitations.join(" ") ?? "",
    /depends on available path or registry data/,
  );
});

test("ambiguous installation identities are preserved and suppress appearance claims", () => {
  const oldDiscovery = discoveryFor("scan-old");
  assert.ok(oldDiscovery.installation);
  const duplicate = {
    ...oldDiscovery.installation,
    evidenceId: `${oldDiscovery.installation.evidenceId}-duplicate`,
  };
  const currentDiscovery = discoveryFor("scan-new");
  assert.ok(currentDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    installations: [oldDiscovery.installation, duplicate],
  });
  const current = emptySnapshot("scan-new", currentDiscovery.snapshot);
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.changes.some((change) => change.category === "AMBIGUOUS_MATCH"), true);
  assert.equal(
    result.changes.some(
      (change) =>
        change.category === "INSTALLATION_APPEARED" ||
        change.category === "INSTALLATION_DISAPPEARED",
    ),
    false,
  );
});

test("a file hash change is reported with both digests summarized", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new");
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...filesFor("scan-old", oldDiscovery.installation, [rawFile(oldDiscovery.installation)]),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...filesFor("scan-new", newDiscovery.installation, [
      rawFile(newDiscovery.installation, { hash: { algorithm: "sha256", value: "b".repeat(64), state: "COMPUTED" } }),
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["FILE_HASH_CHANGED"]);
  assert.equal(result.changes[0]?.previousValue, "sha256:aaaaaaaaaaaaaaaa…");
  assert.equal(result.changes[0]?.currentValue, "sha256:bbbbbbbbbbbbbbbb…");
  assert.match(result.changes[0]?.limitations.join(" ") ?? "", /not by itself evidence of cheating/);
});

test("an incomplete current hash is reported as unavailable, not as a hash change", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new");
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...filesFor("scan-old", oldDiscovery.installation, [rawFile(oldDiscovery.installation)]),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...filesFor("scan-new", newDiscovery.installation, [
      rawFile(newDiscovery.installation, {
        hash: { algorithm: "sha256", state: "FAILED" },
      }),
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["OBSERVATION_UNAVAILABLE"]);
  assert.equal(result.changes[0]?.previousValue, "hash computed");
  assert.equal(result.changes[0]?.currentValue, "FAILED");
  assert.match(result.changes[0]?.limitations.join(" ") ?? "", /not reported as changed or unchanged/);
});

test("a signature transition from VALID to INVALID is reported with both results", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new");
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...filesFor("scan-old", oldDiscovery.installation, [rawFile(oldDiscovery.installation)]),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...filesFor("scan-new", newDiscovery.installation, [
      rawFile(newDiscovery.installation, {
        signature: {
          status: "INVALID",
          method: "windows-authenticode",
          subject: "CN=BlueStack Systems, Inc.",
          issuer: "CN=Test CA",
          thumbprint: "ABC123",
          rawStatus: "HashMismatch",
          checkedAt: ISO_NEW,
        },
      }),
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["SIGNATURE_STATUS_CHANGED"]);
  assert.equal(result.changes[0]?.previousValue, "VALID");
  assert.equal(result.changes[0]?.currentValue, "INVALID");
  assert.match(result.changes[0]?.limitations.join(" ") ?? "", /not a statement about cheating/);
});

test("a file recorded as absent and later readable is a first observation, not a creation claim", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new");
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...filesFor("scan-old", oldDiscovery.installation, [
      rawFile(oldDiscovery.installation, {
        exists: false,
        hash: { algorithm: "sha256", state: "FILE_UNAVAILABLE" },
        signature: { status: "FILE_MISSING", method: "none", checkedAt: ISO_OLD },
      }),
    ]),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...filesFor("scan-new", newDiscovery.installation, [rawFile(newDiscovery.installation)]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["FIRST_OBSERVATION"]);
  assert.match(result.changes[0]?.explanation ?? "", /not proof that it was created/);
});

test("a file that becomes unreadable is an unavailable observation rather than a deletion", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new");
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...filesFor("scan-old", oldDiscovery.installation, [rawFile(oldDiscovery.installation)]),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...filesFor("scan-new", newDiscovery.installation, [
      rawFile(newDiscovery.installation, {
        pathValidation: "OUTSIDE_ROOT",
        hash: { algorithm: "sha256", state: "ACCESS_DENIED" },
        signature: { status: "UNAVAILABLE", method: "none", checkedAt: ISO_OLD },
      }),
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["OBSERVATION_UNAVAILABLE"]);
  assert.equal(result.changes[0]?.currentValue, "path validation OUTSIDE_ROOT");
});

test("different inspected file selections are reported as a scope change, not file additions", () => {
  const oldDiscovery = discoveryFor("scan-old");
  const newDiscovery = discoveryFor("scan-new");
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...filesFor("scan-old", oldDiscovery.installation, [rawFile(oldDiscovery.installation)]),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...filesFor("scan-new", newDiscovery.installation, [
      rawFile(newDiscovery.installation, { relativePath: "BstkRT.dll" }),
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["COLLECTION_SCOPE_CHANGED"]);
  assert.equal(
    result.changes.some((change) => change.category === "FIRST_OBSERVATION"),
    false,
  );
});

test("startup additions, removals and command changes are reported separately", () => {
  const previous = emptySnapshot("scan-old", {
    ...startupFor("scan-old", rawStartup([rawStartupEntry()])),
  });
  const current = emptySnapshot("scan-new", {
    ...startupFor(
      "scan-new",
      rawStartup([
        rawStartupEntry({
          name: "NewAgent",
          location: "HKCU Run (new)",
          command: '"C:\\Tools\\new.exe"',
        }),
      ]),
    ),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result).sort(), [
    "STARTUP_ENTRY_ADDED",
    "STARTUP_ENTRY_REMOVED",
  ]);
});

test("a startup command change is reported as a changed entry", () => {
  const previous = emptySnapshot("scan-old", {
    ...startupFor("scan-old", rawStartup([rawStartupEntry()])),
  });
  const current = emptySnapshot("scan-new", {
    ...startupFor(
      "scan-new",
      rawStartup([rawStartupEntry({ command: '"C:\\Tools\\agent.exe" --startup --verbose' })]),
    ),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["STARTUP_ENTRY_CHANGED"]);
  assert.match(result.changes[0]?.explanation ?? "", /command/);
});

test("an unavailable startup source is not treated as a removal", () => {
  const previous = emptySnapshot("scan-old", {
    ...startupFor("scan-old", rawStartup([rawStartupEntry()])),
  });
  const current = emptySnapshot("scan-new", {
    ...startupFor(
      "scan-new",
      rawStartup([], { unavailableSources: ["registry-hkcu-run"] }),
    ),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.changes.length, 0);
  assert.equal(result.comparison.domains.find((domain) => domain.domain === "startup-entries")?.status, "PARTIAL");
});

test("a startup cap prevents addition and removal claims", () => {
  const previous = emptySnapshot("scan-old", {
    ...startupFor("scan-old", rawStartup([rawStartupEntry()])),
  });
  const current = emptySnapshot("scan-new", {
    ...startupFor(
      "scan-new",
      rawStartup(
        [
          rawStartupEntry({
            name: "NewAgent",
            location: "HKCU Run (new)",
            command: '"C:\\Tools\\new.exe"',
          }),
        ],
        {
          warnings: [
            { code: "STARTUP_TASK_LIMIT", message: "Task limit reached.", occurrences: 1 },
          ],
        },
      ),
    ),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.changes.length, 0);
  assert.match(result.comparison.domains.find((domain) => domain.domain === "startup-entries")?.limitations.join(" ") ?? "", /limit was reached/);
});

test("security value transitions are reported with configuration context", () => {
  const previous = emptySnapshot("scan-old", {
    ...securityFor("scan-old", [securityObservation()]),
  });
  const current = emptySnapshot("scan-new", {
    ...securityFor("scan-new", [
      securityObservation({ value: "false", valueStatus: "VERIFIED" }),
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["SECURITY_CONFIGURATION_CHANGED"]);
  assert.equal(result.changes[0]?.previousValue, "true");
  assert.equal(result.changes[0]?.currentValue, "false");
  assert.match(result.changes[0]?.limitations.join(" ") ?? "", /not by itself proof of a security bypass/);
});

test("an unavailable security source does not produce a disabled-protection claim", () => {
  const previous = emptySnapshot("scan-old", {
    ...securityFor("scan-old", [securityObservation()]),
  });
  const current = emptySnapshot("scan-new", {
    ...securityFor("scan-new", [], [
      { source: "defender-status", status: "ACCESS_DENIED", detail: "Access is denied." },
      { source: "defender-preferences", status: "AVAILABLE", detail: null },
      { source: "security-center", status: "AVAILABLE", detail: null },
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.changes.length, 0);
  assert.match(result.comparison.domains.find((domain) => domain.domain === "security-observations")?.limitations.join(" ") ?? "", /not available in both scans/);
});

test("Defender exclusion additions are reported as configuration changes", () => {
  const previous = emptySnapshot("scan-old", {
    ...securityFor("scan-old", [securityObservation()]),
  });
  const current = emptySnapshot("scan-new", {
    ...securityFor("scan-new", [
      securityObservation(),
      securityObservation({
        category: "DEFENDER_EXCLUSION",
        label: "Excluded path",
        value: "C:\\Tools",
        source: "defender-preferences",
      }),
    ]),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.deepEqual(categories(result), ["SECURITY_CONFIGURATION_CHANGED"]);
  assert.equal(result.changes[0]?.matchStatus, "UNMATCHED");
  assert.match(result.changes[0]?.limitations.join(" ") ?? "", /not by itself evidence of cheating/);
});

test("different platforms, provenance or incompatible versions make a comparison INCOMPATIBLE", () => {
  const current = emptySnapshot("scan-new");
  const variants: Array<Partial<ScanJob>> = [
    { platform: "linux" },
    { collectorProvenance: "windows-native" },
    { scannerVersion: "1.0.0" },
  ];
  for (const overrides of variants) {
    const previous = emptySnapshot("scan-old", {
      job: makeJob("scan-old", overrides),
    });
    const result = compareHistoricalEvidence({ current, previous, now: NOW });
    assert.equal(result.comparison.status, "INCOMPATIBLE");
    assert.equal(result.changes.length, 0);
    assert.equal(result.comparison.domains.every((domain) => domain.status === "INCOMPATIBLE"), true);
  }
});

test("patch-level scanner version differences remain compatible", () => {
  const previous = emptySnapshot("scan-old", {
    job: makeJob("scan-old", { scannerVersion: "0.1.0" }),
  });
  const current = emptySnapshot("scan-new", {
    job: makeJob("scan-new", { scannerVersion: "0.1.9" }),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.notEqual(result.comparison.status, "INCOMPATIBLE");
});

test("a failed or cancelled previous scan is incompatible", () => {
  const current = emptySnapshot("scan-new");
  const variants: Array<Partial<ScanJob>> = [
    { status: "FAILED", error: { code: "SCAN_FAILED", message: "Collection failed." } },
    { status: "CANCELLED" },
  ];
  for (const overrides of variants) {
    const previous = emptySnapshot("scan-old", {
      job: makeJob("scan-old", overrides),
    });
    const result = compareHistoricalEvidence({ current, previous, now: NOW });
    assert.equal(result.comparison.status, "INCOMPATIBLE");
    assert.equal(result.changes.length, 0);
    assert.match(result.comparison.limitations.join(" "), /did not complete successfully/);
  }
});

test("a previous COMPLETED_WITH_WARNINGS scan is usable as a comparison baseline", () => {
  const oldDiscovery = discoveryFor("scan-old");
  assert.ok(oldDiscovery.installation);
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    job: makeJob("scan-old", {
      status: "COMPLETED_WITH_WARNINGS",
      warnings: [
        {
          code: "STARTUP_TASK_LIMIT",
          message: "The scheduled-task action limit was reached.",
          occurrences: 1,
        },
      ],
    }),
  });
  const newDiscovery = discoveryFor("scan-new");
  const current = emptySnapshot("scan-new", newDiscovery.snapshot);
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(result.comparison.status, "COMPLETE");
  assert.deepEqual(result.changes, []);
});

test("history redacts personal profile paths before they reach a change record", () => {
  const previous = emptySnapshot("scan-old", {
    ...startupFor(
      "scan-old",
      rawStartup([
        rawStartupEntry({
          command: '"C:\\Users\\Alice\\agent.exe" --startup',
          executablePath: "C:\\Users\\Alice\\agent.exe",
        }),
      ]),
    ),
  });
  const current = emptySnapshot("scan-new", {
    ...startupFor(
      "scan-new",
      rawStartup([
        rawStartupEntry({
          command: '"C:\\Users\\Alice\\agent.exe" --startup --new',
          executablePath: "C:\\Users\\Alice\\agent.exe",
        }),
      ]),
    ),
  });
  const result = compareHistoricalEvidence({ current, previous, now: NOW });
  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized, /Alice/);
  assert.match(serialized, /%USERPROFILE%/);
});

test("changes are deterministic and capped without duplicate records", () => {
  const oldDiscovery = discoveryFor("scan-old", { version: "5.4.70.1001" });
  const newDiscovery = discoveryFor("scan-new", { version: "5.4.80.2002" });
  assert.ok(oldDiscovery.installation && newDiscovery.installation);
  const oldEntries = Array.from({ length: MAX_HISTORY_CHANGES / 2 }, (_, index) =>
    rawStartupEntry({
      name: `Agent${index}`,
      location: `HKCU Run ${index}`,
      command: `"C:\\Tools\\agent${index}.exe"`,
    }),
  );
  const newEntries = oldEntries.map((entry) => ({
    ...entry,
    command: `${entry.command} --updated`,
  }));
  const oldSecurity = Array.from({ length: MAX_HISTORY_CHANGES / 2 }, (_, index) =>
    securityObservation({ label: `Policy ${index}`, value: "enabled" }),
  );
  const newSecurity = oldSecurity.map((entry) => ({ ...entry, value: "disabled" }));
  const previous = emptySnapshot("scan-old", {
    ...oldDiscovery.snapshot,
    ...startupFor("scan-old", rawStartup(oldEntries)),
    ...securityFor("scan-old", oldSecurity),
  });
  const current = emptySnapshot("scan-new", {
    ...newDiscovery.snapshot,
    ...startupFor("scan-new", rawStartup(newEntries)),
    ...securityFor("scan-new", newSecurity),
  });

  const first = compareHistoricalEvidence({ current, previous, now: NOW });
  const second = compareHistoricalEvidence({ current, previous, now: NOW });
  assert.equal(first.changes.length, MAX_HISTORY_CHANGES);
  assert.equal(first.comparison.changesTruncated, true);
  assert.equal(first.comparison.changeCount, MAX_HISTORY_CHANGES);
  assert.equal(first.comparison.status, "PARTIAL");
  assert.equal(new Set(first.changes.map((change) => change.changeId)).size, MAX_HISTORY_CHANGES);
  assert.deepEqual(first, second);
});

test("history persistence is idempotent and survives reopening the database", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dynix-history-"));
  const dbPath = join(dir, "scanner.sqlite");
  try {
    const db = openDatabase(dbPath);
    ensureScannerSchema(db);
    const persistence = createScannerPersistence(db);
    await persistence.createJob(makeJob("scan-history-1"));
    const result = compareHistoricalEvidence({
      current: emptySnapshot("scan-history-1"),
      previous: null,
      now: NOW,
    });
    await persistence.saveHistoryComparison("scan-history-1", result.comparison, result.changes);
    await persistence.saveHistoryComparison("scan-history-1", result.comparison, result.changes);
    assert.equal((await persistence.getHistoryComparison("scan-history-1"))?.status, "NO_HISTORY");
    assert.equal((await persistence.listHistoryChanges("scan-history-1", { limit: 10, offset: 0 })).length, 0);
    db.close();

    const reopened = openDatabase(dbPath);
    ensureScannerSchema(reopened);
    const after = createScannerPersistence(reopened);
    const loaded = await after.getHistoryComparison("scan-history-1");
    assert.equal(loaded?.status, "NO_HISTORY");
    assert.equal(loaded?.scanId, "scan-history-1");
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("previous scan selection skips failed and cancelled scans", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(makeJob("scan-complete", { completedAt: ISO_OLD }));
  await persistence.createJob(
    makeJob("scan-failed", {
      status: "FAILED",
      error: { code: "SCAN_FAILED", message: "Collection failed." },
      createdAt: "2026-10-19T10:10:00.000Z",
      completedAt: "2026-10-19T10:11:00.000Z",
    }),
  );
  await persistence.createJob(
    makeJob("scan-cancelled", {
      status: "CANCELLED",
      createdAt: "2026-10-19T10:20:00.000Z",
      completedAt: "2026-10-19T10:21:00.000Z",
    }),
  );
  const previous = await persistence.findPreviousCompletedScan({
    scanId: "scan-current",
    createdAt: NOW,
  });
  assert.equal(previous?.scanId, "scan-complete");
  db.close();
});

test("a persistence failure during history comparison is isolated as a warning", async () => {
  const db = openDatabase(":memory:");
  ensureScannerSchema(db);
  const base = createScannerPersistence(db);
  const failing: ScanPersistencePort = {
    ...base,
    saveHistoryComparison: async () => {
      throw new Error("disk full");
    },
  };
  const orchestrator = createScanOrchestrator({
    persistence: failing,
    processCollector: createMockProcessCollector([mockProcessRecord()]),
  });
  const started = await orchestrator.startScan({ gameProfile: "free_fire" });
  const job = await waitForTerminalScan(failing, started.scanId);
  assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
  assert.equal(
    job.warnings.some((warning) => warning.code === "HISTORY_COMPARISON_FAILED"),
    true,
  );
  assert.equal(await failing.getHistoryComparison(started.scanId), null);
  assert.equal((await failing.listProcessEvidence(started.scanId, { limit: 10, offset: 0 })).length, 1);
  db.close();
});

async function startScan(context: Awaited<ReturnType<typeof createTestApp>>): Promise<string> {
  const response = await context.app.inject({
    method: "POST",
    url: "/api/scanner/scans",
    payload: { gameProfile: "free_fire" },
  });
  assert.equal(response.statusCode, 202);
  return (response.json() as { scan: { scanId: string } }).scan.scanId;
}

test("completed scans are compared automatically and exposed through the history API", async () => {
  let entries: RawStartupEntry[] = [rawStartupEntry()];
  let aiCalls = 0;
  const context = await createTestApp({
    fetchImpl: async () => {
      aiCalls += 1;
      throw new Error("AI provider must not be called");
    },
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
      emulatorDiscoveryCollector: null,
      emulatorFileCollector: null,
      baselineProvider: null,
      securityCollector: null,
      startupCollector: {
        provenance: "mocked",
        scannerVersion: SCANNER_VERSION,
        inspectStartup: async () => rawStartup(entries),
      },
    },
  });
  try {
    const firstScanId = await startScan(context);
    const firstJob = await waitForTerminalScan(context.scanner.persistence, firstScanId);
    assert.equal(firstJob.findingsCount, 0);

    const firstHistory = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${firstScanId}/history`,
    });
    assert.equal(firstHistory.statusCode, 200);
    const firstBody = firstHistory.json() as {
      comparison: { status: string; previousScanId: string | null; changeCount: number };
      changes: unknown[];
      count: number;
    };
    assert.equal(firstBody.comparison.status, "NO_HISTORY");
    assert.equal(firstBody.count, 0);

    await new Promise((resolve) => setTimeout(resolve, 10));
    entries = [
      rawStartupEntry({ command: '"C:\\Tools\\agent.exe" --updated' }),
      rawStartupEntry({ name: "NewAgent", location: "HKCU Run (new)", command: '"C:\\Tools\\new.exe"' }),
    ];
    const secondScanId = await startScan(context);
    const secondJob = await waitForTerminalScan(context.scanner.persistence, secondScanId);
    assert.equal(secondJob.findingsCount, 0);
    assert.equal(aiCalls, 0);

    const secondHistory = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${secondScanId}/history?limit=1&offset=0`,
    });
    assert.equal(secondHistory.statusCode, 200);
    const secondBody = secondHistory.json() as {
      comparison: { status: string; previousScanId: string | null; changeCount: number };
      changes: Array<{ category: string; scanId: string }>;
      count: number;
      limit: number;
      offset: number;
    };
    assert.equal(secondBody.comparison.previousScanId, firstScanId);
    assert.equal(secondBody.comparison.status, "COMPLETE");
    assert.equal(secondBody.comparison.changeCount, 2);
    assert.equal(secondBody.count, 2);
    assert.equal(secondBody.limit, 1);
    assert.equal(secondBody.changes.length, 1);
    assert.equal(secondBody.changes[0]?.scanId, secondScanId);
    assert.deepEqual(
      secondBody.changes.map((change) => change.category),
      ["STARTUP_ENTRY_ADDED"],
    );

    const secondPage = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${secondScanId}/history?limit=1&offset=1`,
    });
    assert.equal(secondPage.statusCode, 200);
    assert.equal((secondPage.json() as { changes: unknown[] }).changes.length, 1);

    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${secondScanId}/findings`,
    });
    assert.equal((findings.json() as { count: number }).count, 0);

    const invalid = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${secondScanId}/history?limit=0`,
    });
    assert.equal(invalid.statusCode, 400);

    const missing = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/scan-missing/history",
    });
    assert.equal(missing.statusCode, 404);
  } finally {
    await context.cleanup();
  }
});

test("startup entries remain configurable evidence in the history response", () => {
  const snapshot: StartupEntry | undefined = startupFor(
    "scan-history",
    rawStartup([rawStartupEntry({ command: '"C:\\Tools\\agent.exe" --token=secret' })]),
  ).startupEntries?.[0];
  assert.ok(snapshot);
  assert.equal(snapshot.source, "registry-hkcu-run");
});
