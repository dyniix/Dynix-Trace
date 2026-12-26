import assert from "node:assert/strict";
import { test } from "node:test";
import { createCapabilityProvider, detectScannerCapabilities } from "../src/scanner/capabilities.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";

test("without an engine the scanner reports itself honestly unavailable", async () => {
  const capabilities = await detectScannerCapabilities();
  assert.equal(capabilities.platform, process.platform);
  assert.equal(capabilities.osSupported, process.platform === "win32");
  assert.equal(capabilities.collectorProvenance, null);
  assert.equal(capabilities.features.processInventory.available, false);
  assert.match(
    capabilities.features.processInventory.reason ?? "",
    /not implemented yet/i,
  );
  assert.equal(capabilities.features.sha256Hashing.available, false);
  assert.equal(capabilities.features.signatureVerification.available, false);
  assert.equal(capabilities.features.emulatorDiscovery.available, false);
  assert.equal(
    capabilities.features.emulatorDiscovery.reason,
    "Emulator discovery is not available on this platform.",
  );
  assert.equal(capabilities.features.emulatorFileIntegrity.available, false);
  assert.equal(
    capabilities.features.emulatorFileIntegrity.reason,
    "Emulator file integrity collection is not available on this platform.",
  );
  assert.equal(capabilities.features.baselineComparison.available, false);
  assert.match(capabilities.features.baselineComparison.reason ?? "", /no baseline provider/i);
  assert.equal(capabilities.features.securityPosture.available, false);
  assert.match(
    capabilities.features.securityPosture.reason ?? "",
    /security posture inspection is not available/i,
  );
  assert.equal(capabilities.features.startupPersistence.available, false);
  assert.match(
    capabilities.features.startupPersistence.reason ?? "",
    /startup and persistence inspection is not available/i,
  );
  assert.equal(
    capabilities.limitations.some((item) => item.includes("not implemented yet")),
    true,
  );
});

test("a mocked collector is reported as mocked, never as real Windows collection", async () => {
  const collector = createMockProcessCollector([mockProcessRecord()]);
  const capabilities = await detectScannerCapabilities({ processCollector: collector });
  assert.equal(capabilities.features.processInventory.available, true);
  assert.equal(capabilities.collectorProvenance, "mocked");
  assert.equal(capabilities.scannerVersion, "mock-0.0.0");
  assert.notEqual(capabilities.collectorProvenance, "windows-native");
  assert.equal(
    capabilities.limitations.some((item) => item.includes("simulated test data")),
    true,
  );
});

test("unsupported platforms are reported without pretending to scan", async () => {
  const capabilities = await detectScannerCapabilities({ platform: "linux" });
  assert.equal(capabilities.osSupported, false);
  assert.equal(capabilities.features.processInventory.available, false);
  assert.equal(capabilities.features.emulatorDiscovery.available, false);
  assert.equal(capabilities.features.emulatorFileIntegrity.available, false);
  assert.equal(
    capabilities.limitations.some((item) => item.includes("linux")),
    true,
  );
});

test("a registered emulator collector is advertised with its provenance", async () => {
  const capabilities = await detectScannerCapabilities({
    platform: "win32",
    processCollector: createMockProcessCollector([mockProcessRecord()]),
    emulatorDiscoveryCollector: {
      provenance: "mocked",
      scannerVersion: "mock-0.0.0",
      discoverEmulators: async () => ({ observations: [], sourceStatuses: [], warnings: [] }),
    },
  });
  assert.equal(capabilities.features.emulatorDiscovery.available, true);
  assert.equal(capabilities.features.emulatorDiscovery.reason, null);
  assert.equal(
    capabilities.limitations.some((item) => item.includes("Mocked emulator collector")),
    true,
  );
});

test("a registered emulator file collector is advertised honestly", async () => {
  const capabilities = await detectScannerCapabilities({
    platform: "win32",
    processCollector: createMockProcessCollector([mockProcessRecord()]),
    emulatorFileCollector: {
      provenance: "mocked",
      scannerVersion: "mock-0.0.0",
      collectEmulatorFiles: async () => ({ records: [], warnings: [], limitations: [] }),
    },
  });
  assert.equal(capabilities.features.emulatorFileIntegrity.available, true);
  assert.equal(capabilities.features.emulatorFileIntegrity.reason, null);
  assert.equal(
    capabilities.limitations.some((item) => item.includes("Mocked emulator file collector")),
    true,
  );
});

test("baseline comparison is only advertised when a provider and file collector exist", async () => {
  const fileCollector = {
    provenance: "mocked" as const,
    scannerVersion: "mock-0.0.0",
    collectEmulatorFiles: async () => ({ records: [], warnings: [], limitations: [] }),
  };
  const baselineProvider = {
    loadBaselines: async () => ({
      catalog: {
        schemaVersion: 1 as const,
        catalogId: "empty",
        generatedAt: "2026-10-20T00:00:00.000Z",
        provenance: "builtin-empty" as const,
        entries: [],
        limitations: [],
      },
      state: {
        schemaVersion: 1 as const,
        catalogId: "empty",
        provenance: "builtin-empty" as const,
        status: "NO_VERIFIED_BASELINE_AVAILABLE" as const,
        totalEntries: 0,
        verifiedEntries: 0,
        unverifiedEntries: 0,
        invalidEntries: 0,
        referenceSources: [],
        limitations: [],
        loadedAt: "2026-10-20T00:00:00.000Z",
      },
      warnings: [],
    }),
  };
  const withoutFiles = await detectScannerCapabilities({
    platform: "win32",
    baselineProvider,
  });
  assert.equal(withoutFiles.features.baselineComparison.available, false);

  const capabilities = await detectScannerCapabilities({
    platform: "win32",
    processCollector: createMockProcessCollector([mockProcessRecord()]),
    emulatorFileCollector: fileCollector,
    baselineProvider,
  });
  assert.equal(capabilities.features.baselineComparison.available, true);
  assert.equal(capabilities.features.baselineComparison.reason, null);
  assert.equal(
    capabilities.limitations.some((item) => item.includes("No independently verified vendor baseline")),
    true,
  );
});

test("a registered security collector is advertised honestly", async () => {
  const capabilities = await detectScannerCapabilities({
    platform: "win32",
    processCollector: createMockProcessCollector([mockProcessRecord()]),
    securityCollector: {
      provenance: "mocked",
      scannerVersion: "mock-0.0.0",
      inspectSecurity: async () => ({
        observations: [],
        sourceStatuses: [],
        warnings: [],
        limitations: [],
      }),
    },
  });
  assert.equal(capabilities.features.securityPosture.available, true);
  assert.equal(capabilities.features.securityPosture.reason, null);
  assert.equal(
    capabilities.limitations.some((item) => item.includes("Mocked security posture collector")),
    true,
  );
});

test("a registered startup collector is advertised honestly", async () => {
  const capabilities = await detectScannerCapabilities({
    platform: "win32",
    processCollector: createMockProcessCollector([mockProcessRecord()]),
    startupCollector: {
      provenance: "mocked",
      scannerVersion: "mock-0.0.0",
      inspectStartup: async () => ({
        entries: [],
        sourceStatuses: [],
        warnings: [],
        limitations: [],
      }),
    },
  });
  assert.equal(capabilities.features.startupPersistence.available, true);
  assert.equal(capabilities.features.startupPersistence.reason, null);
  assert.equal(
    capabilities.limitations.some((item) => item.includes("Mocked startup collector")),
    true,
  );
});

test("the capability provider exposes the same honest detection through the port", async () => {
  const provider = createCapabilityProvider();
  const capabilities = await provider.detectCapabilities();
  assert.equal(typeof capabilities.platform, "string");
  assert.equal(capabilities.features.processInventory.available, false);
});
