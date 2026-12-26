import type {
  BaselineState,
  EmulatorBaselineCatalog,
  EmulatorBaselineEntry,
  EmulatorFileEvidence,
  EmulatorInstallationEvidence,
} from "../../src/scanner/contracts.ts";
import { summarizeBaselineCatalog } from "../../src/scanner/baseline.ts";

export const SCAN_ID = "scan-baseline-test";
export const INSTALLATION_ID = `${SCAN_ID}:emulator:bluestacks-5:0`;
export const HASH_A = "a".repeat(64);
export const HASH_B = "b".repeat(64);

export function makeInstallation(
  overrides: Partial<EmulatorInstallationEvidence> = {},
): EmulatorInstallationEvidence {
  const base: EmulatorInstallationEvidence = {
    evidenceId: INSTALLATION_ID,
    scanId: SCAN_ID,
    family: "bluestacks-5",
    productName: "BlueStacks 5",
    observedVersion: "5.4.70.1001",
    normalizedVersion: { major: 5, minor: 4, build: 70, revision: 1001 },
    versionMatch: "MATCH",
    targetVersion: "5.4.70",
    installPath: "C:\\Program Files\\BlueStacks_nxt",
    category: "CONFIRMED",
    confidence: "OBSERVED",
    observations: [
      {
        source: "registry-hklm-64",
        displayName: "BlueStacks 5",
        observedVersion: "5.4.70.1001",
        installPath: "C:\\Program Files\\BlueStacks_nxt",
        registryKey: "BlueStacks_nxt",
        observedAt: "2026-10-01T00:00:00.000Z",
      },
    ],
    conflicts: [],
    registryKey: "BlueStacks_nxt",
    discoveredAt: "2026-10-01T00:00:00.000Z",
    source: "mocked",
    limitations: [],
  };
  return { ...base, ...overrides };
}

export function makeFileEvidence(
  overrides: Partial<EmulatorFileEvidence> = {},
): EmulatorFileEvidence {
  const base: EmulatorFileEvidence = {
    evidenceId: `${SCAN_ID}:file:0`,
    scanId: SCAN_ID,
    installationEvidenceId: INSTALLATION_ID,
    family: "bluestacks-5",
    relativePath: "HD-Player.exe",
    fileName: "HD-Player.exe",
    fileExtension: ".exe",
    path: "C:\\Program Files\\BlueStacks_nxt\\HD-Player.exe",
    pathValidation: "WITHIN_ROOT",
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
    collectionMethod: "mock",
    source: "mocked",
    limitations: [],
  };
  return { ...base, ...overrides };
}

export function makeBaselineEntry(
  overrides: Partial<EmulatorBaselineEntry> = {},
): EmulatorBaselineEntry {
  const base: EmulatorBaselineEntry = {
    schemaVersion: 1,
    baselineEntryId: "fixture-bluestacks-5.4-hd-player",
    family: "bluestacks-5",
    applicableVersion: { major: 5, minor: 4 },
    relativePath: "HD-Player.exe",
    expectedSha256: HASH_A,
    expectedPublisher: "BlueStack Systems, Inc.",
    expectedSignatureStatus: "VALID",
    fileVersionConstraint: { minimum: null, maximum: "5.4.70.1001" },
    referenceSource: "test fixture",
    referenceProvenance: "test-fixture",
    referenceCreatedAt: "2026-10-01T00:00:00.000Z",
    verifiedAt: "2026-10-01T00:00:00.000Z",
    verificationMethod: "test-fixture",
    trustState: "VERIFIED_REFERENCE",
    confidence: "HIGH",
    notes: null,
    limitations: [],
  };
  return { ...base, ...overrides };
}

export function makeCatalog(
  entries: EmulatorBaselineEntry[],
  overrides: Partial<EmulatorBaselineCatalog> = {},
): EmulatorBaselineCatalog {
  return {
    schemaVersion: 1,
    catalogId: "fixture-catalog",
    generatedAt: "2026-10-01T00:00:00.000Z",
    provenance: "builtin-empty",
    entries,
    limitations: [],
    ...overrides,
  };
}

export function makeBaselineState(
  catalog: EmulatorBaselineCatalog,
  overrides: Partial<BaselineState> = {},
): BaselineState {
  return { ...summarizeBaselineCatalog(catalog, "2026-10-20T00:00:00.000Z"), ...overrides };
}
