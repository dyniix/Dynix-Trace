import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  EmulatorDiscoveryCollector,
  EmulatorFileCollector,
  RawEmulatorDiscovery,
} from "../src/scanner/ports.ts";
import type {
  EmulatorDiscoveryResult,
  EmulatorFileEvidence,
  EmulatorInstallationEvidence,
} from "../src/scanner/contracts.ts";
import { createMockProcessCollector, mockProcessRecord } from "./support/scanner-mocks.ts";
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
    {
      family: "msi-app-player",
      source: "registry-hkcu",
      displayName: "MSI App Player",
      observedVersion: "5.4.100.1054",
      installPath: "C:\\Program Files\\BlueStacks_msi5",
      registryKey: "BlueStacks_msi5",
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

function mockEmulatorCollector(discovery: RawEmulatorDiscovery): EmulatorDiscoveryCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-0.0.0",
    discoverEmulators: async () => discovery,
  };
}

function failingEmulatorCollector(message: string): EmulatorDiscoveryCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-0.0.0",
    discoverEmulators: async () => {
      throw new Error(message);
    },
  };
}

const MOCK_COLLECTOR = () =>
  createMockProcessCollector([mockProcessRecord({ processId: 100 })]);

function mockFileCollector(): EmulatorFileCollector {
  return {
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
            hash: { algorithm: "sha256", value: "a".repeat(64), state: "COMPUTED" },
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
}

function failingFileCollector(): EmulatorFileCollector {
  return {
    provenance: "mocked",
    scannerVersion: "mock-0.0.0",
    async collectEmulatorFiles() {
      throw new Error("file inspection exploded");
    },
  };
}

test("discovered emulators are stored separately and exposed by the emulator endpoint", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: mockEmulatorCollector(CONFIRMED_DISCOVERY),
      emulatorFileCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    assert.equal(started.statusCode, 202);
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;

    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED", "mocked emulator provenance is a limitation, not a warning");
    assert.equal(job.processCount, 1);
    assert.equal(
      job.limitations.some((line) => line.includes("simulated test data")),
      true,
    );

    const emulators = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulators`,
    });
    assert.equal(emulators.statusCode, 200);
    const body = emulators.json() as {
      discovery: EmulatorDiscoveryResult | null;
      installations: EmulatorInstallationEvidence[];
      count: number;
    };
    assert.equal(body.discovery?.status, "COMPLETED");
    assert.equal(body.discovery?.provenance, "mocked");
    assert.equal(body.count, 2);
    assert.deepEqual(
      body.installations.map((installation) => installation.family),
      ["bluestacks-5", "msi-app-player"],
    );
    for (const installation of body.installations) {
      assert.equal(installation.category, "CONFIRMED");
    }

    const evidence = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/evidence`,
    });
    assert.equal((evidence.json() as { count: number }).count, 1, "process evidence count is unchanged");

    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal(
      (findings.json() as { count: number }).count,
      0,
      "having an emulator installed is never a finding",
    );

    const events = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/events?limit=100`,
    });
    const texts = (events.json() as { events: { text: string }[] }).events.map((event) => event.text);
    assert.equal(
      texts.some((text) => text.includes("discover emulator installations")),
      true,
    );
    assert.equal(
      texts.some((text) => text.includes("emulator discovery COMPLETED")),
      true,
    );
  } finally {
    await context.cleanup();
  }
});

test("emulator discovery failure is contained and never breaks the process scan", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: failingEmulatorCollector("registry exploded"),
      emulatorFileCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;

    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.processCount, 1, "process evidence is still collected");
    assert.equal(
      job.warnings.some((warning) => warning.code === "EMULATOR_DISCOVERY_FAILED"),
      true,
    );
    assert.equal(
      job.error,
      null,
      "a contained emulator failure is not a scan failure",
    );

    const emulators = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulators`,
    });
    const body = emulators.json() as {
      discovery: EmulatorDiscoveryResult | null;
      installations: EmulatorInstallationEvidence[];
      count: number;
    };
    assert.equal(body.discovery?.status, "FAILED");
    assert.equal(body.count, 0);
    for (const target of body.discovery?.targets ?? []) {
      assert.equal(target.outcome, "UNKNOWN", "a failed discovery is never a negative result");
    }

    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal((findings.json() as { count: number }).count, 0);
  } finally {
    await context.cleanup();
  }
});

test("emulator file evidence is stored separately and exposed with installation filtering", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: mockEmulatorCollector(CONFIRMED_DISCOVERY),
      emulatorFileCollector: mockFileCollector(),
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");
    assert.equal(job.processCount, 1, "process evidence count is unchanged");
    assert.equal(
      job.limitations.some((line) => line.includes("file integrity results are simulated")),
      true,
    );

    const files = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulator-files`,
    });
    assert.equal(files.statusCode, 200);
    const body = files.json() as { files: EmulatorFileEvidence[]; count: number };
    assert.equal(body.count, 1);
    const file = body.files[0];
    assert.ok(file);
    assert.equal(file.family, "bluestacks-5");
    assert.equal(file.installationEvidenceId, `${scanId}:emulator:bluestacks-5:0`);
    assert.equal(file.hash.state, "COMPUTED");
    assert.equal(file.hash.value, "a".repeat(64));
    assert.equal(file.signature.status, "VALID");
    assert.equal(file.source, "mocked");

    const filtered = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulator-files?installationId=${encodeURIComponent(file.installationEvidenceId)}`,
    });
    assert.equal((filtered.json() as { count: number }).count, 1);

    const emptyFilter = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulator-files?installationId=${encodeURIComponent("other-installation")}`,
    });
    assert.equal((emptyFilter.json() as { count: number }).count, 0);

    const evidence = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/evidence`,
    });
    assert.equal((evidence.json() as { count: number }).count, 1);
    const emulators = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulators`,
    });
    assert.equal((emulators.json() as { count: number }).count, 2);
    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal(
      (findings.json() as { count: number }).count,
      0,
      "file metadata never produces a cheating finding in this phase",
    );

    const events = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/events?limit=100`,
    });
    const texts = (events.json() as { events: { text: string }[] }).events.map((event) => event.text);
    assert.equal(
      texts.some((text) => text.includes("emulator files 1 inspected")),
      true,
    );
  } finally {
    await context.cleanup();
  }
});

test("emulator file collection failure is contained and never breaks the process scan", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: mockEmulatorCollector(CONFIRMED_DISCOVERY),
      emulatorFileCollector: failingFileCollector(),
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED_WITH_WARNINGS");
    assert.equal(job.error, null);
    assert.equal(job.processCount, 1);
    assert.equal(
      job.warnings.some((warning) => warning.code === "EMULATOR_FILE_COLLECTION_FAILED"),
      true,
    );
    assert.equal(
      job.limitations.some((line) => line.includes("file integrity evidence")),
      true,
    );

    const files = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulator-files`,
    });
    assert.equal((files.json() as { count: number }).count, 0);
    const findings = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/findings`,
    });
    assert.equal((findings.json() as { count: number }).count, 0);
  } finally {
    await context.cleanup();
  }
});

test("scans without an emulator stage keep an empty, honest emulator result", async () => {
  const context = await createTestApp({
    scanner: {
      processCollector: MOCK_COLLECTOR(),
      executableCollector: null,
      emulatorDiscoveryCollector: null,
      emulatorFileCollector: null,
    },
  });
  try {
    const started = await context.app.inject({
      method: "POST",
      url: "/api/scanner/scans",
      payload: { gameProfile: "free_fire" },
    });
    const scanId = (started.json() as { scan: { scanId: string } }).scan.scanId;
    const job = await waitForTerminalScan(context.scanner.persistence, scanId);
    assert.equal(job.status, "COMPLETED");

    const emulators = await context.app.inject({
      method: "GET",
      url: `/api/scanner/scans/${scanId}/emulators`,
    });
    const body = emulators.json() as { discovery: unknown; count: number };
    assert.equal(body.discovery, null, "no discovery ran, so no discovery result is fabricated");
    assert.equal(body.count, 0);
  } finally {
    await context.cleanup();
  }
});
