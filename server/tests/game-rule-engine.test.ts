/**
 * Phase 3B — game-specific rule architecture, isolation and coverage.
 *
 * The rules here assert that the *architecture* behaves correctly. They do not
 * pretend that a game-specific cheat detector exists: no such detector is
 * implemented, and the coverage model must say so honestly.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SCAN_GAME_PROFILES,
  type ScanGameProfile,
} from "../src/scanner/contracts.ts";
import {
  GAME_RULE_SET_VERSION,
  applicableRuleIds,
  gameProfileDefinition,
  listGameProfiles,
  unavailableGameCapabilities,
} from "../src/scanner/game-profiles.ts";
import { gameCoverage, selectRuleSet } from "../src/scanner/analysis/game-rule-registry.ts";
import { createDefaultFindingRules } from "../src/scanner/analysis/rules.ts";
import { createTestApp, waitForTerminalScan } from "./helpers.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";

const ALL_PROFILES = [...SCAN_GAME_PROFILES];

test("3B: every supported profile has a complete, versioned definition", () => {
  const profiles = listGameProfiles();
  assert.equal(profiles.length, ALL_PROFILES.length);
  for (const profile of profiles) {
    assert.ok(profile.id.length > 0);
    assert.ok(profile.displayName.length > 0);
    assert.ok(["android-emulator", "desktop"].includes(profile.category));
    assert.ok(profile.requiredEvidenceSources.length > 0);
    assert.ok(profile.applicableRuleIds.length > 0);
    assert.ok(profile.capabilities.length > 0);
    assert.equal(profile.ruleSetVersion, GAME_RULE_SET_VERSION);
    // Every declared rule id must exist in the shared rule set.
    const known = new Set(createDefaultFindingRules().map((rule) => rule.id));
    for (const ruleId of profile.applicableRuleIds) {
      assert.equal(known.has(ruleId), true, `${ruleId} is a real rule`);
    }
  }
});

test("3B: the shared rules apply to every profile", () => {
  const rules = createDefaultFindingRules();
  for (const profile of ALL_PROFILES) {
    const selected = selectRuleSet(rules, profile, new Set(["processes"]));
    assert.equal(selected.rules.length, rules.length, `${profile} runs the shared rules`);
    assert.equal(selected.skippedForMissingEvidence.length, 0);
    assert.equal(selected.profile, profile);
    assert.equal(selected.ruleSetVersion, GAME_RULE_SET_VERSION);
  }
});

test("3B: a rule whose required evidence is missing is not evaluated", () => {
  const rules = createDefaultFindingRules().map((rule) => ({
    ...rule,
    requiredEvidenceCategories: ["emulator-files"],
  }));
  const selected = selectRuleSet(rules, "free_fire", new Set(["processes"]));
  assert.equal(selected.rules.length, 0, "no rule runs without its evidence");
  assert.equal(selected.skippedForMissingEvidence.length, rules.length);
  assert.equal(selected.skippedForMissingEvidence[0]?.requiredEvidenceCategories[0], "emulator-files");
});

test("3B: a profile-scoped rule never runs for another profile", () => {
  const scoped = {
    id: "scoped-rule",
    category: "process_metadata" as const,
    ruleSetVersion: GAME_RULE_SET_VERSION,
    applicableGameProfiles: ["minecraft_java"] as ScanGameProfile[],
    requiredEvidenceCategories: ["processes"],
    evaluate: () => [],
  };
  const selected = selectRuleSet([scoped], "free_fire", new Set(["processes"]));
  assert.equal(selected.rules.length, 0, "the rule does not apply to free_fire");
  const minecraft = selectRuleSet([scoped], "minecraft_java", new Set(["processes"]));
  assert.equal(minecraft.rules.length, 1);
  const noProfile = selectRuleSet([scoped], null, new Set(["processes"]));
  assert.equal(noProfile.rules.length, 0, "a scoped rule never runs without a profile");
});

test("3B: the shared Windows collectors are reused, never duplicated per game", () => {
  const shared = ["process-inventory", "emulator-discovery", "trusted-baseline", "defender-posture", "startup-inventory"];
  for (const profile of ALL_PROFILES) {
    const ids = gameProfileDefinition(profile).capabilities.map((capability) => capability.id);
    for (const sharedId of shared) {
      assert.equal(ids.includes(sharedId), true, `${profile} reuses ${sharedId}`);
    }
  }
});

test("3B: an unsupported game identifier never reaches the rule engine", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: createMockProcessCollector([mockProcessRecord()]),
      executableCollector: null,
    },
  });
  try {
    const response = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "fortnite" },
    });
    assert.equal(response.statusCode, 400);
  } finally {
    await context.cleanup();
  }
});

test("3B: a missing required evidence category is reported, not silently ignored", () => {
  const selected = selectRuleSet(createDefaultFindingRules(), "free_fire", new Set());
  assert.equal(selected.rules.length, 0);
  assert.equal(selected.skippedForMissingEvidence.length, 3);
});

test("3B: an inaccessible or unsupported capability is reported honestly", () => {
  for (const profile of ALL_PROFILES) {
    const unavailable = unavailableGameCapabilities(profile);
    assert.ok(unavailable.length > 0, `${profile} states what is not implemented`);
    for (const capability of unavailable) {
      assert.notEqual(capability.status, "IMPLEMENTED");
      assert.ok(capability.reason !== null, "an unavailable capability explains itself");
    }
  }
});

test("3B: the mobile profiles never claim memory inspection or game-file rules", () => {
  for (const profile of ["free_fire", "bgmi", "call_of_duty_mobile"] as ScanGameProfile[]) {
    const definition = gameProfileDefinition(profile);
    const ids = definition.capabilities.map((capability) => capability.id);
    assert.equal(ids.includes("emulator-memory-inspection"), true);
    const memory = definition.capabilities.find((c) => c.id === "emulator-memory-inspection");
    assert.equal(memory?.status, "NOT_IMPLEMENTED");
    assert.equal(definition.notImplementedRuleIds.includes("game-process-integrity"), true);
    // The emulator itself is never a finding category.
    assert.equal(
      definition.knownFalsePositiveRisks.some((risk) => risk.includes("never a finding")),
      true,
    );
  }
});

test("3B: the desktop profiles never claim anti-cheat internals", () => {
  const valorant = gameProfileDefinition("valorant");
  const antiCheat = valorant.capabilities.find(
    (capability) => capability.id === "valorant-anticheat-tampering",
  );
  assert.equal(antiCheat?.status, "UNSUPPORTED");
  assert.ok((antiCheat?.reason ?? "").length > 0);
  const minecraft = gameProfileDefinition("minecraft_java");
  const modLoader = minecraft.capabilities.find(
    (capability) => capability.id === "minecraft-mod-loader-inspection",
  );
  assert.equal(modLoader?.status, "NOT_IMPLEMENTED");
  assert.ok(
    minecraft.knownFalsePositiveRisks.some((risk) => risk.includes("must never be a finding")),
  );
});

test("3B: the coverage of an unknown profile is stated, not guessed", () => {
  const coverage = gameCoverage(null);
  assert.equal(coverage.profile, null);
  assert.equal(coverage.capabilities.length, 0);
  assert.ok(coverage.environment.includes("unknown"));
});

test("3B: cross-game isolation — the same evidence yields the same shared-rule result", () => {
  const rules = createDefaultFindingRules();
  const processes = [
    {
      evidenceId: "scan-1:process:1",
      scanId: "scan-1",
      processId: 1,
      parentProcessId: { value: null, status: "UNKNOWN" as const },
      processName: { value: "svchost.exe", status: "OBSERVED" as const },
      executablePath: { value: "C:\\Users\\Public\\svchost.exe", status: "OBSERVED" as const },
      processStartTime: { value: null, status: "UNKNOWN" as const },
      collectionTimestamp: "2026-10-20T12:00:00.000Z",
      executable: {
        evidenceId: "scan-1:exec:1",
        path: "C:\\Users\\Public\\svchost.exe",
        fileSizeBytes: { value: 10, status: "OBSERVED" as const },
        createdAt: { value: null, status: "UNKNOWN" as const },
        modifiedAt: { value: null, status: "UNKNOWN" as const },
        sha256: { value: "a".repeat(64), status: "VERIFIED" as const },
        signature: {
          status: "UNSIGNED" as const,
          method: "windows-authenticode" as const,
          signerName: null,
        },
        limitations: [],
      },
      source: "mocked" as const,
      limitations: [],
    },
  ];

  const results = ALL_PROFILES.map((profile) => {
    const selected = selectRuleSet(rules, profile, new Set(["processes"]));
    return selected.rules.flatMap((rule) => rule.evaluate({ scanId: "scan-1", processes }));
  });
  const first = results[0];
  for (const result of results.slice(1)) {
    assert.equal(result.length, first?.length, "the shared rules are profile independent");
    assert.deepEqual(
      result.map((finding) => finding.title),
      first?.map((finding) => finding.title),
    );
  }
});

test("3B: findings carry the profile and the rule-set version of their scan", async () => {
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
    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    const body = findings.json() as {
      findings: { gameProfile: string | null; ruleSetVersion: string | null }[];
    };
    for (const finding of body.findings) {
      assert.equal(finding.gameProfile, "bgmi");
      assert.equal(finding.ruleSetVersion, GAME_RULE_SET_VERSION);
    }
  } finally {
    await context.cleanup();
  }
});

test("3B: the investigation report states the game coverage of the scan", async () => {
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
      payload: { gameProfile: "valorant" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    await waitForTerminalScan(context.scanner.persistence, scanId);
    const report = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/investigation?format=json`,
    });
    const body = report.json() as {
      report: {
        gameProfile: string;
        gameCoverage: {
          displayName: string;
          capabilities: { id: string; status: string }[];
          notImplementedRuleIds: string[];
        };
      };
    };
    assert.equal(body.report.gameProfile, "valorant");
    assert.equal(body.report.gameCoverage.displayName, "Valorant");
    assert.ok(body.report.gameCoverage.capabilities.length > 0);
    assert.ok(body.report.gameCoverage.notImplementedRuleIds.length > 0);
  } finally {
    await context.cleanup();
  }
});

test("3B: the applicable rule ids of a profile are the shared rule set", () => {
  for (const profile of ALL_PROFILES) {
    const ids = applicableRuleIds(profile);
    assert.equal(ids.length, 3);
    for (const id of ids) {
      assert.ok(id.length > 0);
    }
  }
});
