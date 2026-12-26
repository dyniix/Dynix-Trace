import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  parseEmulatorFileEvidenceContract,
  parseEmulatorInstallationContract,
  processEvidenceSchema,
  type EmulatorInstallationEvidence,
} from "../src/scanner/contracts.ts";
import { evaluateFileIntegrity } from "../src/scanner/analysis/integrity.ts";
import { normalizeEmulatorDiscovery } from "../src/scanner/emulator-normalize.ts";
import { normalizeEmulatorFiles } from "../src/scanner/emulator-file-normalize.ts";
import { normalizeCollection } from "../src/scanner/normalize.ts";
import { makeBaselineEntry, makeBaselineState, makeCatalog } from "./support/baseline-fixtures.ts";
import { createWindowsProcessCollector } from "../src/scanner/windows/collector.ts";
import { createWindowsEmulatorDiscoveryCollector } from "../src/scanner/windows/emulator-discovery.ts";
import { createWindowsEmulatorFileCollector } from "../src/scanner/windows/emulator-files.ts";
import { createExecutableMetadataCollector } from "../src/scanner/windows/executable.ts";
import { createPowerShellRunner } from "../src/scanner/windows/powershell.ts";

const onWindows = process.platform === "win32";

function powershellExePath(): string {
  const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
  return join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
}

function integrationInstallation(
  root: string,
  family: "bluestacks-5" | "msi-app-player" = "bluestacks-5",
  index = 0,
): EmulatorInstallationEvidence {
  const timestamp = new Date().toISOString();
  return parseEmulatorInstallationContract({
    evidenceId: `scan-integration-files:emulator:${family}:${index}`,
    scanId: "scan-integration-files",
    family,
    productName: family === "bluestacks-5" ? "BlueStacks 5" : "MSI App Player",
    observedVersion: "5.4.70.1001",
    normalizedVersion: { major: 5, minor: 4, build: 70, revision: 1001 },
    versionMatch: "MATCH",
    targetVersion: "5.4",
    installPath: root,
    category: "CONFIRMED",
    confidence: "OBSERVED",
    observations: [
      {
        source: "registry-hklm-64",
        displayName: family === "bluestacks-5" ? "BlueStacks 5" : "MSI App Player",
        observedVersion: "5.4.70.1001",
        installPath: root,
        registryKey: family === "bluestacks-5" ? "BlueStacks_nxt" : "BlueStacks_msi5",
        observedAt: timestamp,
      },
    ],
    conflicts: [],
    registryKey: family === "bluestacks-5" ? "BlueStacks_nxt" : "BlueStacks_msi5",
    discoveredAt: timestamp,
    source: "windows-native",
    limitations: [],
  });
}

test(
  "the real Windows collector returns this machine's live process inventory",
  { skip: !onWindows },
  async () => {
    const collector = createWindowsProcessCollector(createPowerShellRunner());
    const outcome = await collector.collectProcesses({});
    assert.equal(outcome.complete, true);
    assert.equal(outcome.attempted, outcome.records.length);
    assert.ok(outcome.records.length >= 2, "expected at least the two kernel pseudo-processes");

    const ids = new Set(outcome.records.map((record) => record.processId));
    assert.equal(ids.has(0), true, "expected the System Idle pseudo-process");
    assert.equal(ids.has(4), true, "expected the System pseudo-process");
    assert.equal(ids.has(process.pid), true, "expected this test runner's own process");

    const own = outcome.records.find((record) => record.processId === process.pid);
    assert.ok(own);
    assert.equal(typeof own.processName, "string");
    assert.ok((own.processName ?? "").length > 0);
  },
);

test(
  "real evidence is stamped windows-native and passes the evidence contract",
  { skip: !onWindows },
  async () => {
    const collector = createWindowsProcessCollector(createPowerShellRunner());
    const outcome = await collector.collectProcesses({});
    const normalized = normalizeCollection(outcome, {
      scanId: "scan-integration-1",
      collectionTimestamp: new Date().toISOString(),
      source: "windows-native",
    });
    assert.equal(normalized.processes.length, outcome.records.length);
    for (const evidence of normalized.processes) {
      assert.equal(evidence.source, "windows-native");
      assert.equal(processEvidenceSchema.safeParse(evidence).success, true);
    }
    const own = normalized.processes.find((evidence) => evidence.processId === process.pid);
    assert.ok(own);
    assert.equal(own.evidenceId, `scan-integration-1:proc:${process.pid}`);
    assert.equal(own.executablePath.status, "OBSERVED");
  },
);

test(
  "a real local file is hashed correctly and reported as unsigned",
  { skip: !onWindows },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "dynix-integration-"));
    try {
      const target = join(dir, "integration-sample.txt");
      const content = Buffer.from("dynix-trace windows integration");
      writeFileSync(target, content);
      const expectedHash = createHash("sha256").update(content).digest("hex");

      const collector = createExecutableMetadataCollector(createPowerShellRunner());
      const outcome = await collector.collectExecutableMetadata({
        executablePath: target,
        context: {},
      });
      assert.equal(outcome.metadata?.sha256, expectedHash);
      assert.equal(outcome.metadata?.fileSizeBytes, content.length);
      assert.equal(outcome.metadata?.signatureMethod, "windows-authenticode");
      // Authenticode cannot carry a signature on a non-PE file, so Windows
      // reports it as unsigned or undeterminable. Both are honest; claiming
      // VALID/INVALID here would be the bug.
      const status = outcome.metadata?.signatureStatus;
      assert.ok(
        status === "UNSIGNED" || status === "UNKNOWN",
        `unexpected status ${status} for a non-PE file`,
      );
      assert.equal(outcome.metadata?.signerName, null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test(
  "a real system executable is verified through Windows Authenticode",
  { skip: !onWindows || !existsSync(powershellExePath()) },
  async () => {
    const collector = createExecutableMetadataCollector(createPowerShellRunner());
    const outcome = await collector.collectExecutableMetadata({
      executablePath: powershellExePath(),
      context: {},
    });
    assert.equal(outcome.metadata?.signatureMethod, "windows-authenticode");
    const status = outcome.metadata?.signatureStatus;
    assert.ok(status === "VALID" || status === "UNKNOWN" || status === "INVALID", `unexpected status ${status}`);
    if (status === "VALID") {
      assert.ok((outcome.metadata?.signerName ?? "").length > 0, "a VALID signature must name its signer");
    }
    assert.equal((outcome.metadata?.sha256 ?? "").length, 64);
  },
);

test(
  "real emulator discovery reads registry metadata and stays structurally honest",
  { skip: !onWindows, timeout: 120000 },
  async () => {
    const collector = createWindowsEmulatorDiscoveryCollector();
    const raw = await collector.discoverEmulators({});
    assert.equal(raw.sourceStatuses.length, 5, "four registry views plus the location probe");

    for (const observation of raw.observations) {
      assert.ok(
        observation.family === "bluestacks-5" || observation.family === "msi-app-player",
        `unexpected family ${observation.family}`,
      );
      if (observation.installPath !== undefined && observation.installPath !== null) {
        assert.match(observation.installPath, /^[A-Za-z]:\\/, "only plain local paths may be reported");
      }
    }

    const normalized = normalizeEmulatorDiscovery(raw, {
      scanId: "scan-integration-emulator",
      discoveryTimestamp: new Date().toISOString(),
      source: "windows-native",
    });
    assert.equal(normalized.discovery.provenance, "windows-native");
    for (const installation of normalized.installations) {
      assert.equal(
        parseEmulatorInstallationContract(installation).evidenceId,
        installation.evidenceId,
      );
      const registryObservation = installation.observations.some((observation) =>
        observation.source.startsWith("registry"),
      );
      assert.equal(installation.confidence, registryObservation ? "OBSERVED" : "INFERRED");
      if (installation.confidence === "INFERRED") {
        assert.equal(
          installation.limitations.some((line) => line.includes("discovery hint")),
          true,
        );
      }
    }
    if (normalized.discovery.status === "PARTIAL" || normalized.discovery.status === "FAILED") {
      for (const target of normalized.discovery.targets) {
        assert.equal(target.outcome === "NOT_DETECTED", false, "unreadable sources never prove absence");
      }
    }
  },
);

test(
  "real Windows file integrity collection hashes a signed executable copy and verifies Authenticode",
  {
    skip:
      !onWindows ||
      !existsSync(powershellExePath()) ||
      !existsSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "notepad.exe")),
    timeout: 120000,
  },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "dynix-emulator-file-integration-"));
    try {
      const target = join(root, "HD-Player.exe");
      const source = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "notepad.exe");
      copyFileSync(source, target);
      const expectedHash = createHash("sha256").update(readFileSync(target)).digest("hex");
      const collector = createWindowsEmulatorFileCollector({
        rules: [{ family: "bluestacks-5", label: "integration", relativePaths: ["HD-Player.exe"] }],
      });
      const result = await collector.collectEmulatorFiles({
        installations: [integrationInstallation(root)],
        context: {},
      });
      const raw = result.records[0];
      assert.ok(raw);
      assert.equal(raw.exists, true);
      assert.equal(raw.isRegularFile, true);
      assert.equal(raw.hash.state, "COMPUTED");
      assert.equal(raw.hash.value, expectedHash);
      assert.equal(raw.signature.method, "windows-authenticode");
      const status = raw.signature.status;
      assert.ok(
        status === "VALID" || status === "UNKNOWN" || status === "INVALID" || status === "UNSIGNED",
        `unexpected signature status ${status}`,
      );
      if (status === "VALID") {
        assert.ok((raw.signature.subject ?? "").length > 0);
      }
      assert.equal(typeof raw.versionInfo?.fileVersion, "string");

      const normalized = normalizeEmulatorFiles(result, {
        scanId: "scan-integration-files",
        collectionTimestamp: new Date().toISOString(),
        source: "windows-native",
        installations: [integrationInstallation(root)],
      });
      assert.equal(normalized.files.length, 1);
      const evidence = normalized.files[0];
      assert.ok(evidence);
      assert.equal(evidence.source, "windows-native");
      assert.equal(evidence.pathValidation, "WITHIN_ROOT");
      assert.equal(parseEmulatorFileEvidenceContract(evidence).hash.state, "COMPUTED");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  "a real installed emulator core file is hash-verified read-only when present",
  {
    skip:
      !onWindows ||
      !existsSync(join(process.env.ProgramFiles ?? "C:\\Program Files", "BlueStacks_nxt", "HD-Player.exe")),
    timeout: 180000,
  },
  async () => {
    const root = join(process.env.ProgramFiles ?? "C:\\Program Files", "BlueStacks_nxt");
    const target = join(root, "HD-Player.exe");
    const before = statSync(target);
    const expectedHash = createHash("sha256").update(readFileSync(target)).digest("hex");
    const result = await createWindowsEmulatorFileCollector({
      rules: [{ family: "bluestacks-5", label: "integration", relativePaths: ["HD-Player.exe"] }],
    }).collectEmulatorFiles({
      installations: [integrationInstallation(root)],
      context: {},
    });
    const raw = result.records[0];
    assert.ok(raw);
    assert.equal(raw.path, target);
    assert.equal(raw.hash.state, "COMPUTED");
    assert.equal(raw.hash.value, expectedHash);
    assert.equal(raw.fileSizeBytes, before.size);
    assert.equal(raw.modifiedAt, new Date(before.mtimeMs).toISOString());
    const after = statSync(target);
    assert.equal(after.size, before.size);
    assert.equal(after.mtimeMs, before.mtimeMs);
  },
);

test(
  "a real collected file flows through the deterministic baseline engine without a fabricated verdict",
  {
    skip:
      !onWindows ||
      !existsSync(powershellExePath()) ||
      !existsSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "notepad.exe")),
    timeout: 180000,
  },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "dynix-integrity-integration-"));
    try {
      const target = join(root, "HD-Player.exe");
      const source = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "notepad.exe");
      copyFileSync(source, target);
      const expectedHash = createHash("sha256").update(readFileSync(target)).digest("hex");
      const installation = integrationInstallation(root);
      const raw = await createWindowsEmulatorFileCollector({
        rules: [{ family: "bluestacks-5", label: "integration", relativePaths: ["HD-Player.exe"] }],
      }).collectEmulatorFiles({ installations: [installation], context: {} });
      const normalized = normalizeEmulatorFiles(raw, {
        scanId: installation.scanId,
        collectionTimestamp: new Date().toISOString(),
        source: "windows-native",
        installations: [installation],
      });
      assert.equal(normalized.files.length, 1);

      const run = (referenceHash: string) => {
        const catalog = makeCatalog([
          makeBaselineEntry({ expectedSha256: referenceHash, baselineEntryId: "integration-reference" }),
        ]);
        return evaluateFileIntegrity({
          scanId: installation.scanId,
          files: normalized.files,
          installations: [installation],
          catalog,
          baselineState: makeBaselineState(catalog),
          createdAt: new Date().toISOString(),
        });
      };

      const mismatch = run("0".repeat(64));
      const mismatchAssessment = mismatch.assessments[0];
      assert.ok(mismatchAssessment);
      assert.equal(mismatchAssessment.classification, "INTEGRITY_MISMATCH");
      assert.equal(mismatchAssessment.comparisonStatus, "MISMATCHED_VERIFIED");
      assert.equal(
        mismatch.findings.some((finding) => finding.ruleId === "integrity-verified-mismatch"),
        true,
      );
      assert.equal(
        mismatch.findings.some((finding) => /cheat(er|ing)? detected/i.test(finding.description)),
        false,
      );

      const match = run(expectedHash);
      assert.equal(match.assessments[0]?.classification, "INTEGRITY_MATCH");
      assert.equal(match.summary.matches, 1);
      assert.equal(
        match.findings.some((finding) => finding.ruleId === "integrity-verified-mismatch"),
        false,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  "real discovery feeds file inspection without inventing files for unlocated installations",
  { skip: !onWindows, timeout: 180000 },
  async () => {
    const discoveryRaw = await createWindowsEmulatorDiscoveryCollector().discoverEmulators({});
    const discovery = normalizeEmulatorDiscovery(discoveryRaw, {
      scanId: "scan-integration-files-e2e",
      discoveryTimestamp: new Date().toISOString(),
      source: "windows-native",
    });
    const fileRaw = await createWindowsEmulatorFileCollector().collectEmulatorFiles({
      installations: discovery.installations,
      context: {},
    });
    const files = normalizeEmulatorFiles(fileRaw, {
      scanId: "scan-integration-files-e2e",
      collectionTimestamp: new Date().toISOString(),
      source: "windows-native",
      installations: discovery.installations,
    });
    const installIds = new Set(discovery.installations.map((installation) => installation.evidenceId));
    for (const file of files.files) {
      assert.equal(installIds.has(file.installationEvidenceId), true);
      parseEmulatorFileEvidenceContract(file);
    }
    for (const installation of discovery.installations) {
      if (installation.installPath === null) {
        assert.equal(
          files.limitations.some((line) => line.includes("no confirmed install path")),
          true,
        );
        assert.equal(
          files.files.some((file) => file.installationEvidenceId === installation.evidenceId),
          false,
        );
      }
    }
  },
);
