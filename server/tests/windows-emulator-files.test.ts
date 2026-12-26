import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  createWindowsEmulatorFileCollector,
  type EmulatorFileHashFunction,
  type EmulatorFileSelectionRule,
} from "../src/scanner/windows/emulator-files.ts";
import type { EmulatorInstallationEvidence } from "../src/scanner/contracts.ts";
import type { PowerShellResult, PowerShellRunner } from "../src/scanner/windows/powershell.ts";
import { parseEmulatorInstallationContract } from "../src/scanner/contracts.ts";

const ISO = "2026-10-19T10:00:00.000Z";
const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const VALID_SIGNATURE = {
  status: "Valid",
  subject: "CN=BlueStack Systems, Inc., O=BlueStack Systems, Inc.",
  issuer: "CN=DigiCert Trusted G4 Code Signing RSA4096 SHA384 2021 CA1",
  thumbprint: "ABC123DEF456",
  fileVersion: "5.4.70.1001",
  productVersion: "5.4.70.1001",
  productName: "BlueStacks 5",
  companyName: "BlueStack Systems, Inc.",
};

function installation(
  installPath: string | null,
  family: "bluestacks-5" | "msi-app-player" = "bluestacks-5",
  index = 0,
): EmulatorInstallationEvidence {
  return parseEmulatorInstallationContract({
    evidenceId: `scan-test:emulator:${family}:${index}`,
    scanId: "scan-test",
    family,
    productName: family === "bluestacks-5" ? "BlueStacks 5" : "MSI App Player",
    observedVersion: "5.4.70.1001",
    normalizedVersion: { major: 5, minor: 4, build: 70, revision: 1001 },
    versionMatch: "MATCH",
    targetVersion: "5.4",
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

function ruleFor(family: "bluestacks-5" | "msi-app-player", relativePaths: string[]): EmulatorFileSelectionRule[] {
  return [{ family, label: "test rules", relativePaths }];
}

function runnerReturning(payload: unknown): PowerShellRunner & { calls: number } {
  const wrapper = {
    calls: 0,
    async run(): Promise<PowerShellResult> {
      wrapper.calls += 1;
      return {
        ok: true,
        stdout: typeof payload === "string" ? payload : JSON.stringify(payload),
        durationMs: 1,
      };
    },
  };
  return wrapper;
}

function failingRunner(): PowerShellRunner {
  return {
    async run(): Promise<PowerShellResult> {
      return { ok: false, code: "PS_FAILED", message: "failed", stderr: "" };
    },
  };
}

async function tempRoot(): Promise<string> {
  return mkdtemp(join(tmpdir(), "dynix-emulator-files-"));
}

test("file metadata, known SHA-256 and certificate/version fields are collected read-only", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    await writeFile(join(root, "BstkRT.dll"), "hello");
    const runner = runnerReturning(VALID_SIGNATURE);
    const collector = createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe", "BstkRT.dll"]),
      runner,
      now: () => new Date(ISO),
    });
    const result = await collector.collectEmulatorFiles({
      installations: [installation(root)],
      context: {},
    });
    assert.equal(result.records.length, 2);
    const player = result.records[0];
    assert.ok(player);
    assert.equal(player.relativePath, "HD-Player.exe");
    assert.equal(player.path, join(root, "HD-Player.exe"));
    assert.equal(player.exists, true);
    assert.equal(player.isRegularFile, true);
    assert.equal(player.fileSizeBytes, 3);
    assert.equal(player.hash.state, "COMPUTED");
    assert.equal(player.hash.value, ABC_SHA256);
    assert.equal(player.signature.status, "VALID");
    assert.equal(player.signature.subject, VALID_SIGNATURE.subject);
    assert.equal(player.signature.issuer, VALID_SIGNATURE.issuer);
    assert.equal(player.signature.thumbprint, VALID_SIGNATURE.thumbprint);
    assert.equal(player.versionInfo?.productName, "BlueStacks 5");
    assert.equal(player.versionInfo?.fileVersion, "5.4.70.1001");
    assert.equal(player.modifiedAt?.endsWith("Z"), true);
    assert.equal(player.collectedAt, ISO);
    assert.equal(result.warnings.length, 0);
    assert.deepEqual(await readFile(join(root, "HD-Player.exe")), Buffer.from("abc"));
    assert.equal(
      createHash("sha256").update(await readFile(join(root, "BstkRT.dll"))).digest("hex"),
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a real unsigned file is reported as unsigned without certificate claims", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "plain text, not a signed PE");
    const collector = createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning({
        ...VALID_SIGNATURE,
        status: "NotSigned",
        subject: null,
        issuer: null,
        thumbprint: null,
      }),
    });
    const result = await collector.collectEmulatorFiles({
      installations: [installation(root)],
      context: {},
    });
    const record = result.records[0];
    assert.ok(record);
    assert.equal(record.signature.status, "UNSIGNED");
    assert.equal(record.signature.subject, null);
    assert.equal(record.signature.issuer, null);
    assert.equal(record.signature.thumbprint, null);
    assert.equal(record.signature.method, "windows-authenticode");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("invalid and unverifiable signatures stay distinct from unsigned files", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const invalid = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning({ ...VALID_SIGNATURE, status: "HashMismatch" }),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(invalid.records[0]?.signature.status, "INVALID");

    const unknown = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning({ ...VALID_SIGNATURE, status: "NotTrusted" }),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(unknown.records[0]?.signature.status, "UNKNOWN");
    assert.equal(unknown.records[0]?.signature.rawStatus, "NotTrusted");

    const unreadable = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning("this is not json"),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(unreadable.records[0]?.signature.status, "UNAVAILABLE");
    assert.equal(
      unreadable.warnings.some((warning) => warning.code === "EMULATOR_FILE_SIGNATURE_UNAVAILABLE"),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a missing selected file is reported as missing, not as access denied", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe", "Missing.dll"]),
      runner: runnerReturning(VALID_SIGNATURE),
      now: () => new Date(ISO),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    const missing = result.records.find((record) => record.relativePath === "Missing.dll");
    assert.ok(missing);
    assert.equal(missing.exists, false);
    assert.equal(missing.isRegularFile, false);
    assert.equal(missing.hash.state, "FILE_UNAVAILABLE");
    assert.equal(missing.signature.status, "FILE_MISSING");
    assert.equal(
      result.warnings.some((warning) => warning.code === "EMULATOR_FILE_UNAVAILABLE"),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("an access-denied or locked file fails softly and one bad file does not crash the scan", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    await writeFile(join(root, "BstkRT.dll"), "hello");
    let hashCalls = 0;
    const hashFile: EmulatorFileHashFunction = async ({ path }) => {
      hashCalls += 1;
      if (path.endsWith("BstkRT.dll")) {
        return { state: "ACCESS_DENIED", value: null, note: "sharing violation" };
      }
      return {
        state: "COMPUTED",
        value: createHash("sha256").update(await readFile(path)).digest("hex"),
      };
    };
    const runner = runnerReturning(VALID_SIGNATURE);
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe", "BstkRT.dll"]),
      runner,
      hashFile,
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(hashCalls, 2);
    assert.equal(result.records.length, 2);
    const blocked = result.records.find((record) => record.relativePath === "BstkRT.dll");
    assert.ok(blocked);
    assert.equal(blocked.hash.state, "ACCESS_DENIED");
    assert.equal(blocked.signature.status, "ACCESS_DENIED");
    assert.equal(blocked.hash.value, null);
    assert.equal(
      result.warnings.some((warning) => warning.code === "EMULATOR_FILE_ACCESS_DENIED"),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a file changing during hashing discards the hash", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
      hashFile: async () => ({
        state: "CHANGED_DURING_COLLECTION",
        value: null,
        note: "size changed",
      }),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    const record = result.records[0];
    assert.ok(record);
    assert.equal(record.hash.state, "CHANGED_DURING_COLLECTION");
    assert.equal(record.hash.value, null);
    assert.equal(
      result.warnings.some((warning) => warning.code === "EMULATOR_FILE_CHANGED"),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("hashing timeout is recorded without a partial hash", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
      hashFile: async () => ({ state: "TIMED_OUT", value: null, note: "timeout" }),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(result.records[0]?.hash.state, "TIMED_OUT");
    assert.equal(result.records[0]?.hash.value, null);
    assert.equal(
      result.warnings.some((warning) => warning.code === "EMULATOR_FILE_TIMEOUT"),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a file above the safety limit is skipped explicitly", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abcd");
    const runner = runnerReturning(VALID_SIGNATURE);
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner,
      maxFileBytes: 3,
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    const record = result.records[0];
    assert.ok(record);
    assert.equal(record.hash.state, "SIZE_LIMIT_EXCEEDED");
    assert.equal(record.hash.value, null);
    assert.equal(record.signature.status, "UNAVAILABLE");
    assert.equal(runner.calls, 0, "oversized files are not handed to signature verification either");
    assert.equal(
      result.warnings.some((warning) => warning.code === "EMULATOR_FILE_SIZE_LIMIT"),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("cancellation before and during hashing stops promptly with an AbortError", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const preAborted = new AbortController();
    preAborted.abort();
    await assert.rejects(
      createWindowsEmulatorFileCollector({
        rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
        runner: runnerReturning(VALID_SIGNATURE),
      }).collectEmulatorFiles({
        installations: [installation(root)],
        context: { signal: preAborted.signal },
      }),
      /cancelled/i,
    );

    const controller = new AbortController();
    let started!: () => void;
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve;
    });
    const collector = createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
      hashFile: async ({ signal }) => {
        started();
        await new Promise<void>((resolve) => {
          signal?.addEventListener("abort", () => resolve(), { once: true });
        });
        return { state: "CANCELLED", value: null };
      },
    });
    const pending = collector.collectEmulatorFiles({
      installations: [installation(root)],
      context: { signal: controller.signal },
    });
    await startedPromise;
    controller.abort();
    await assert.rejects(pending, /cancelled/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("path traversal, absolute paths and malformed roots are rejected before file access", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const traversal = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["..\\..\\evil.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(traversal.records[0]?.pathValidation, "MALFORMED");
    assert.equal(traversal.records[0]?.hash.state, "FAILED");
    assert.equal(traversal.records[0]?.path, null);

    const absolute = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["C:\\Windows\\System32\\notepad.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(absolute.records[0]?.pathValidation, "MALFORMED");

    const network = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({
      installations: [installation("\\\\server\\share\\BlueStacks")],
      context: {},
    });
    assert.equal(network.records[0]?.pathValidation, "NETWORK_PATH");
    assert.equal(network.records[0]?.hash.state, "FAILED");

    const malformedRoot = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({
      installations: [installation("relative\\path")],
      context: {},
    });
    assert.equal(malformedRoot.records[0]?.pathValidation, "MALFORMED");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reparse points are not followed, including an installation root junction", async () => {
  const root = await tempRoot();
  const outside = await tempRoot();
  try {
    await writeFile(join(outside, "HD-Player.exe"), "abc");
    const rootLink = join(root, "linked-root");
    await symlink(outside, rootLink, "junction");
    const rootResult = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({ installations: [installation(rootLink)], context: {} });
    assert.equal(rootResult.records[0]?.pathValidation, "REPARSE_POINT");
    assert.equal(
      rootResult.warnings.some((warning) => warning.code === "EMULATOR_FILE_PATH_REJECTED"),
      true,
    );

    const nestedLink = join(root, "nested");
    await symlink(outside, nestedLink, "junction");
    const nestedResult = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["nested\\HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({
      installations: [installation(root)],
      context: {},
    });
    assert.equal(nestedResult.records[0]?.pathValidation, "OUTSIDE_ROOT");
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("a junction file escape resolves outside the approved root and is rejected", async () => {
  const root = await tempRoot();
  const outside = await tempRoot();
  try {
    await mkdir(join(root, "plugins"), { recursive: true });
    await writeFile(join(outside, "HD-Player.exe"), "abc");
    await symlink(outside, join(root, "plugins", "redirect"), "junction");
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["plugins\\redirect\\HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(result.records[0]?.pathValidation, "OUTSIDE_ROOT");
    assert.equal(result.records[0]?.path, null);
    assert.equal(result.records[0]?.hash.state, "FAILED");
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("a missing installation root yields an honest missing-file result", async () => {
  const root = await tempRoot();
  try {
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({
      installations: [installation(join(root, "does-not-exist"))],
      context: {},
    });
    const record = result.records[0];
    assert.ok(record);
    assert.equal(record.pathValidation, "ROOT_UNAVAILABLE");
    assert.equal(record.exists, false);
    assert.equal(record.hash.state, "FILE_UNAVAILABLE");
    assert.equal(record.signature.status, "FILE_MISSING");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("no supported emulator or no install path completes with zero files", async () => {
  const root = await tempRoot();
  try {
    const none = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({ installations: [], context: {} });
    assert.equal(none.records.length, 0);
    assert.equal(
      none.limitations.some((line) => line.includes("No supported emulator installation")),
      true,
    );

    const unlocated = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: runnerReturning(VALID_SIGNATURE),
    }).collectEmulatorFiles({ installations: [installation(null)], context: {} });
    assert.equal(unlocated.records.length, 0);
    assert.equal(
      unlocated.limitations.some((line) => line.includes("no confirmed install path")),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("duplicate selections and the same file shared by two installations are inspected once", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const runner = runnerReturning(VALID_SIGNATURE);
    let hashCalls = 0;
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe", "hd-player.EXE"]),
      runner,
      hashFile: async ({ path }) => {
        hashCalls += 1;
        return {
          state: "COMPUTED",
          value: createHash("sha256").update(await readFile(path)).digest("hex"),
        };
      },
    }).collectEmulatorFiles({
      installations: [installation(root, "bluestacks-5", 0), installation(root, "bluestacks-5", 1)],
      context: {},
    });
    assert.equal(result.records.length, 2);
    assert.equal(result.filesSelected, 2);
    assert.equal(hashCalls, 1);
    assert.equal(runner.calls, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("signature verification infrastructure failure is unavailable, never invalid", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: failingRunner(),
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    const record = result.records[0];
    assert.ok(record);
    assert.equal(record.hash.state, "COMPUTED");
    assert.equal(record.signature.status, "UNAVAILABLE");
    assert.equal(record.signature.method, "none");
    assert.equal(
      result.warnings.some((warning) => warning.code === "EMULATOR_FILE_SIGNATURE_UNAVAILABLE"),
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a throwing signature runner is contained and recorded as unavailable", async () => {
  const root = await tempRoot();
  try {
    await writeFile(join(root, "HD-Player.exe"), "abc");
    const result = await createWindowsEmulatorFileCollector({
      rules: ruleFor("bluestacks-5", ["HD-Player.exe"]),
      runner: {
        async run() {
          throw new Error("runner exploded");
        },
      },
    }).collectEmulatorFiles({ installations: [installation(root)], context: {} });
    assert.equal(result.records[0]?.signature.status, "UNAVAILABLE");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
