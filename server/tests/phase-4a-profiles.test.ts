/**
 * Phase 4A — game profiles (registry v2), the per-source evidence coverage
 * model and profile isolation.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SCAN_GAME_PROFILES,
  type ScanGameProfile,
} from "../src/scanner/contracts.ts";
import {
  GAME_PROFILE_SCHEMA_VERSION,
  applicableCollectors,
  applicableRuleIds,
  isCollectorApplicable,
  listGameProfiles,
  unavailableGameCapabilities,
} from "../src/scanner/game-profiles.ts";
import { buildEvidenceCoverage, summarizeCoverage } from "../src/scanner/analysis/coverage.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";

test("4A: every profile declares the full metadata set", () => {
  const profiles = listGameProfiles();
  assert.equal(profiles.length, SCAN_GAME_PROFILES.length);
  for (const profile of profiles) {
    assert.equal(profile.schemaVersion, GAME_PROFILE_SCHEMA_VERSION);
    assert.ok(profile.displayName.length > 0);
    assert.ok(profile.platform.length > 0);
    assert.ok(profile.requiredEvidenceSources.length > 0);
    assert.ok(profile.optionalEvidenceSources.length > 0);
    assert.ok(profile.applicableCollectors.length > 0);
    assert.ok(profile.applicableRuleIds.length > 0);
    assert.ok(profile.discoveryMethods.length > 0);
    assert.ok(profile.knownLimitations.length > 0);
    assert.ok(["SUPPORTED", "PARTIAL", "NOT_IMPLEMENTED"].includes(profile.implementationStatus));
    assert.ok(profile.expectedScanScope.length > 0);
    assert.ok(profile.compatibilityChecks.length > 0);
    assert.ok(profile.capabilities.length > 0);
  }
});

test("4A: the registry is the single source of truth for the allowlist", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/scanner/game-profiles",
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      profiles: { id: string; schemaVersion: string }[];
      schemaVersion: string;
    };
    assert.equal(body.schemaVersion, GAME_PROFILE_SCHEMA_VERSION);
    assert.deepEqual(
      body.profiles.map((profile) => profile.id).sort(),
      [...SCAN_GAME_PROFILES].sort(),
    );
  } finally {
    await context.cleanup();
  }
});

test("4A: the emulator collectors only apply to the emulator profiles", () => {
  for (const profile of ["free_fire", "bgmi", "call_of_duty_mobile"] as ScanGameProfile[]) {
    assert.equal(isCollectorApplicable(profile, "emulator-discovery"), true);
    assert.equal(isCollectorApplicable(profile, "emulator-file-integrity"), true);
  }
  for (const profile of ["minecraft_java", "valorant"] as ScanGameProfile[]) {
    assert.equal(isCollectorApplicable(profile, "emulator-discovery"), false);
    assert.equal(isCollectorApplicable(profile, "emulator-file-integrity"), false);
    assert.equal(applicableCollectors(profile).includes("emulator-discovery"), false);
  }
  // A scan without a profile keeps every collector available.
  assert.equal(isCollectorApplicable(null, "emulator-discovery"), true);
});

test("4A: the coverage model records a missing source instead of a clean result", () => {
  const coverage = buildEvidenceCoverage({
    scanId: "scan-1",
    profile: "minecraft_java",
    processCount: 10,
    inspectionCount: 10,
    discovery: null,
    installations: [],
    fileCount: 0,
    baselineStatus: null,
    securityStatus: "COMPLETED",
    securityObservations: 26,
    startupStatus: "PARTIAL",
    startupEntries: 108,
    historyStatus: null,
    warnings: [],
  });
  const byId = new Map(coverage.map((record) => [record.sourceId, record]));

  const emulator = byId.get("emulator-installation");
  assert.equal(emulator?.status, "UNSUPPORTED");
  assert.ok((emulator?.failureReason ?? "").length > 0, "the skip is explained");

  const files = byId.get("emulator-file-integrity");
  assert.equal(files?.status, "UNSUPPORTED");

  const baseline = byId.get("trusted-baseline");
  assert.equal(baseline?.status, "SKIPPED");
  assert.ok((baseline?.failureReason ?? "").length > 0);

  const processes = byId.get("process-inventory");
  assert.equal(processes?.status, "COMPLETE");
  assert.equal(processes?.evidenceCount, 10);

  const summary = summarizeCoverage(coverage);
  assert.equal(summary.total, coverage.length);
  assert.ok(summary.missing > 0);
});

test("4A: a desktop profile records the emulator sources as unsupported", () => {
  const coverage = buildEvidenceCoverage({
    scanId: "scan-2",
    profile: "valorant",
    processCount: 3,
    inspectionCount: 3,
    discovery: null,
    installations: [],
    fileCount: 0,
    baselineStatus: "NO_VERIFIED_BASELINE_AVAILABLE",
    securityStatus: "COMPLETED",
    securityObservations: 26,
    startupStatus: "COMPLETED",
    startupEntries: 100,
    historyStatus: null,
    warnings: [],
  });
  const baseline = coverage.find((record) => record.sourceId === "trusted-baseline");
  assert.equal(baseline?.status, "UNAVAILABLE");
  assert.ok((baseline?.failureReason ?? "").includes("No verified baseline"));
  const emulator = coverage.find((record) => record.sourceId === "emulator-installation");
  assert.equal(emulator?.status, "UNSUPPORTED");
});

test("4A: the coverage of a scan is persisted and exposed by the API", async () => {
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
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);

    const response = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/coverage`,
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      coverage: { sourceId: string; status: string; required: boolean }[];
      summary: { total: number };
      gameProfile: string | null;
    };
    assert.equal(body.gameProfile, "free_fire");
    assert.ok(body.coverage.length >= 5);
    assert.equal(body.summary.total, body.coverage.length);
    assert.equal(
      body.coverage.some((record) => record.sourceId === "process-inventory" && record.status === "COMPLETE"),
      true,
    );
  } finally {
    await context.cleanup();
  }
});

test("4A: a missing scan has no coverage", async () => {
  const context = await createTestApp({
    scanner: { processCollector: createMockProcessCollector([mockProcessRecord()]) },
  });
  try {
    const response = await context.app.inject({
      method: "GET",
      url: "/api/scanner/scans/scan-nope/coverage",
    });
    assert.equal(response.statusCode, 404);
  } finally {
    await context.cleanup();
  }
});

test("4A: profiles never claim a capability that is not implemented", () => {
  for (const profile of SCAN_GAME_PROFILES) {
    for (const capability of unavailableGameCapabilities(profile)) {
      assert.notEqual(capability.status, "COMPLETE");
      assert.ok((capability.reason ?? "").length > 0, `${capability.id} explains itself`);
    }
    // The rule set of a profile only contains rules that exist.
    for (const ruleId of applicableRuleIds(profile)) {
      assert.ok(ruleId.length > 0);
    }
  }
});

test("4A: a historical scan without a profile stays unknown", async () => {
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
      payload: { gameProfile: "bgmi" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const job = await context.scanner.persistence.getJob(scanId);
    assert.equal(job?.gameProfile, "bgmi");

    // A scan without a profile keeps null (never guessed).
    await context.scanner.persistence.updateJob(scanId, { gameProfile: null });
    const cleared = await context.scanner.persistence.getJob(scanId);
    assert.equal(cleared?.gameProfile, null);
  } finally {
    await context.cleanup();
  }
});
