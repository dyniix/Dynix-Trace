import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import {
  createWindowsEmulatorDiscoveryCollector,
  classifyUninstallProduct,
  knownLocationDirectories,
  probeKnownInstallLocations,
} from "../src/scanner/windows/emulator-discovery.ts";
import {
  createRegistryReader,
  parseRegistryQueryOutput,
  UNINSTALL_REGISTRY_SCRIPT,
  type RegistryReader,
} from "../src/scanner/windows/registry.ts";
import type { PowerShellResult, PowerShellRunOptions } from "../src/scanner/windows/powershell.ts";
import type { RawEmulatorSourceStatus } from "../src/scanner/ports.ts";

const ALL_STATUSES: RawEmulatorSourceStatus[] = [
  { source: "registry-hklm-64", available: true, detail: null },
  { source: "registry-hklm-32", available: true, detail: null },
  { source: "registry-hkcu", available: true, detail: null },
  { source: "registry-hkcu-32", available: true, detail: null },
];

test("product classification identifies the four supported families", () => {
  assert.equal(classifyUninstallProduct("MSI App Player", "BlueStacks_msi5"), "msi-5");
  assert.equal(classifyUninstallProduct("MSI App Player", "BlueStacks_msi4"), "msi-4");
  assert.equal(classifyUninstallProduct("MSI App Player", "BlueStacks_msi2"), "msi-4");
  assert.equal(classifyUninstallProduct("MSI App Player", "BlueStacks_msi2", "4.280.1.6309"), "msi-4");
  assert.equal(classifyUninstallProduct("MSI App Player 5.4.100.1054", "msi_app_player"), "msi-5");
  assert.equal(classifyUninstallProduct("MSI App Player 4.280.0.1022", "msi_app_player"), "msi-4");
  assert.equal(classifyUninstallProduct("MSI App Player", "msi_app_player", "4.280.0.1022"), "msi-4");
  assert.equal(classifyUninstallProduct("BlueStacks 5", "BlueStacks_nxt"), "bluestacks-5");
  assert.equal(classifyUninstallProduct("BlueStacks 5.4.70.1001", "BlueStacks_nxt"), "bluestacks-5");
  assert.equal(classifyUninstallProduct("BlueStacks App Player 5", "SomeKey"), "bluestacks-5");
  assert.equal(classifyUninstallProduct("", "BlueStacks_nxt"), "bluestacks-5");
  assert.equal(classifyUninstallProduct("BlueStacks (64-bit)", "BlueStacks_bgp64"), "bluestacks-4");
  assert.equal(
    classifyUninstallProduct("BlueStacks (64-bit)", "BlueStacks_bgp64", "4.260.0.1001"),
    "bluestacks-4",
  );
});

test("product classification refuses to guess for unrelated or ambiguous entries", () => {
  assert.equal(classifyUninstallProduct("BlueStacks X", "BlueStacksX"), null);
  assert.equal(classifyUninstallProduct("BlueStacks Services", "BlueStacksServices"), null);
  assert.equal(classifyUninstallProduct("BlueStacks 10", "BlueStacks10"), null);
  assert.equal(classifyUninstallProduct("MSI Afterburner", "MSIAfterburner"), null);
  assert.equal(classifyUninstallProduct("BlueStacks 5", "BlueStacks_msi5"), null);
  assert.equal(classifyUninstallProduct("BlueStacks 4", "BlueStacks_nxt"), null);
  assert.equal(classifyUninstallProduct("BlueStacks 4", "BlueStacks_msi5"), null);
  assert.equal(classifyUninstallProduct("MSI App Player", "BlueStacks_nxt"), null);
  assert.equal(classifyUninstallProduct("MSI App Player", "BlueStacks"), null);
  assert.equal(classifyUninstallProduct("MSI App Player", "msi_app_player"), null);
  assert.equal(classifyUninstallProduct("MSI App Player", "SomeKey"), null);
  assert.equal(classifyUninstallProduct("MSI App Player", "BlueStacks_msi5", "6.99.99.999"), "msi-5");
  assert.equal(classifyUninstallProduct("MSI App Player 4", "BlueStacks_msi5"), null);
  assert.equal(classifyUninstallProduct("BlueStacks", "BlueStacks_msi2"), null);
  assert.equal(classifyUninstallProduct("MSI App Player 5", "BlueStacks_msi2"), null);
  assert.equal(classifyUninstallProduct("BlueStacks (64-bit)", "BlueStacks_nxt"), null);
  assert.equal(classifyUninstallProduct("BlueStacks 5", "BlueStacks_bgp64"), null);
});

test("product classification keeps BlueStacks 4 separate from BlueStacks 5", () => {
  assert.equal(classifyUninstallProduct("BlueStacks 4", "BlueStacks"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks App Player 4", "BlueStacks4"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks", "BlueStacks"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks", "BlueStacks4"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks 4.280.0.1022", "BlueStacks"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks (64-bit)", "BlueStacks_bgp64"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks", "BlueStacks_bgp64"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks (64-bit)", "BlueStacks"), "bluestacks-4");
  assert.equal(classifyUninstallProduct("BlueStacks 4 (64-bit)", "BlueStacks_bgp64"), "bluestacks-4");
});

test("product classification trusts uninstall keys when display names are unhelpful", () => {
  assert.equal(classifyUninstallProduct("BlueStacks", "BlueStacks_nxt"), "bluestacks-5");
  assert.equal(classifyUninstallProduct("ΞVΞ Stacks", "BlueStacks_msi5"), "msi-5");
  assert.equal(classifyUninstallProduct("ΞVΞ Stacks", "BlueStacks_msi4"), "msi-4");
  assert.equal(
    classifyUninstallProduct("ΞVΞ Stacks", "BlueStacks_msi5", "6.99.99.999"),
    "msi-5",
    "explicit key evidence wins over a decoy version",
  );
  assert.equal(classifyUninstallProduct("BlueStacks", "BlueStacks_msi5"), null);
});

test("known-location candidates are bounded and deduplicated", () => {
  const both = knownLocationDirectories({
    ProgramFiles: "C:\\Program Files",
    "ProgramFiles(x86)": "C:\\Program Files (x86)",
  });
  assert.deepEqual(both, [
    { family: "bluestacks-5", directory: join("C:\\Program Files", "BlueStacks_nxt") },
    { family: "bluestacks-4", directory: join("C:\\Program Files", "BlueStacks") },
    { family: "bluestacks-4", directory: join("C:\\Program Files", "BlueStacks_bgp64") },
    { family: "msi-5", directory: join("C:\\Program Files", "BlueStacks_msi5") },
    { family: "msi-4", directory: join("C:\\Program Files", "BlueStacks_msi2") },
    { family: "msi-4", directory: join("C:\\Program Files", "BlueStacks_msi4") },
    { family: "bluestacks-5", directory: join("C:\\Program Files (x86)", "BlueStacks_nxt") },
    { family: "bluestacks-4", directory: join("C:\\Program Files (x86)", "BlueStacks") },
    { family: "bluestacks-4", directory: join("C:\\Program Files (x86)", "BlueStacks_bgp64") },
    { family: "msi-5", directory: join("C:\\Program Files (x86)", "BlueStacks_msi5") },
    { family: "msi-4", directory: join("C:\\Program Files (x86)", "BlueStacks_msi2") },
    { family: "msi-4", directory: join("C:\\Program Files (x86)", "BlueStacks_msi4") },
  ]);
  assert.equal(
    knownLocationDirectories({ ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files" })
      .length,
    6,
    "the same root is never probed twice",
  );
  assert.deepEqual(knownLocationDirectories({}), []);
});

test("the location probe reports a hint only when the product marker exists", () => {
  const marker = join("C:\\Program Files", "BlueStacks_nxt", "HD-Player.exe");
  const observations = probeKnownInstallLocations({
    env: { ProgramFiles: "C:\\Program Files" },
    fileExists: (path) => path === marker,
  });

  assert.deepEqual(observations, [
    {
      family: "bluestacks-5",
      source: "known-install-location",
      displayName: null,
      observedVersion: null,
      installPath: join("C:\\Program Files", "BlueStacks_nxt"),
      registryKey: null,
    },
  ]);
  assert.deepEqual(
    probeKnownInstallLocations({
      env: { ProgramFiles: "C:\\Program Files" },
      fileExists: () => false,
    }),
    [],
  );
});

test("the location probe covers real-world BlueStacks 4 and MSI App Player 4 installer directories", () => {
  const markers = new Set([
    join("C:\\Program Files", "BlueStacks_bgp64", "HD-Player.exe"),
    join("C:\\Program Files", "BlueStacks_msi2", "HD-Player.exe"),
  ]);
  const observations = probeKnownInstallLocations({
    env: { ProgramFiles: "C:\\Program Files" },
    fileExists: (path) => markers.has(path),
  });

  assert.deepEqual(
    observations.map((observation) => ({
      family: observation.family,
      installPath: observation.installPath,
    })),
    [
      { family: "bluestacks-4", installPath: join("C:\\Program Files", "BlueStacks_bgp64") },
      { family: "msi-4", installPath: join("C:\\Program Files", "BlueStacks_msi2") },
    ],
  );
});

test("the registry script is read-only and covers both registry views", () => {
  assert.equal(UNINSTALL_REGISTRY_SCRIPT.includes("WOW6432Node"), true);
  for (const forbidden of ["UninstallString", "Start-Process", "Remove-Item", "Set-Item", "New-Item"]) {
    assert.equal(UNINSTALL_REGISTRY_SCRIPT.includes(forbidden), false, `script must never contain ${forbidden}`);
  }
});

test("registry output parsing accepts PowerShell single-object collapses", () => {
  const outcome = parseRegistryQueryOutput(
    JSON.stringify({
      sources: { source: "registry-hklm-64", available: true, skipped: 2, detail: null },
      entries: {
        source: "registry-hklm-64",
        keyName: "BlueStacks_nxt",
        displayName: "BlueStacks 5",
        displayVersion: null,
        publisher: "BlueStack Systems, Inc.",
        installLocation: null,
      },
    }),
  );

  assert.equal(outcome.entries.length, 1);
  assert.equal(outcome.entries[0].displayVersion, null);
  assert.equal(outcome.entries[0].installLocation, null);
  assert.equal(outcome.sourceStatuses.length, 4, "missing views are filled in as unavailable");
  assert.equal(
    outcome.sourceStatuses.find((status) => status.source === "registry-hklm-32")?.available,
    false,
  );
  assert.equal(
    outcome.warnings.some((warning) => warning.code === "RAW_RECORD_INVALID"),
    true,
    "skipped keys are reported, not silently ignored",
  );
});

test("registry output parsing rejects malformed payloads without inventing data", () => {
  for (const stdout of ["", "not json", "[]", "42"]) {
    const outcome = parseRegistryQueryOutput(stdout);
    assert.equal(outcome.entries.length, 0);
    assert.equal(outcome.warnings[0]?.code, "RAW_RECORD_INVALID");
  }

  const outcome = parseRegistryQueryOutput(
    JSON.stringify({
      sources: ALL_STATUSES,
      entries: [
        { source: "registry-hklm-64", keyName: "x", displayName: "MSI App Player", displayVersion: "5.4.1.0" },
        { source: "registry-hklm-64", keyName: "y" },
        { source: "registry-future", displayName: "BlueStacks 5" },
      ],
    }),
  );
  assert.equal(outcome.entries.length, 1, "unusable entries are excluded");
  assert.equal(
    outcome.warnings.some((warning) => warning.message.includes("malformed")),
    true,
  );

  const displayNameOnly = parseRegistryQueryOutput(
    JSON.stringify({
      sources: ALL_STATUSES,
      entries: [{ keyName: "z", source: "registry-hkcu" }],
    }),
  );
  assert.equal(displayNameOnly.entries.length, 0);
  assert.equal(displayNameOnly.sourceStatuses.length, 4);
});

test("the registry reader reports failed PowerShell as unavailable sources, not as a negative result", async () => {
  const reader = createRegistryReader({
    run: async (): Promise<PowerShellResult> => ({
      ok: false,
      code: "PS_FAILED",
      message: "The inspection command failed.",
      stderr: "",
    }),
  });

  const outcome = await reader.readUninstallEntries({});
  assert.equal(outcome.entries.length, 0);
  assert.equal(outcome.sourceStatuses.length, 4);
  assert.equal(outcome.sourceStatuses.every((status) => !status.available), true);
});

test("the registry reader parses a successful run and preserves abort semantics", async () => {
  const stdout = JSON.stringify({ sources: ALL_STATUSES, entries: [] });
  const reader = createRegistryReader({ run: async () => ({ ok: true, stdout, durationMs: 5 }) });
  const outcome = await reader.readUninstallEntries({});
  assert.equal(outcome.entries.length, 0);
  assert.equal(outcome.sourceStatuses.every((status) => status.available), true);

  const abort = new Error("The scan was cancelled.");
  abort.name = "AbortError";
  const rolledBack = createRegistryReader({
    run: async (_script: string, _options: PowerShellRunOptions) => {
      throw abort;
    },
  });
  await assert.rejects(() => rolledBack.readUninstallEntries({}), (error: Error) => error.name === "AbortError");

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => createRegistryReader({ run: async () => ({ ok: true, stdout, durationMs: 1 }) }).readUninstallEntries({
      signal: controller.signal,
    }),
    (error: Error) => error.name === "AbortError",
  );
});

test("the discovery collector merges registry entries with bounded location hints", async () => {
  const registry: RegistryReader = {
    async readUninstallEntries() {
      return {
        entries: [
          {
            source: "registry-hklm-64",
            keyName: "BlueStacks_nxt",
            displayName: "BlueStacks 5",
            displayVersion: "5.4.70.1001",
            publisher: "BlueStack Systems, Inc.",
            installLocation: "C:\\Program Files\\BlueStacks_nxt",
          },
          {
            source: "registry-hkcu",
            keyName: "BlueStacks_msi5",
            displayName: "MSI App Player",
            displayVersion: "5.4.100.1054",
            publisher: "BlueStack Systems, Inc.",
            installLocation: "C:\\Program Files\\BlueStacks_msi5",
          },
          {
            source: "registry-hklm-64",
            keyName: "MSIAfterburner",
            displayName: "MSI Afterburner",
            displayVersion: "4.6.6.0",
            publisher: "Micro-Star International Co., Ltd.",
            installLocation: "C:\\Program Files (x86)\\MSI Afterburner",
          },
        ],
        sourceStatuses: ALL_STATUSES,
        warnings: [],
      };
    },
  };
  const marker = join("C:\\Program Files", "BlueStacks_nxt", "HD-Player.exe");
  const collector = createWindowsEmulatorDiscoveryCollector({
    registry,
    environment: {
      env: { ProgramFiles: "C:\\Program Files" },
      fileExists: (path) => path === marker,
    },
  });

  const discovery = await collector.discoverEmulators({});
  assert.equal(discovery.observations.length, 3, "unrelated MSI software is filtered out");
  assert.deepEqual(
    discovery.observations.map((observation) => observation.family),
    ["bluestacks-5", "msi-5", "bluestacks-5"],
  );
  assert.equal(discovery.observations[2].source, "known-install-location");
  assert.equal(discovery.sourceStatuses.length, 5);
  assert.equal(
    discovery.sourceStatuses.find((status) => status.source === "known-install-location")?.available,
    true,
  );
  assert.deepEqual(discovery.warnings, []);
});

test("a single unlocated registry entry inherits the vendor default directory as an inferred path", async () => {
  const registry: RegistryReader = {
    async readUninstallEntries() {
      return {
        entries: [
          {
            source: "registry-hklm-64",
            keyName: "BlueStacks_nxt",
            displayName: "BlueStacks",
            displayVersion: "5.22.0.1102",
            publisher: "now.gg, Inc.",
            installLocation: null,
          },
        ],
        sourceStatuses: ALL_STATUSES,
        warnings: [],
      };
    },
  };
  const collector = createWindowsEmulatorDiscoveryCollector({
    registry,
    environment: {
      env: { ProgramFiles: "C:\\Program Files" },
      fileExists: () => true,
    },
  });

  const discovery = await collector.discoverEmulators({});
  const blueStacks = discovery.observations.find(
    (observation) => observation.family === "bluestacks-5" && observation.source === "registry-hklm-64",
  );
  assert.ok(blueStacks);
  assert.equal(
    blueStacks.installPath,
    join("C:\\Program Files", "BlueStacks_nxt"),
    "the marker file locates the installation the registry left unlocated",
  );
  assert.equal(
    blueStacks.installPathInferred,
    true,
    "an inferred path is never presented as a registry value",
  );
  assert.equal(
    discovery.observations.some(
      (observation) => observation.family === "bluestacks-5" && observation.source === "known-install-location",
    ),
    false,
    "the located installation is not reported twice",
  );
  assert.equal(
    discovery.observations.some(
      (observation) => observation.family === "bluestacks-4" && observation.source === "known-install-location",
    ),
    true,
    "BlueStacks 4 has no registry entry, so its directory hint is kept",
  );
  assert.equal(
    discovery.observations.some(
      (observation) => observation.family === "msi-5" && observation.source === "known-install-location",
    ),
    true,
    "a family without registry evidence still gets its directory hint",
  );
  assert.equal(
    discovery.observations.some(
      (observation) => observation.family === "msi-4" && observation.source === "known-install-location",
    ),
    true,
    "the MSI App Player 4 major line gets its own directory hint",
  );
});

test("an unlocated registry entry prefers the default directory matching its uninstall key", async () => {
  const registry: RegistryReader = {
    async readUninstallEntries() {
      return {
        entries: [
          {
            source: "registry-hklm-64",
            keyName: "BlueStacks_bgp64",
            displayName: "BlueStacks (64-bit)",
            displayVersion: "4.150.7.4010",
            publisher: "BlueStack Systems, Inc.",
            installLocation: null,
          },
          {
            source: "registry-hklm-64",
            keyName: "BlueStacks_msi2",
            displayName: "MSI App Player",
            displayVersion: "4.80.5.1004",
            publisher: "BlueStack Systems, Inc.",
            installLocation: null,
          },
        ],
        sourceStatuses: ALL_STATUSES,
        warnings: [],
      };
    },
  };
  const collector = createWindowsEmulatorDiscoveryCollector({
    registry,
    environment: {
      env: { ProgramFiles: "C:\\Program Files" },
      fileExists: () => true,
    },
  });

  const discovery = await collector.discoverEmulators({});
  const blueStacks4 = discovery.observations.find(
    (observation) => observation.family === "bluestacks-4" && observation.source === "registry-hklm-64",
  );
  const msi4 = discovery.observations.find(
    (observation) => observation.family === "msi-4" && observation.source === "registry-hklm-64",
  );
  assert.ok(blueStacks4);
  assert.equal(blueStacks4.installPath, join("C:\\Program Files", "BlueStacks_bgp64"));
  assert.equal(blueStacks4.installPathInferred, true);
  assert.ok(msi4);
  assert.equal(msi4.installPath, join("C:\\Program Files", "BlueStacks_msi2"));
  assert.equal(msi4.installPathInferred, true);
});

test("an ambiguous family keeps no inferred path", async () => {
  const registry: RegistryReader = {
    async readUninstallEntries() {
      return {
        entries: [
          {
            source: "registry-hklm-64",
            keyName: "BlueStacks_nxt",
            displayName: "BlueStacks",
            displayVersion: "5.22.0.1102",
            publisher: "now.gg, Inc.",
            installLocation: null,
          },
          {
            source: "registry-hklm-32",
            keyName: "BlueStacks_nxt_2",
            displayName: "BlueStacks 5",
            displayVersion: "5.21.0.1102",
            publisher: "now.gg, Inc.",
            installLocation: null,
          },
        ],
        sourceStatuses: ALL_STATUSES,
        warnings: [],
      };
    },
  };
  const collector = createWindowsEmulatorDiscoveryCollector({
    registry,
    environment: {
      env: { ProgramFiles: "C:\\Program Files" },
      fileExists: () => true,
    },
  });

  const discovery = await collector.discoverEmulators({});
  for (const observation of discovery.observations) {
    if (observation.family !== "bluestacks-5") {
      continue;
    }
    assert.equal(observation.installPath, null, "two unlocated entries cannot share one directory");
    assert.equal(observation.installPathInferred, false);
  }
});

test("the discovery collector is abort-aware and never swallows abort errors", async () => {
  const abort = new Error("The scan was cancelled.");
  abort.name = "AbortError";
  const collector = createWindowsEmulatorDiscoveryCollector({
    registry: {
      async readUninstallEntries() {
        throw abort;
      },
    },
    environment: { env: {}, fileExists: () => false },
  });

  await assert.rejects(
    () => collector.discoverEmulators({}),
    (error: Error) => error.name === "AbortError",
  );

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => collector.discoverEmulators({ signal: controller.signal }),
    (error: Error) => error.name === "AbortError",
  );
});
