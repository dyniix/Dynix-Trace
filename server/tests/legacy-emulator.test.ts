import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  parseEmulatorInstallationContract,
  scanJobSchema,
  type EmulatorInstallationEvidence,
} from "../src/scanner/contracts.ts";
import {
  CURRENT_EMULATOR_ENVIRONMENT,
  normalizeStoredBaselineComparison,
  normalizeStoredBaselineEntry,
  normalizeStoredCoverageRecord,
  normalizeStoredEmulatorDiscovery,
  normalizeStoredEmulatorInstallation,
  normalizeStoredHistoryChange,
  normalizeStoredInvestigationReport,
} from "../src/scanner/legacy-emulator.ts";
import { createScannerPersistence, ensureScannerSchema } from "../src/scanner/persistence.ts";

const ISO = "2026-10-19T10:00:00.000Z";
const PRODUCT_LIMITATION =
  "MSI App Player is identified at product level; no BlueStacks major-version target is assumed, and the installed version is reported as observed.";
const SCAN_ID = "scan-legacy-1";
const MSI_EVIDENCE_ID = `${SCAN_ID}:emulator:msi-app-player:0`;

function asRecord(value: unknown): Record<string, unknown> {
  assert.ok(typeof value === "object" && value !== null);
  return value as Record<string, unknown>;
}

function legacyMsiInstallation(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    evidenceId: MSI_EVIDENCE_ID,
    scanId: SCAN_ID,
    family: "msi-app-player",
    productName: "MSI App Player",
    observedVersion: "5.4.100.1054",
    normalizedVersion: { major: 5, minor: 4, build: 100, revision: 1054 },
    versionMatch: "MATCH",
    targetVersion: "any",
    installPath: "C:\\Program Files\\BlueStacks_msi5",
    category: "CONFIRMED",
    confidence: "OBSERVED",
    observations: [
      {
        source: "registry-hklm-64",
        displayName: "MSI App Player",
        observedVersion: "5.4.100.1054",
        installPath: "C:\\Program Files\\BlueStacks_msi5",
        registryKey: "BlueStacks_msi5",
        observedAt: ISO,
      },
    ],
    conflicts: [],
    registryKey: "BlueStacks_msi5",
    discoveredAt: ISO,
    source: "windows-native",
    limitations: [PRODUCT_LIMITATION],
    ...overrides,
  };
}

function legacyBluestacksInstallation(): Record<string, unknown> {
  return {
    evidenceId: `${SCAN_ID}:emulator:bluestacks-5:0`,
    scanId: SCAN_ID,
    family: "bluestacks-5",
    productName: "BlueStacks 5",
    observedVersion: "5.22.0.1102",
    normalizedVersion: { major: 5, minor: 22, build: 0, revision: 1102 },
    versionMatch: "MISMATCH",
    targetVersion: "5.4",
    installPath: null,
    category: "VERSION_MISMATCH",
    confidence: "OBSERVED",
    observations: [
      {
        source: "registry-hklm-64",
        displayName: "BlueStacks",
        observedVersion: "5.22.0.1102",
        installPath: null,
        registryKey: "BlueStacks_nxt",
        observedAt: ISO,
      },
    ],
    conflicts: [],
    registryKey: "BlueStacks_nxt",
    discoveredAt: ISO,
    source: "windows-native",
    limitations: ["The installation has no confirmed install path."],
  };
}

function normalizedMsiInstallation(): EmulatorInstallationEvidence {
  return parseEmulatorInstallationContract(
    normalizeStoredEmulatorInstallation(legacyMsiInstallation()) as never,
  );
}

test("legacy MSI product-level rows resolve to their major family", () => {
  const msi5 = asRecord(normalizeStoredEmulatorInstallation(legacyMsiInstallation()));
  assert.equal(msi5.family, "msi-5");
  assert.equal(msi5.productName, "MSI App Player 5");
  assert.equal(msi5.targetVersion, "5");
  assert.equal(msi5.versionMatch, "MATCH");
  assert.equal(msi5.category, "CONFIRMED");
  assert.deepEqual(msi5.limitations, []);

  const msi4 = asRecord(
    normalizeStoredEmulatorInstallation(
      legacyMsiInstallation({
        evidenceId: `${SCAN_ID}:emulator:msi-app-player:1`,
        observedVersion: "4.280.0.1022",
        normalizedVersion: { major: 4, minor: 280, build: 0, revision: 1022 },
        targetVersion: "5.4",
        registryKey: "BlueStacks_msi4",
        observations: [],
        installPath: "C:\\Program Files\\BlueStacks_msi4",
      }),
    ),
  );
  assert.equal(msi4.family, "msi-4");
  assert.equal(msi4.productName, "MSI App Player 4");
  assert.equal(msi4.targetVersion, "4");
  assert.equal(msi4.versionMatch, "MATCH");
  assert.equal(msi4.category, "CONFIRMED");
});

test("legacy MSI resolution keeps explicit key evidence over a decoy version", () => {
  const decoy = asRecord(
    normalizeStoredEmulatorInstallation(
      legacyMsiInstallation({
        observedVersion: "6.99.99.999",
        normalizedVersion: { major: 6, minor: 99, build: 99, revision: 999 },
        versionMatch: "MISMATCH",
        category: "VERSION_MISMATCH",
        displayName: "ΞVΞ Stacks",
        observations: [
          {
            source: "registry-hkcu",
            displayName: "ΞVΞ Stacks",
            observedVersion: "6.99.99.999",
            installPath: null,
            registryKey: "BlueStacks_msi5",
            observedAt: ISO,
          },
        ],
      }),
    ),
  );
  assert.equal(decoy.family, "msi-5");
  assert.equal(decoy.productName, "MSI App Player 5");
  assert.equal(decoy.targetVersion, "5");
  assert.equal(decoy.versionMatch, "MISMATCH");
  assert.equal(decoy.category, "VERSION_MISMATCH");

  const genericVersionKey = asRecord(
    normalizeStoredEmulatorInstallation(
      legacyMsiInstallation({
        observedVersion: "4.280.0.1022",
        normalizedVersion: { major: 4, minor: 280, build: 0, revision: 1022 },
        registryKey: "msi_app_player",
        targetVersion: "any",
        observations: [
          {
            source: "registry-hklm-64",
            displayName: "MSI App Player",
            observedVersion: "4.280.0.1022",
            installPath: "C:\\Program Files\\BlueStacks_msi4",
            registryKey: "msi_app_player",
            observedAt: ISO,
          },
        ],
      }),
    ),
  );
  assert.equal(genericVersionKey.family, "msi-4");
  assert.equal(genericVersionKey.productName, "MSI App Player 4");
  assert.equal(genericVersionKey.targetVersion, "4");
  assert.equal(genericVersionKey.category, "CONFIRMED");
});

test("legacy BlueStacks targets collapse from 5.4 to the 5 major target", () => {
  const bs = asRecord(
    normalizeStoredEmulatorInstallation(legacyBluestacksInstallation()),
  );
  assert.equal(bs.family, "bluestacks-5");
  assert.equal(bs.productName, "BlueStacks 5");
  assert.equal(bs.targetVersion, "5");
  assert.equal(bs.versionMatch, "MATCH");
  assert.equal(bs.category, "CONFIRMED");
});

test("legacy discovery outcomes are recomputed from normalized installations", () => {
  const bsInstallation = parseEmulatorInstallationContract(
    normalizeStoredEmulatorInstallation(legacyBluestacksInstallation()) as never,
  );
  const msiInstallation = normalizedMsiInstallation();
  const discovery = asRecord(
    normalizeStoredEmulatorDiscovery(
      {
        discoveryId: `${SCAN_ID}:emulator-discovery`,
        scanId: SCAN_ID,
        status: "COMPLETED",
        targets: [
          {
            family: "bluestacks-5",
            displayName: "BlueStacks 5",
            targetVersion: "5.4",
            outcome: "VERSION_MISMATCH",
            installationCount: 1,
          },
          {
            family: "msi-app-player",
            displayName: "MSI App Player",
            targetVersion: "any",
            outcome: "CONFIRMED",
            installationCount: 1,
          },
        ],
        installationsFound: 2,
        unresolvedVersionCount: 0,
        conflictingObservations: [],
        sourcesChecked: ["registry-hklm-64"],
        sourcesUnavailable: [],
        warnings: [],
        provenance: "mocked",
        startedAt: ISO,
        completedAt: ISO,
      },
      [bsInstallation, msiInstallation],
    ),
  );
  const targets = discovery.targets as Array<Record<string, unknown>>;
  assert.deepEqual(
    targets.map((target) => target.family),
    ["bluestacks-5", "msi-5"],
  );
  const bs = targets.find((target) => target.family === "bluestacks-5");
  const msi = targets.find((target) => target.family === "msi-5");
  assert.equal(bs?.targetVersion, "5");
  assert.equal(bs?.outcome, "CONFIRMED");
  assert.equal(msi?.displayName, "MSI App Player 5");
  assert.equal(msi?.targetVersion, "5");
  assert.equal(msi?.outcome, "CONFIRMED");

  const decoyDiscovery = asRecord(
    normalizeStoredEmulatorDiscovery(
      {
        discoveryId: `${SCAN_ID}:emulator-discovery`,
        scanId: SCAN_ID,
        status: "COMPLETED",
        targets: [
          {
            family: "msi-app-player",
            displayName: "MSI App Player",
            targetVersion: "any",
            outcome: "CONFIRMED",
            installationCount: 1,
          },
        ],
        installationsFound: 1,
        unresolvedVersionCount: 0,
        conflictingObservations: [],
        sourcesChecked: ["registry-hkcu"],
        sourcesUnavailable: [],
        warnings: [],
        provenance: "mocked",
        startedAt: ISO,
        completedAt: ISO,
      },
      [
        parseEmulatorInstallationContract(
          normalizeStoredEmulatorInstallation(
            legacyMsiInstallation({
              observedVersion: "6.99.99.999",
              normalizedVersion: { major: 6, minor: 99, build: 99, revision: 999 },
              versionMatch: "MISMATCH",
              category: "VERSION_MISMATCH",
            }),
          ) as never,
        ),
      ],
    ),
  );
  const decoyTarget = (decoyDiscovery.targets as Array<Record<string, unknown>>)[0];
  assert.equal(decoyTarget.family, "msi-5");
  assert.equal(decoyTarget.outcome, "VERSION_MISMATCH");
});

test("legacy coverage records map onto the four-family major targets", () => {
  const msi5 = normalizeStoredCoverageRecord({
    scanId: SCAN_ID,
    sourceId: "emulator-installation:msi-app-player",
    label: "Emulator MSI App Player",
    status: "COMPLETE",
    required: true,
    evidenceCount: 1,
    failureReason: null,
    limitations: [],
    details: {
      product: "MSI App Player",
      family: "msi-app-player",
      observedVersion: "5.4.100.1054",
      targetVersion: "any",
      installPath: "C:\\Program Files\\BlueStacks_msi5",
      registryKey: "BlueStacks_msi5",
      detectionMethod: "registry-hklm-64",
      installationCategory: "CONFIRMED",
      compatibilityStatus: "SUPPORTED_TARGET",
    },
  });
  assert.equal(msi5.sourceId, "emulator-installation:msi-5");
  assert.equal(msi5.label, "Emulator MSI App Player 5");
  assert.equal(msi5.status, "COMPLETE");
  const msi5Details = asRecord(msi5.details);
  assert.equal(msi5Details.family, "msi-5");
  assert.equal(msi5Details.product, "MSI App Player 5");
  assert.equal(msi5Details.targetVersion, "5");
  assert.equal(msi5Details.compatibilityStatus, "SUPPORTED_TARGET");
  assert.equal(msi5Details.installationCategory, "CONFIRMED");

  const msi4 = normalizeStoredCoverageRecord({
    scanId: SCAN_ID,
    sourceId: "emulator-installation:msi-app-player",
    label: "Emulator MSI App Player",
    status: "COMPLETE",
    required: true,
    evidenceCount: 1,
    failureReason: null,
    limitations: [],
    details: {
      product: "MSI App Player",
      family: "msi-app-player",
      observedVersion: "4.280.0.1022",
      targetVersion: "5.4",
      installPath: "C:\\Program Files\\BlueStacks_msi4",
      registryKey: "BlueStacks_msi4",
      detectionMethod: "registry-hklm-64",
      installationCategory: "CONFIRMED",
      compatibilityStatus: "SUPPORTED_TARGET",
    },
  });
  assert.equal(msi4.sourceId, "emulator-installation:msi-4");
  assert.equal(msi4.label, "Emulator MSI App Player 4");
  const msi4Details = asRecord(msi4.details);
  assert.equal(msi4Details.family, "msi-4");
  assert.equal(msi4Details.targetVersion, "4");
  assert.equal(msi4Details.compatibilityStatus, "SUPPORTED_TARGET");

  const decoy = normalizeStoredCoverageRecord({
    scanId: SCAN_ID,
    sourceId: "emulator-installation:msi-app-player",
    label: "Emulator MSI App Player",
    status: "COMPLETE",
    required: true,
    evidenceCount: 1,
    failureReason: null,
    limitations: [],
    details: {
      product: "ΞVΞ Stacks",
      family: "msi-app-player",
      observedVersion: "6.99.99.999",
      targetVersion: "any",
      installPath: null,
      registryKey: "BlueStacks_msi5",
      detectionMethod: "registry-hkcu",
      installationCategory: "CONFIRMED",
      compatibilityStatus: "SUPPORTED_TARGET",
    },
  });
  assert.equal(decoy.sourceId, "emulator-installation:msi-5");
  assert.equal(decoy.status, "PARTIAL");
  const decoyDetails = asRecord(decoy.details);
  assert.equal(decoyDetails.compatibilityStatus, "VERSION_MISMATCH");
  assert.equal(decoyDetails.installationCategory, "VERSION_MISMATCH");
  assert.equal(decoyDetails.targetVersion, "5");
});

test("legacy baseline entries normalize key and labels while keeping the evidence id", () => {
  const installation = normalizedMsiInstallation();
  const entry = asRecord(
    normalizeStoredBaselineEntry(
      {
        key: `emulator:msi-app-player:${installation.evidenceId}`,
        kind: "emulator-installation",
        label: "ΞVΞ Stacks",
        canonicalPath: null,
        sizeBytes: null,
        modifiedAt: null,
        sha256: null,
        signatureStatus: null,
        productName: "ΞVΞ Stacks",
        version: "6.99.99.999",
        attributes: { family: "msi-app-player", category: "VERSION_MISMATCH" },
      },
      [installation],
    ),
  );
  assert.equal(
    entry.key,
    `emulator:msi-5:${MSI_EVIDENCE_ID}`,
    "the historical evidence id stays intact inside the key",
  );
  assert.equal(entry.label, "MSI App Player 5");
  assert.equal(entry.productName, "MSI App Player 5");
  assert.equal(entry.version, "5.4.100.1054");
  const attributes = asRecord(entry.attributes);
  assert.equal(attributes.family, "msi-5");
  assert.equal(attributes.category, "CONFIRMED");
});

test("legacy baseline comparisons normalize keys and labels but keep changeId", () => {
  const changeId = `${SCAN_ID}:baseline-change:emulator:msi-app-player:${MSI_EVIDENCE_ID}`;
  const comparison = asRecord(
    normalizeStoredBaselineComparison(
      {
        comparisonId: `comparison:baseline:${SCAN_ID}:${SCAN_ID}`,
        baselineId: `baseline:${SCAN_ID}`,
        baselineScanId: SCAN_ID,
        scanId: SCAN_ID,
        gameProfile: "free_fire",
        compatible: true,
        compatibilityReason: "The baseline and the scan use the same game profile.",
        createdAt: ISO,
        changes: [
          {
            changeId,
            key: `emulator:msi-app-player:${MSI_EVIDENCE_ID}`,
            kind: "UNCHANGED",
            label: "MSI App Player",
            baselineValue: "MSI App Player",
            currentValue: "MSI App Player",
            explanation: "The recorded attributes are identical to the accepted baseline.",
            alternativeExplanations: [],
            limitations: ["emulator-installation:msi-app-player"],
          },
        ],
        limitations: ["emulator-installation:msi-app-player"],
      },
      "msi-5",
    ),
  );
  assert.equal(comparison.limitations instanceof Array, true);
  assert.deepEqual(comparison.limitations, ["emulator-installation:msi-5"]);
  const change = (comparison.changes as Array<Record<string, unknown>>)[0];
  assert.equal(change.changeId, changeId);
  assert.equal(change.key, `emulator:msi-5:${MSI_EVIDENCE_ID}`);
  assert.equal(change.label, "MSI App Player 5");
  assert.equal(change.baselineValue, "MSI App Player 5");
  assert.equal(change.currentValue, "MSI App Player 5");
});

test("legacy history changes normalize source, key and label without touching paths", () => {
  const installation = normalizedMsiInstallation();
  const pathChange = asRecord(
    normalizeStoredHistoryChange(
      {
        changeId: `${SCAN_ID}:history:1`,
        scanId: SCAN_ID,
        previousScanId: null,
        category: "INSTALLATION_APPEARED",
        domain: "emulator-installations",
        evidenceKind: "emulator-installation",
        matchStatus: "NEW",
        itemKey: "path:msi-app-player:c:\\program files\\msi-app-player",
        itemLabel: "MSI App Player (msi-app-player)",
        source: "emulator-discovery/msi-app-player",
        previousEvidenceId: null,
        currentEvidenceId: installation.evidenceId,
        previousValue: null,
        currentValue: "5.4.100.1054",
        explanation: "The installation is present in the current scan.",
        alternativeExplanations: [],
        limitations: [],
      },
      [installation],
    ),
  );
  assert.equal(pathChange.itemKey, "path:msi-5:c:\\program files\\msi-app-player");
  assert.equal(pathChange.itemLabel, "MSI App Player 5 (msi-5)");
  assert.equal(pathChange.source, "emulator-discovery/msi-5");
  assert.equal(pathChange.currentEvidenceId, MSI_EVIDENCE_ID);

  const registryChange = asRecord(
    normalizeStoredHistoryChange(
      {
        changeId: `${SCAN_ID}:history:2`,
        scanId: SCAN_ID,
        previousScanId: null,
        category: "INSTALLATION_REMOVED",
        domain: "emulator-installations",
        evidenceKind: "emulator-installation",
        matchStatus: "NEW",
        itemKey: "registry:msi-app-player:blueStacks_msi5",
        itemLabel: "MSI App Player (msi-app-player)",
        source: "emulator-discovery/msi-app-player",
        previousEvidenceId: installation.evidenceId,
        currentEvidenceId: null,
        previousValue: "5.4.100.1054",
        currentValue: null,
        explanation: "The installation was observed in the previous completed scan.",
        alternativeExplanations: [],
        limitations: [],
      },
      [installation],
    ),
  );
  assert.equal(registryChange.itemKey, "registry:msi-5:blueStacks_msi5");
});

test("legacy investigation reports normalize environment, coverage and history labels", () => {
  const installation = normalizedMsiInstallation();
  const previousInstallation: EmulatorInstallationEvidence = {
    ...installation,
    evidenceId: "scan-prev:emulator:msi-app-player:0",
    scanId: "scan-prev",
    family: "msi-4",
    productName: "MSI App Player 4",
    targetVersion: "4",
    observedVersion: "4.280.0.1022",
  };
  const withEnvironment = (environment: string) =>
    asRecord(
      normalizeStoredInvestigationReport(
        {
          reportId: `${SCAN_ID}:report:1`,
          scanId: SCAN_ID,
          reportSchemaVersion: 1,
          status: "PARTIAL",
          gameCoverage: {
            environment,
          },
          coverage: [
            {
              scanId: SCAN_ID,
              sourceId: "emulator-installation",
              label: "Emulator installation discovery",
              status: "COMPLETE",
              required: true,
              evidenceCount: 2,
              failureReason: null,
              limitations: [],
              details: { discoveredProducts: "BlueStacks, MSI App Player" },
            },
          ],
          historicalChanges: {
            previousScanId: "scan-prev",
            changes: [
              {
                itemLabel: "MSI App Player (msi-app-player)",
                previousEvidenceId: null,
                currentEvidenceId: MSI_EVIDENCE_ID,
                explanation: "The installation changed.",
              },
            ],
          },
        },
        [previousInstallation, installation],
        [installation],
      ),
    );

  const fiveFour = withEnvironment(
    "Android emulator game. MSI App Player 5.4 and BlueStacks 5.4 are the supported emulator targets; the actual installed version is discovered at runtime and matched to a configured target.",
  );
  assert.equal(asRecord(fiveFour.gameCoverage).environment, CURRENT_EMULATOR_ENVIRONMENT);
  const threeTarget = withEnvironment(
    "Android emulator game. BlueStacks 5, BlueStacks 4 and MSI App Player are the supported emulator targets; the actual installed version is discovered at runtime and matched to a configured target.",
  );
  assert.equal(asRecord(threeTarget.gameCoverage).environment, CURRENT_EMULATOR_ENVIRONMENT);

  const coverageRecord = (fiveFour.coverage as Array<Record<string, unknown>>)[0];
  assert.equal(asRecord(coverageRecord.details).discoveredProducts, "MSI App Player 5");
  const historyChange = (
    asRecord(fiveFour.historicalChanges).changes as Array<Record<string, unknown>>
  )[0];
  assert.equal(historyChange.itemLabel, "MSI App Player 5 (msi-5)");
  assert.equal(historyChange.currentEvidenceId, MSI_EVIDENCE_ID);
  assert.equal(historyChange.previousEvidenceId, null);
});

test("persistence reads legacy emulator rows with normalization and leaves them stored as-is", async () => {
  const db = new DatabaseSync(":memory:");
  ensureScannerSchema(db);
  const persistence = createScannerPersistence(db);
  await persistence.createJob(
    scanJobSchema.parse({
      scanId: SCAN_ID,
      status: "COMPLETED",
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
      createdAt: ISO,
      startedAt: ISO,
      completedAt: ISO,
    }),
  );

  const insertEvidence = db.prepare(
    `INSERT INTO scan_emulator_evidence (evidence_id, scan_id, family, payload_json, source)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const bluestacks = legacyBluestacksInstallation();
  const msi = legacyMsiInstallation();
  insertEvidence.run(
    bluestacks.evidenceId as string,
    SCAN_ID,
    bluestacks.family as string,
    JSON.stringify(bluestacks),
    "windows-native",
  );
  insertEvidence.run(
    msi.evidenceId as string,
    SCAN_ID,
    msi.family as string,
    JSON.stringify(msi),
    "windows-native",
  );

  const rawDiscovery = {
    discoveryId: `${SCAN_ID}:emulator-discovery`,
    scanId: SCAN_ID,
    status: "COMPLETED",
    targets: [
      {
        family: "bluestacks-5",
        displayName: "BlueStacks 5",
        targetVersion: "5.4",
        outcome: "VERSION_MISMATCH",
        installationCount: 1,
      },
      {
        family: "msi-app-player",
        displayName: "MSI App Player",
        targetVersion: "any",
        outcome: "CONFIRMED",
        installationCount: 1,
      },
    ],
    installationsFound: 2,
    unresolvedVersionCount: 0,
    conflictingObservations: [],
    sourcesChecked: ["registry-hklm-64"],
    sourcesUnavailable: [],
    warnings: [],
    provenance: "mocked",
    startedAt: ISO,
    completedAt: ISO,
  };
  db.prepare(
    `INSERT INTO scanner_emulator_discovery (scan_id, status, payload_json, discovered_at)
     VALUES (?, ?, ?, ?)`,
  ).run(SCAN_ID, "COMPLETED", JSON.stringify(rawDiscovery), ISO);

  const insertCoverage = db.prepare(
    `INSERT INTO scan_evidence_coverage (
       scan_id, source_id, label, status, required, evidence_count,
       failure_reason, limitations_json, details_json
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insertCoverage.run(
    SCAN_ID,
    "emulator-installation",
    "Emulator installation discovery",
    "COMPLETE",
    1,
    2,
    null,
    "[]",
    JSON.stringify({ discoveredProducts: "BlueStacks, MSI App Player" }),
  );
  insertCoverage.run(
    SCAN_ID,
    "emulator-installation:msi-app-player",
    "Emulator MSI App Player",
    "COMPLETE",
    1,
    1,
    null,
    "[]",
    JSON.stringify({
      product: "MSI App Player",
      family: "msi-app-player",
      observedVersion: "5.4.100.1054",
      targetVersion: "any",
      installPath: "C:\\Program Files\\BlueStacks_msi5",
      registryKey: "BlueStacks_msi5",
      detectionMethod: "registry-hklm-64",
      installationCategory: "CONFIRMED",
      compatibilityStatus: "SUPPORTED_TARGET",
    }),
  );

  const evidence = await persistence.listEmulatorEvidence(SCAN_ID);
  const bsEvidence = evidence.find((item) => item.family === "bluestacks-5");
  const msiEvidence = evidence.find((item) => item.family === "msi-5");
  assert.ok(bsEvidence);
  assert.ok(msiEvidence);
  assert.equal(bsEvidence.targetVersion, "5");
  assert.equal(bsEvidence.category, "CONFIRMED");
  assert.equal(msiEvidence.productName, "MSI App Player 5");
  assert.equal(msiEvidence.targetVersion, "5");
  assert.equal(msiEvidence.category, "CONFIRMED");
  assert.equal(msiEvidence.evidenceId, MSI_EVIDENCE_ID);
  assert.equal(evidence.some((item) => item.family === "msi-4"), false);

  const discovery = await persistence.getEmulatorDiscovery(SCAN_ID);
  assert.ok(discovery);
  assert.deepEqual(
    discovery.targets.map((target) => [target.family, target.targetVersion, target.outcome]),
    [
      ["bluestacks-5", "5", "CONFIRMED"],
      ["msi-5", "5", "CONFIRMED"],
    ],
  );

  const coverage = await persistence.listEvidenceCoverage(SCAN_ID);
  const topCoverage = coverage.find((record) => record.sourceId === "emulator-installation");
  assert.equal(asRecord(topCoverage?.details).discoveredProducts, "BlueStacks 5, MSI App Player 5");
  const msiCoverage = coverage.find((record) => record.sourceId === "emulator-installation:msi-5");
  assert.ok(msiCoverage);
  assert.equal(msiCoverage.label, "Emulator MSI App Player 5");
  assert.equal(asRecord(msiCoverage.details).compatibilityStatus, "SUPPORTED_TARGET");

  const storedEvidence = db
    .prepare("SELECT payload_json FROM scan_emulator_evidence WHERE evidence_id = ?")
    .get(MSI_EVIDENCE_ID) as { payload_json: string };
  assert.ok(storedEvidence.payload_json.includes('"family":"msi-app-player"'));
  assert.ok(storedEvidence.payload_json.includes('"targetVersion":"any"'));
  const storedDiscovery = db
    .prepare("SELECT payload_json FROM scanner_emulator_discovery WHERE scan_id = ?")
    .get(SCAN_ID) as { payload_json: string };
  assert.ok(storedDiscovery.payload_json.includes('"targetVersion":"5.4"'));
  const storedCoverage = db
    .prepare(
      "SELECT details_json FROM scan_evidence_coverage WHERE scan_id = ? AND source_id = ?",
    )
    .get(SCAN_ID, "emulator-installation:msi-app-player") as { details_json: string };
  assert.ok(storedCoverage.details_json.includes('"family":"msi-app-player"'));

  db.close();
});
