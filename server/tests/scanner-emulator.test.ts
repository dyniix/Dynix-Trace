import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  createFailedEmulatorDiscovery,
  normalizeEmulatorDiscovery,
  normalizeInstallPath,
  parseEmulatorVersion,
  type EmulatorNormalizeContext,
} from "../src/scanner/emulator-normalize.ts";
import {
  parseEmulatorDiscoveryContract,
  parseEmulatorInstallationContract,
  scanJobSchema,
} from "../src/scanner/contracts.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";
import { emulatorCoverageDetails } from "../src/scanner/analysis/coverage.ts";
import type { RawEmulatorDiscovery, RawEmulatorObservation } from "../src/scanner/ports.ts";

const CONTEXT: EmulatorNormalizeContext = {
  scanId: "scan-emu-1",
  discoveryTimestamp: "2026-01-01T00:00:00.000Z",
  source: "windows-native",
};

const ALL_SOURCES_AVAILABLE = [
  { source: "registry-hklm-64" as const, available: true, detail: null },
  { source: "registry-hklm-32" as const, available: true, detail: null },
  { source: "registry-hkcu" as const, available: true, detail: null },
  { source: "registry-hkcu-32" as const, available: true, detail: null },
  { source: "known-install-location" as const, available: true, detail: null },
];

function rawDiscovery(
  observations: RawEmulatorObservation[],
  overrides: Partial<RawEmulatorDiscovery> = {},
): RawEmulatorDiscovery {
  return {
    observations,
    sourceStatuses: ALL_SOURCES_AVAILABLE,
    warnings: [],
    ...overrides,
  };
}

function bs5Observation(overrides: Partial<RawEmulatorObservation> = {}): RawEmulatorObservation {
  return {
    family: "bluestacks-5",
    source: "registry-hklm-64",
    displayName: "BlueStacks 5",
    observedVersion: "5.4.70.1001",
    installPath: "C:\\Program Files\\BlueStacks_nxt",
    registryKey: "BlueStacks_nxt",
    ...overrides,
  };
}

test("version parsing accepts only plain dotted versions", () => {
  assert.deepEqual(parseEmulatorVersion("5.4"), {
    major: 5,
    minor: 4,
    build: null,
    revision: null,
  });
  assert.deepEqual(parseEmulatorVersion("v5.4.70.1001"), {
    major: 5,
    minor: 4,
    build: 70,
    revision: 1001,
  });
  assert.deepEqual(parseEmulatorVersion(" 5.9 "), {
    major: 5,
    minor: 9,
    build: null,
    revision: null,
  });
  for (const raw of ["5", "5.4 beta", "unknown", "", "5.4.70.1001.2", "5.4,70", "v", "5..4"]) {
    assert.equal(parseEmulatorVersion(raw), null, `"${raw}" must stay unresolved`);
  }
  assert.equal(parseEmulatorVersion(null), null);
});

test("install paths are only kept when they are plain local paths", () => {
  assert.deepEqual(normalizeInstallPath("C:\\Program Files\\BlueStacks_nxt\\"), {
    path: "C:\\Program Files\\BlueStacks_nxt",
    invalid: false,
  });
  assert.deepEqual(normalizeInstallPath("\\\\server\\share"), {
    path: "\\\\server\\share",
    invalid: false,
  });
  for (const raw of ["program files\\bluestacks", "C:relative\\path", '"C:\\Games"', "C:\\a;b", "C:\\x&y"]) {
    assert.deepEqual(normalizeInstallPath(raw), { path: null, invalid: true }, `"${raw}" must be rejected`);
  }
  assert.deepEqual(normalizeInstallPath(null), { path: null, invalid: false });
  assert.deepEqual(normalizeInstallPath("   "), { path: null, invalid: false });
});

test("a confirmed BlueStacks 5 installation merges registry and location observations of the same path", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation(),
      {
        family: "bluestacks-5",
        source: "known-install-location",
        installPath: "C:\\Program Files\\BlueStacks_nxt",
      },
    ]),
    CONTEXT,
  );

  assert.equal(result.installations.length, 1);
  const installation = result.installations[0];
  assert.equal(installation.family, "bluestacks-5");
  assert.equal(installation.category, "CONFIRMED");
  assert.equal(installation.versionMatch, "MATCH");
  assert.equal(installation.confidence, "OBSERVED");
  assert.equal(installation.targetVersion, "5");
  assert.equal(installation.evidenceId, "scan-emu-1:emulator:bluestacks-5:0");
  assert.equal(installation.observations.length, 2, "both sources stay visible");
  assert.equal(installation.registryKey, "BlueStacks_nxt");
  assert.equal(installation.limitations.length, 0, "registry evidence needs no inferred hint caveat");
  assert.deepEqual(parseEmulatorInstallationContract(installation), installation);

  assert.equal(result.discovery.status, "COMPLETED");
  assert.equal(result.discovery.installationsFound, 1);
  assert.equal(result.discovery.unresolvedVersionCount, 0);
  assert.equal(result.discovery.provenance, "windows-native");
  const bs5 = result.discovery.targets.find((target) => target.family === "bluestacks-5");
  const msi = result.discovery.targets.find((target) => target.family === "msi-5");
  assert.equal(bs5?.outcome, "CONFIRMED");
  assert.equal(bs5?.installationCount, 1);
  assert.equal(msi?.outcome, "NOT_DETECTED");
  assert.deepEqual(
    result.discovery.targets.map((target) => target.family),
    ["bluestacks-5", "bluestacks-4", "msi-5", "msi-4"],
  );
  assert.deepEqual(parseEmulatorDiscoveryContract(result.discovery), result.discovery);
});

test("the MSI App Player 5 family is detected independently from BlueStacks 5", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation(),
      bs5Observation({
        family: "msi-5",
        source: "registry-hkcu",
        displayName: "MSI App Player",
        observedVersion: "5.4.100.1054",
        installPath: "C:\\Program Files\\BlueStacks_msi5",
        registryKey: "BlueStacks_msi5",
      }),
    ]),
    CONTEXT,
  );

  assert.equal(result.installations.length, 2);
  const msi = result.installations.find((installation) => installation.family === "msi-5");
  assert.equal(msi?.category, "CONFIRMED");
  assert.equal(msi?.productName, "MSI App Player 5");
  assert.equal(msi?.targetVersion, "5");
  const msiOutcome = result.discovery.targets.find((target) => target.family === "msi-5");
  assert.equal(msiOutcome?.outcome, "CONFIRMED");
});

test("a version outside the target major is a mismatch, never a confirmation", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([bs5Observation({ observedVersion: "6.0.100.2000" })]),
    CONTEXT,
  );

  assert.equal(result.installations[0].category, "VERSION_MISMATCH");
  assert.equal(result.installations[0].versionMatch, "MISMATCH");
  const outcome = result.discovery.targets.find((target) => target.family === "bluestacks-5");
  assert.equal(outcome?.outcome, "VERSION_MISMATCH");
});

test("an unlocated registry installation states that file checks cannot run", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([bs5Observation({ installPath: null })]),
    CONTEXT,
  );
  assert.equal(result.installations[0].installPath, null);
  assert.equal(result.installations[0].confidence, "OBSERVED");
  assert.ok(
    result.installations[0].limitations.some((line) =>
      line.includes("file integrity checks cannot run"),
    ),
  );
});

test("a non-identifying display name is disclosed and keyed evidence is reviewed", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation({
        family: "msi-5",
        displayName: "ΞVΞ Stacks",
        observedVersion: "6.99.99.999",
        installPath: null,
        registryKey: "BlueStacks_msi5",
      }),
    ]),
    CONTEXT,
  );

  const installation = result.installations[0];
  assert.equal(installation.family, "msi-5");
  assert.equal(installation.observedVersion, "6.99.99.999");
  assert.ok(
    installation.limitations.some((line) => line.includes("relied on the uninstall key")),
  );
});

test("a missing or unparsable version stays unresolved and is reported", () => {
  const missing = normalizeEmulatorDiscovery(rawDiscovery([bs5Observation({ observedVersion: null })]), CONTEXT);
  assert.equal(missing.installations[0].category, "VERSION_UNRESOLVED");
  assert.equal(missing.installations[0].observedVersion, null);
  assert.equal(missing.discovery.unresolvedVersionCount, 1);
  assert.equal(
    missing.warnings.some((warning) => warning.code === "EMULATOR_VERSION_UNRESOLVED"),
    false,
    "a missing version is unresolved without claiming a bad version value",
  );

  const malformed = normalizeEmulatorDiscovery(
    rawDiscovery([bs5Observation({ observedVersion: "5.4 beta 2" })]),
    CONTEXT,
  );
  assert.equal(malformed.installations[0].category, "VERSION_UNRESOLVED");
  assert.equal(malformed.installations[0].observedVersion, "5.4 beta 2");
  assert.equal(malformed.installations[0].normalizedVersion, null);
  assert.equal(
    malformed.warnings.some((warning) => warning.code === "EMULATOR_VERSION_UNRESOLVED"),
    true,
  );
});

test("a directory-only hint is inferred evidence, not an installation proof", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      {
        family: "msi-5",
        source: "known-install-location",
        installPath: "C:\\Program Files\\BlueStacks_msi5",
      },
    ]),
    CONTEXT,
  );

  const installation = result.installations[0];
  assert.equal(installation.confidence, "INFERRED");
  assert.equal(installation.category, "VERSION_UNRESOLVED");
  assert.equal(installation.observations[0].source, "known-install-location");
  assert.ok(installation.limitations.some((line) => line.includes("discovery hint")));
  const outcome = result.discovery.targets.find((target) => target.family === "msi-5");
  assert.equal(outcome?.outcome, "VERSION_UNRESOLVED");
});

test("two installations of the same family stay separate records", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation(),
      bs5Observation({
        installPath: "D:\\BlueStacks_nxt",
        registryKey: "BlueStacks_nxt",
      }),
    ]),
    CONTEXT,
  );

  assert.equal(result.installations.length, 2);
  assert.deepEqual(
    result.installations.map((installation) => installation.evidenceId),
    ["scan-emu-1:emulator:bluestacks-5:0", "scan-emu-1:emulator:bluestacks-5:1"],
  );
  assert.equal(result.discovery.installationsFound, 2);
});

test("conflicting versions for one installation are preserved with a warning", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation(),
      bs5Observation({
        source: "registry-hkcu",
        observedVersion: "5.4.80.1002",
      }),
    ]),
    CONTEXT,
  );

  assert.equal(result.installations.length, 1);
  const installation = result.installations[0];
  assert.equal(installation.observedVersion, "5.4.70.1001", "the 64-bit HKLM value has precedence");
  assert.equal(installation.conflicts.length, 2);
  assert.equal(result.discovery.conflictingObservations.length, 2);
  assert.equal(
    result.warnings.some((warning) => warning.code === "EMULATOR_VERSION_CONFLICT"),
    true,
  );
  assert.equal(installation.category, "CONFIRMED", "a conflict does not hide a matching primary version");
});

test("partial discovery never turns missing families into a negative result", () => {
  const sourceStatuses = ALL_SOURCES_AVAILABLE.map((status) =>
    status.source === "registry-hkcu"
      ? { ...status, available: false, detail: "The registry view could not be read." }
      : status,
  );
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([], { sourceStatuses }),
    CONTEXT,
  );

  assert.equal(result.discovery.status, "PARTIAL");
  assert.equal(result.discovery.sourcesUnavailable.length, 1);
  assert.equal(
    result.warnings.some((warning) => warning.code === "EMULATOR_SOURCE_UNAVAILABLE"),
    true,
  );
  assert.equal(
    result.warnings.some((warning) => warning.code === "EMULATOR_DISCOVERY_PARTIAL"),
    true,
  );
  assert.equal(
    result.limitations.some((line) => line.includes("cannot be ruled out")),
    true,
  );
  for (const target of result.discovery.targets) {
    assert.equal(target.outcome, "UNKNOWN", `${target.family} must not be reported as not detected`);
  }
});

test("a completed discovery with readable sources can honestly report not detected", () => {
  const result = normalizeEmulatorDiscovery(rawDiscovery([]), CONTEXT);
  assert.equal(result.discovery.status, "COMPLETED");
  for (const target of result.discovery.targets) {
    assert.equal(target.outcome, "NOT_DETECTED");
    assert.equal(target.installationCount, 0);
  }
});

test("a discovery without any checked source is failed, not empty", () => {
  const result = normalizeEmulatorDiscovery(rawDiscovery([], { sourceStatuses: [] }), CONTEXT);
  assert.equal(result.discovery.status, "FAILED");
  assert.equal(result.discovery.installationsFound, 0);
  for (const target of result.discovery.targets) {
    assert.equal(target.outcome, "UNKNOWN");
  }
  assert.equal(parseEmulatorDiscoveryContract(result.discovery).status, "FAILED");
});

test("when every checked source is unavailable the discovery is failed", () => {
  const sourceStatuses = ALL_SOURCES_AVAILABLE.map((status) => ({
    ...status,
    available: false,
    detail: "unreadable",
  }));
  const result = normalizeEmulatorDiscovery(rawDiscovery([], { sourceStatuses }), CONTEXT);
  assert.equal(result.discovery.status, "FAILED");
});

test("mocked provenance is stated explicitly and never disguised as native data", () => {
  const result = normalizeEmulatorDiscovery(rawDiscovery([bs5Observation({ source: "mocked" })]), {
    ...CONTEXT,
    source: "mocked",
  });
  assert.equal(result.discovery.provenance, "mocked");
  assert.equal(
    result.limitations.some((line) => line.includes("simulated test data")),
    true,
  );
});

test("an invalid install path is dropped with a warning instead of being stored", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([bs5Observation({ installPath: "C:\\Games; rm -rf" })]),
    CONTEXT,
  );
  assert.equal(result.installations[0].installPath, null);
  assert.equal(
    result.warnings.some((warning) => warning.code === "EMULATOR_PATH_INVALID"),
    true,
  );
});

test("the failed discovery factory produces a valid, explicit failure representation", () => {
  const discovery = createFailedEmulatorDiscovery(CONTEXT, "The registry query timed out.");
  assert.equal(discovery.status, "FAILED");
  assert.equal(discovery.discoveryId, "scan-emu-1:emulator-discovery");
  assert.equal(discovery.warnings[0]?.code, "EMULATOR_DISCOVERY_FAILED");
  for (const target of discovery.targets) {
    assert.equal(target.outcome, "UNKNOWN");
  }
  assert.deepEqual(parseEmulatorDiscoveryContract(discovery), discovery);
});

function emulatorJob() {
  const job = scanJobSchema.parse({
    scanId: "scan-emu-1",
    status: "QUEUED",
    platform: "win32",
    scannerVersion: "0.1.0",
    collectorProvenance: "mocked",
    progress: null,
    checksAttempted: 0,
    checksCompleted: 0,
    processCount: 0,
    findingsCount: 0,
    warnings: [],
    limitations: [],
    error: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    startedAt: null,
    completedAt: null,
  });
  return job;
}

test("emulator evidence and discovery results round-trip through the persistence port", async () => {
  const db = new DatabaseSync(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(emulatorJob());

  const normalized = normalizeEmulatorDiscovery(rawDiscovery([bs5Observation()]), CONTEXT);
  await persistence.appendEmulatorEvidence(CONTEXT.scanId, normalized.installations);
  await persistence.appendEmulatorEvidence(CONTEXT.scanId, normalized.installations);
  await persistence.saveEmulatorDiscovery(CONTEXT.scanId, normalized.discovery);

  const evidence = await persistence.listEmulatorEvidence(CONTEXT.scanId);
  assert.equal(evidence.length, 1, "repeated appends stay idempotent");
  assert.deepEqual(evidence[0], normalized.installations[0]);

  const discovery = await persistence.getEmulatorDiscovery(CONTEXT.scanId);
  assert.deepEqual(discovery, normalized.discovery);

  assert.deepEqual(await persistence.listEmulatorEvidence("scan-other"), []);
  assert.equal(await persistence.getEmulatorDiscovery("scan-other"), null);
  db.close();
});

test("BlueStacks 4 is a separate target from BlueStacks 5", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation(),
      bs5Observation({
        family: "bluestacks-4",
        source: "registry-hklm-32",
        displayName: "BlueStacks 4",
        observedVersion: "4.280.0.1022",
        installPath: "C:\\Program Files\\BlueStacks",
        registryKey: "BlueStacks",
      }),
    ]),
    CONTEXT,
  );

  assert.equal(result.installations.length, 2);
  const bs4 = result.installations.find((installation) => installation.family === "bluestacks-4");
  assert.equal(bs4?.productName, "BlueStacks 4");
  assert.equal(bs4?.targetVersion, "4");
  assert.equal(bs4?.category, "CONFIRMED");
  const bs4Outcome = result.discovery.targets.find((target) => target.family === "bluestacks-4");
  assert.equal(bs4Outcome?.outcome, "CONFIRMED");
  assert.equal(bs4Outcome?.installationCount, 1);
});

test("any supported BlueStacks 5 and 4 point release matches its major target", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation({ observedVersion: "5.22.0.1102" }),
      bs5Observation({
        family: "bluestacks-4",
        observedVersion: "4.280.0.1022",
        installPath: "C:\\Program Files\\BlueStacks",
        registryKey: "BlueStacks",
      }),
    ]),
    CONTEXT,
  );

  assert.deepEqual(
    result.installations.map((installation) => installation.category),
    ["CONFIRMED", "CONFIRMED"],
  );
  assert.deepEqual(
    result.installations.map((installation) => installation.versionMatch),
    ["MATCH", "MATCH"],
  );
  assert.equal(
    emulatorCoverageDetails(result.installations[0], "5").compatibilityStatus,
    "SUPPORTED_TARGET",
  );
  assert.equal(
    emulatorCoverageDetails(result.installations[1], "4").compatibilityStatus,
    "SUPPORTED_TARGET",
  );
});

test("coverage still reports a different major version as a mismatch", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([bs5Observation({ observedVersion: "4.280.0.1022" })]),
    CONTEXT,
  );
  const coverage = emulatorCoverageDetails(result.installations[0], "5");
  assert.equal(coverage.compatibilityStatus, "VERSION_MISMATCH");
  assert.ok(coverage.missingEvidence.some((line) => line.includes("not the supported target (5)")));
});

test("MSI App Player 5 and 4 are separate major-line targets", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation({
        family: "msi-5",
        displayName: "MSI App Player",
        observedVersion: "5.4.100.1054",
        installPath: "C:\\Program Files\\BlueStacks_msi5",
        registryKey: "BlueStacks_msi5",
      }),
      bs5Observation({
        family: "msi-4",
        source: "registry-hklm-32",
        displayName: "MSI App Player 4",
        observedVersion: "4.280.0.1022",
        installPath: "C:\\Program Files\\BlueStacks_msi4",
        registryKey: "BlueStacks_msi4",
      }),
    ]),
    CONTEXT,
  );

  const msi5 = result.installations.find((installation) => installation.family === "msi-5");
  const msi4 = result.installations.find((installation) => installation.family === "msi-4");
  assert.equal(msi5?.productName, "MSI App Player 5");
  assert.equal(msi5?.targetVersion, "5");
  assert.equal(msi5?.versionMatch, "MATCH");
  assert.equal(msi5?.category, "CONFIRMED");
  assert.equal(msi4?.productName, "MSI App Player 4");
  assert.equal(msi4?.targetVersion, "4");
  assert.equal(msi4?.versionMatch, "MATCH");
  assert.equal(msi4?.category, "CONFIRMED");
  assert.equal(
    emulatorCoverageDetails(msi5, "5").compatibilityStatus,
    "SUPPORTED_TARGET",
  );
  assert.equal(
    emulatorCoverageDetails(msi4, "4").compatibilityStatus,
    "SUPPORTED_TARGET",
  );
  assert.equal(
    result.discovery.targets.find((target) => target.family === "msi-5")?.outcome,
    "CONFIRMED",
  );
  assert.equal(
    result.discovery.targets.find((target) => target.family === "msi-4")?.outcome,
    "CONFIRMED",
  );
});

test("an explicit MSI key keeps its major line even when the version is a decoy", () => {
  const result = normalizeEmulatorDiscovery(
    rawDiscovery([
      bs5Observation({
        family: "msi-5",
        source: "registry-hkcu",
        displayName: "ΞVΞ Stacks",
        observedVersion: "6.99.99.999",
        installPath: "C:\\Program Files\\BlueStacks_msi5",
        registryKey: "BlueStacks_msi5",
      }),
    ]),
    CONTEXT,
  );

  const installation = result.installations[0];
  assert.equal(installation.family, "msi-5");
  assert.equal(installation.productName, "MSI App Player 5");
  assert.equal(installation.targetVersion, "5");
  assert.equal(installation.versionMatch, "MISMATCH");
  assert.equal(installation.category, "VERSION_MISMATCH");
  assert.equal(
    result.discovery.targets.find((target) => target.family === "msi-5")?.outcome,
    "VERSION_MISMATCH",
  );
  assert.ok(
    installation.limitations.some((line) => line.includes("relied on the uninstall key")),
  );
  assert.equal(
    installation.limitations.some((line) => line.includes("product level")),
    false,
  );
});
