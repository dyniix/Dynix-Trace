import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_EMULATOR_FILE_RULES,
  EMULATOR_FILE_QUERY_SCRIPT,
  parseRelativeSelectionPath,
  selectEmulatorFiles,
} from "../src/scanner/windows/emulator-files.ts";
import { mapEmulatorFileSignatureStatus } from "../src/scanner/windows/emulator-files.ts";
import { normalizeEmulatorFiles } from "../src/scanner/emulator-file-normalize.ts";
import {
  parseEmulatorFileEvidenceContract,
  parseEmulatorInstallationContract,
  type EmulatorFileEvidence,
  type EmulatorInstallationEvidence,
} from "../src/scanner/contracts.ts";
import type { RawEmulatorFileCollection } from "../src/scanner/ports.ts";

const ISO = "2026-10-19T10:00:00.000Z";

test("default file rules cover the four supported emulator families", () => {
  assert.deepEqual(
    DEFAULT_EMULATOR_FILE_RULES.map((rule) => rule.family),
    ["bluestacks-5", "bluestacks-4", "msi-5", "msi-4"],
  );
  assert.ok(DEFAULT_EMULATOR_FILE_RULES.some((rule) => rule.label === "BlueStacks 4 core files"));
  assert.ok(DEFAULT_EMULATOR_FILE_RULES.some((rule) => rule.label === "MSI App Player 5 core files"));
  assert.ok(DEFAULT_EMULATOR_FILE_RULES.some((rule) => rule.label === "MSI App Player 4 core files"));
  for (const rule of DEFAULT_EMULATOR_FILE_RULES) {
    assert.ok(rule.relativePaths.includes("HD-Player.exe"));
  }
});

function installation(
  family: "bluestacks-5" | "msi-5" = "bluestacks-5",
  installPath: string | null = "C:\\Program Files\\BlueStacks_nxt",
  index = 0,
): EmulatorInstallationEvidence {
  const productName = family === "bluestacks-5" ? "BlueStacks 5" : "MSI App Player 5";
  return parseEmulatorInstallationContract({
    evidenceId: `scan-test:emulator:${family}:${index}`,
    scanId: "scan-test",
    family,
    productName,
    observedVersion: "5.4.70.1001",
    normalizedVersion: { major: 5, minor: 4, build: 70, revision: 1001 },
    versionMatch: "MATCH",
    targetVersion: "5",
    installPath,
    category: "CONFIRMED",
    confidence: "OBSERVED",
    observations: [
      {
        source: "registry-hklm-64",
        displayName: family === "bluestacks-5" ? "BlueStacks 5" : "MSI App Player",
        observedVersion: "5.4.70.1001",
        installPath,
        registryKey: family === "bluestacks-5" ? "BlueStacks_nxt" : "BlueStacks_msi5",
        observedAt: ISO,
      },
    ],
    conflicts: [],
    registryKey: family === "bluestacks-5" ? "BlueStacks_nxt" : "BlueStacks_msi5",
    discoveredAt: ISO,
    source: "windows-native",
    limitations: [],
  });
}

function rawFile(
  install: EmulatorInstallationEvidence,
  overrides: Partial<RawEmulatorFileCollection["records"][number]> = {},
): RawEmulatorFileCollection["records"][number] {
  return {
    installationEvidenceId: install.evidenceId,
    family: install.family,
    relativePath: "HD-Player.exe",
    path: `${install.installPath}\\HD-Player.exe`,
    exists: true,
    isRegularFile: true,
    fileSizeBytes: 1234,
    createdAt: "2026-10-01T00:00:00.000Z",
    modifiedAt: "2026-10-02T00:00:00.000Z",
    hash: { algorithm: "sha256", value: "a".repeat(64), state: "COMPUTED" },
    signature: {
      status: "VALID",
      method: "windows-authenticode",
      subject: "CN=BlueStack Systems, Inc.",
      issuer: "CN=Test CA",
      thumbprint: "ABC123",
      rawStatus: "Valid",
      checkedAt: ISO,
    },
    versionInfo: {
      fileVersion: "5.4.70.1001",
      productVersion: "5.4.70.1001",
      productName: "BlueStacks 5",
      companyName: "BlueStack Systems, Inc.",
    },
    collectedAt: ISO,
    limitations: [],
    ...overrides,
  };
}

function collection(records: RawEmulatorFileCollection["records"]): RawEmulatorFileCollection {
  return {
    records,
    installationsConsidered: 1,
    filesSelected: records.length,
    filesInspected: records.length,
    warnings: [],
    limitations: [],
  };
}

test("file selection uses only configured relative files and deduplicates case-insensitively", () => {
  const install = installation();
  const result = selectEmulatorFiles([install], [
    {
      family: "bluestacks-5",
      label: "test",
      relativePaths: ["HD-Player.exe", "hd-player.EXE", "BstkRT.dll"],
    },
  ]);
  assert.deepEqual(
    result.selections.map((selection) => selection.relativePath),
    ["HD-Player.exe", "BstkRT.dll"],
  );
  assert.equal(result.skippedInstallations.length, 0);
});

test("installations without a confirmed path are skipped, not guessed", () => {
  const install = installation("msi-5", null);
  const result = selectEmulatorFiles([install], [
    { family: "msi-5", label: "test", relativePaths: ["HD-Player.exe"] },
  ]);
  assert.equal(result.selections.length, 0);
  assert.equal(result.skippedInstallations.length, 1);
});

test("relative file paths reject traversal, absolute, network, ADS and device names", () => {
  assert.deepEqual(parseRelativeSelectionPath("subdir\\HD-Player.exe"), ["subdir", "HD-Player.exe"]);
  for (const unsafe of [
    "..\\HD-Player.exe",
    "subdir\\..\\..\\evil.exe",
    "C:\\Windows\\System32\\notepad.exe",
    "\\\\server\\share\\evil.exe",
    "HD-Player.exe:stream",
    "HD-Player.exe/../../evil.exe",
    "con.exe",
    "trailing.\\HD-Player.exe",
    "HD-Player.exe ",
    "bad<name>.dll",
    "\u0000evil.exe",
    "",
  ]) {
    assert.equal(parseRelativeSelectionPath(unsafe), null, unsafe);
  }
});

test("valid raw file evidence normalizes into a validated record", () => {
  const install = installation();
  const result = normalizeEmulatorFiles(collection([rawFile(install)]), {
    scanId: "scan-test",
    collectionTimestamp: ISO,
    source: "windows-native",
    installations: [install],
  });
  assert.equal(result.files.length, 1);
  const file = result.files[0] as EmulatorFileEvidence;
  assert.equal(file.evidenceId, "scan-test:emulator-file:bluestacks-5:0");
  assert.equal(file.installationEvidenceId, install.evidenceId);
  assert.equal(file.fileName, "HD-Player.exe");
  assert.equal(file.fileExtension, "exe");
  assert.equal(file.hash.state, "COMPUTED");
  assert.equal(file.hash.algorithm, "sha256");
  assert.equal(file.signature.status, "VALID");
  assert.equal(file.versionInfo.productName, "BlueStacks 5");
  assert.doesNotThrow(() => parseEmulatorFileEvidenceContract(file));
});

test("a file record from another installation or family is excluded, never reassigned", () => {
  const install = installation();
  const foreignFamily = installation("msi-5", "C:\\Program Files\\BlueStacks_msi5", 0);
  const result = normalizeEmulatorFiles(
    collection([
      rawFile(install),
      rawFile(install, { installationEvidenceId: "scan-test:emulator:msi-5:0", family: "msi-5" }),
      rawFile(install, { installationEvidenceId: "unknown-installation" }),
    ]),
    {
      scanId: "scan-test",
      collectionTimestamp: ISO,
      source: "windows-native",
      installations: [install, foreignFamily],
    },
  );
  assert.equal(result.files.length, 2);
  assert.equal(
    result.warnings.some((warning) => warning.code === "RAW_RECORD_INVALID"),
    true,
  );
  assert.equal(result.files.some((file) => file.installationEvidenceId === "unknown-installation"), false);
});

test("duplicate file selections normalize to one evidence record", () => {
  const install = installation();
  const result = normalizeEmulatorFiles(
    collection([
      rawFile(install),
      rawFile(install),
      rawFile(install, { relativePath: "hd-player.EXE" }),
    ]),
    {
      scanId: "scan-test",
      collectionTimestamp: ISO,
      source: "windows-native",
      installations: [install],
    },
  );
  assert.equal(result.files.length, 1);
  assert.equal(
    result.warnings.some((warning) => warning.code === "EMULATOR_FILE_DUPLICATE"),
    true,
  );
});

test("a completed hash is required to carry a real SHA-256 value", () => {
  const install = installation();
  const invalid = rawFile(install, {
    hash: { algorithm: "sha256", value: null, state: "COMPUTED" },
  });
  const result = normalizeEmulatorFiles(collection([invalid]), {
    scanId: "scan-test",
    collectionTimestamp: ISO,
    source: "windows-native",
    installations: [install],
  });
  assert.equal(result.files.length, 0);
  assert.equal(
    result.warnings.some((warning) => warning.code === "RAW_RECORD_INVALID"),
    true,
  );
});

test("a rejected path cannot retain a signature result or an absolute path", () => {
  const install = installation();
  const unsafe = rawFile(install, {
    pathValidation: "OUTSIDE_ROOT",
    path: "C:\\Windows\\System32\\notepad.exe",
    signature: {
      status: "UNAVAILABLE",
      method: "none",
      subject: null,
      issuer: null,
      thumbprint: null,
      rawStatus: null,
      checkedAt: ISO,
    },
    hash: { algorithm: "sha256", value: null, state: "FAILED" },
  });
  const result = normalizeEmulatorFiles(collection([unsafe]), {
    scanId: "scan-test",
    collectionTimestamp: ISO,
    source: "windows-native",
    installations: [install],
  });
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0]?.path, null);
  assert.equal(result.files[0]?.pathValidation, "OUTSIDE_ROOT");
  assert.equal(
    result.limitations.some((line) => line.includes("path failed safety validation")),
    true,
  );
});

test("an unsigned file never keeps certificate fields", () => {
  const install = installation();
  const result = normalizeEmulatorFiles(
    collection([
      rawFile(install, {
        signature: {
          status: "UNSIGNED",
          method: "windows-authenticode",
          subject: "CN=should not survive",
          issuer: "CN=should not survive",
          thumbprint: "DEADBEEF",
          rawStatus: "NotSigned",
          checkedAt: ISO,
        },
      }),
    ]),
    {
      scanId: "scan-test",
      collectionTimestamp: ISO,
      source: "windows-native",
      installations: [install],
    },
  );
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0]?.signature.status, "UNSIGNED");
  assert.equal(result.files[0]?.signature.subject, null);
  assert.equal(result.files[0]?.signature.issuer, null);
  assert.equal(result.files[0]?.signature.thumbprint, null);
});

test("signature statuses preserve valid, unsigned, invalid, unknown and unavailable distinctions", () => {
  assert.equal(mapEmulatorFileSignatureStatus("Valid"), "VALID");
  assert.equal(mapEmulatorFileSignatureStatus("NotSigned"), "UNSIGNED");
  assert.equal(mapEmulatorFileSignatureStatus("HashMismatch"), "INVALID");
  assert.equal(mapEmulatorFileSignatureStatus("NotTrusted"), "UNKNOWN");
  assert.equal(mapEmulatorFileSignatureStatus("UnknownError"), "UNKNOWN");
  assert.equal(mapEmulatorFileSignatureStatus("NotSupportedFileFormat"), "UNKNOWN");
});

test("the PowerShell query script is read-only and receives its target through the environment", () => {
  assert.match(EMULATOR_FILE_QUERY_SCRIPT, /Get-AuthenticodeSignature/);
  assert.match(EMULATOR_FILE_QUERY_SCRIPT, /VersionInfo/);
  assert.match(EMULATOR_FILE_QUERY_SCRIPT, /DYNIX_TRACE_EMULATOR_FILE_TARGET/);
  assert.doesNotMatch(EMULATOR_FILE_QUERY_SCRIPT, /Set-|Remove-|Start-Process|Stop-Process|Invoke-Expression|iex /i);
});
