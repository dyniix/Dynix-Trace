import assert from "node:assert/strict";
import { test } from "node:test";
import {
  STARTUP_SOURCE_NAMES,
  type StartupSourceName,
  type StartupSourceStatus,
} from "../src/scanner/contracts.ts";
import type { RawStartupEntry, RawStartupInspection } from "../src/scanner/ports.ts";
import {
  MAX_STARTUP_ENTRIES,
  normalizeStartupInspection,
  parseStartupCommand,
  redactStartupCommand,
} from "../src/scanner/startup-normalize.ts";

const SCAN_ID = "scan-startup-test";
const INSPECTED_AT = "2026-01-01T00:00:00.000Z";

function sourceStatuses(
  overrides: Partial<Record<StartupSourceName, StartupSourceStatus>> = {},
): RawStartupInspection["sourceStatuses"] {
  return STARTUP_SOURCE_NAMES.map((source) => ({
    source,
    status: overrides[source] ?? ("AVAILABLE" as const),
    detail: null,
  }));
}

function runEntry(overrides: Partial<RawStartupEntry> = {}): RawStartupEntry {
  return {
    source: "registry-hkcu-run",
    category: "REGISTRY_RUN",
    entryType: "REGISTRY_VALUE",
    name: "DemoAgent",
    location: "HKCU Run",
    command: '"C:\\Program Files\\Demo\\agent.exe" --startup',
    sourceApi: "PowerShell/Registry",
    ...overrides,
  };
}

function rawStartup(overrides: Partial<RawStartupInspection> = {}): RawStartupInspection {
  return {
    entries: [runEntry()],
    sourceStatuses: sourceStatuses(),
    warnings: [],
    limitations: [],
    ...overrides,
  };
}

function normalize(raw: RawStartupInspection = rawStartup()) {
  return normalizeStartupInspection(raw, {
    scanId: SCAN_ID,
    source: "mocked",
    platform: "win32",
    scannerVersion: "mock-0.0.0",
    inspectedAt: INSPECTED_AT,
    homePath: null,
  });
}

test("a checked machine with no startup entries is a completed empty result", () => {
  const result = normalize(rawStartup({ entries: [] }));
  assert.equal(result.inspection.status, "COMPLETED");
  assert.equal(result.inspection.entryCount, 0);
  assert.equal(result.entries.length, 0);
});

test("a valid Run entry keeps its source, category and parsed executable", () => {
  const result = normalize();
  assert.equal(result.inspection.status, "COMPLETED");
  assert.equal(result.entries.length, 1);
  const entry = result.entries[0]!;
  assert.equal(entry.source, "registry-hkcu-run");
  assert.equal(entry.category, "REGISTRY_RUN");
  assert.equal(entry.executablePath, "C:\\Program Files\\Demo\\agent.exe");
  assert.equal(entry.arguments, "--startup");
  assert.equal(entry.parseStatus, "PARSED");
  assert.equal(entry.targetScope, "LOCAL_ABSOLUTE");
  assert.equal(entry.collectionStatus, "COLLECTED");
});

test("RunOnce entries remain distinct from Run entries", () => {
  const result = normalize(
    rawStartup({
      entries: [
        runEntry({ source: "registry-hkcu-runonce", category: "REGISTRY_RUNONCE", name: "Once" }),
      ],
    }),
  );
  assert.equal(result.entries[0]?.category, "REGISTRY_RUNONCE");
  assert.equal(result.entries[0]?.source, "registry-hkcu-runonce");
});

test("current-user and machine-wide sources retain attribution", () => {
  const result = normalize(
    rawStartup({
      entries: [
        runEntry({ source: "registry-hkcu-run", name: "UserEntry" }),
        runEntry({ source: "registry-hklm-run", name: "MachineEntry" }),
        runEntry({ source: "registry-hklm-wow64-run", name: "WowEntry" }),
      ],
    }),
  );
  assert.deepEqual(
    result.entries.map((entry) => [entry.name, entry.source]),
    [
      ["UserEntry", "registry-hkcu-run"],
      ["MachineEntry", "registry-hklm-run"],
      ["WowEntry", "registry-hklm-wow64-run"],
    ],
  );
});

test("an unsupported source is preserved and makes the result partial", () => {
  const result = normalize(
    rawStartup({
      sourceStatuses: sourceStatuses({ "registry-hklm-wow64-runonce": "NOT_SUPPORTED" }),
    }),
  );
  assert.equal(result.inspection.status, "PARTIAL");
  assert.equal(
    result.inspection.sources.find((source) => source.source === "registry-hklm-wow64-runonce")
      ?.status,
    "NOT_SUPPORTED",
  );
});

test("an access-denied source is preserved with an explicit warning", () => {
  const result = normalize(
    rawStartup({
      sourceStatuses: sourceStatuses({ "registry-hklm-run": "ACCESS_DENIED" }),
      warnings: [
        {
          code: "STARTUP_SOURCE_ACCESS_DENIED",
          message: "The machine-wide Run key could not be read.",
          occurrences: 1,
        },
      ],
    }),
  );
  assert.equal(result.inspection.status, "PARTIAL");
  assert.equal(
    result.inspection.sources.find((source) => source.source === "registry-hklm-run")?.status,
    "ACCESS_DENIED",
  );
  assert.equal(
    result.inspection.warnings.some((warning) => warning.code === "STARTUP_SOURCE_ACCESS_DENIED"),
    true,
  );
});

test("a malformed registry value is preserved as unresolved, not silently dropped", () => {
  const result = normalize(
    rawStartup({
      entries: [
        runEntry({
          name: "BrokenValue",
          command: null,
          executablePath: null,
          arguments: null,
        }),
      ],
    }),
  );
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0]?.collectionStatus, "UNREADABLE");
  assert.equal(result.entries[0]?.parseStatus, "UNRESOLVED");
  assert.equal(result.entries[0]?.executablePath, null);
  assert.equal(
    result.inspection.warnings.some((warning) => warning.code === "STARTUP_PARSE_UNRESOLVED"),
    true,
  );
});

test("a quoted executable path with spaces is parsed conservatively", () => {
  const parsed = parseStartupCommand(
    '"C:\\Program Files\\Demo Tools\\agent.exe" --mode "quiet mode"',
    null,
    null,
    null,
    null,
  );
  assert.equal(parsed.executablePath, "C:\\Program Files\\Demo Tools\\agent.exe");
  assert.equal(parsed.arguments, '--mode "quiet mode"');
  assert.equal(parsed.parseStatus, "PARSED");
});

test("an unquoted path with spaces is unresolved rather than guessed", () => {
  const parsed = parseStartupCommand(
    "C:\\Program Files\\Demo Tools\\agent.exe --mode quiet",
    null,
    null,
    null,
    null,
  );
  assert.equal(parsed.executablePath, null);
  assert.equal(parsed.parseStatus, "UNRESOLVED");
  assert.match(parsed.command ?? "", /Program Files/);
});

test("an unquoted path without spaces and its arguments are preserved", () => {
  const parsed = parseStartupCommand(
    "C:\\Tools\\agent.exe --profile default",
    null,
    null,
    null,
    null,
  );
  assert.equal(parsed.executablePath, "C:\\Tools\\agent.exe");
  assert.equal(parsed.arguments, "--profile default");
  assert.equal(parsed.parseStatus, "PARSED");
});

test("environment-variable references are retained without expansion", () => {
  const parsed = parseStartupCommand(
    "%ProgramFiles%\\Demo\\agent.exe --startup",
    null,
    null,
    null,
    null,
  );
  assert.equal(parsed.executablePath, "%ProgramFiles%\\Demo\\agent.exe");
  assert.equal(parsed.targetScope, "LOCAL_ABSOLUTE");
  assert.equal(parsed.parseStatus, "PARSED");
  assert.equal(parsed.command, "%ProgramFiles%\\Demo\\agent.exe --startup");
});

test("credential-like arguments are redacted before persistence", () => {
  const parsed = parseStartupCommand(
    '"C:\\Tools\\agent.exe" --token=abc123 --password "hunter2" --name visible',
    null,
    null,
    null,
    null,
  );
  assert.equal(parsed.redacted, true);
  assert.doesNotMatch(parsed.command ?? "", /abc123|hunter2/);
  assert.match(parsed.arguments ?? "", /\[REDACTED\]/);
  assert.match(parsed.arguments ?? "", /visible/);
  assert.equal(
    redactStartupCommand("Authorization: Bearer abc.def").value,
    "Authorization: [REDACTED]",
  );
  assert.equal(
    redactStartupCommand("https://user:pass@example.test/path").value,
    "https://[REDACTED]@example.test/path",
  );
});

test("a collected Startup-folder shortcut keeps file metadata and its target", () => {
  const result = normalize(
    rawStartup({
      entries: [
        {
          source: "startup-folder-user",
          category: "STARTUP_FOLDER",
          entryType: "SHORTCUT",
          name: "Demo.lnk",
          location: "Per-user Startup folder",
          command: '"C:\\Tools\\demo.exe" --background',
          executablePath: "C:\\Tools\\demo.exe",
          arguments: "--background",
          fileSizeBytes: 1234,
          modifiedAt: "2025-12-01T10:00:00.000Z",
          sourceApi: "PowerShell/StartupFolder",
        },
      ],
    }),
  );
  const entry = result.entries[0]!;
  assert.equal(entry.entryType, "SHORTCUT");
  assert.equal(entry.fileSizeBytes, 1234);
  assert.equal(entry.modifiedAt, "2025-12-01T10:00:00.000Z");
  assert.equal(entry.executablePath, "C:\\Tools\\demo.exe");
});

test("a broken shortcut is marked broken with an explicit warning", () => {
  const result = normalize(
    rawStartup({
      entries: [
        {
          source: "startup-folder-user",
          category: "STARTUP_FOLDER",
          entryType: "SHORTCUT",
          name: "Broken.lnk",
          location: "Per-user Startup folder",
          command: null,
          collectionStatus: "BROKEN",
          limitations: ["Shortcut target is empty or unreadable."],
        },
      ],
    }),
  );
  assert.equal(result.entries[0]?.collectionStatus, "BROKEN");
  assert.equal(
    result.inspection.warnings.some((warning) => warning.code === "STARTUP_SHORTCUT_BROKEN"),
    true,
  );
});

test("a shortcut target outside the approved local scope is not followed", () => {
  const result = normalize(
    rawStartup({
      entries: [
        {
          source: "startup-folder-user",
          category: "STARTUP_FOLDER",
          entryType: "SHORTCUT",
          name: "Remote.lnk",
          location: "Per-user Startup folder",
          command: "\\\\server\\share\\agent.exe",
          executablePath: "\\\\server\\share\\agent.exe",
        },
      ],
    }),
  );
  const entry = result.entries[0]!;
  assert.equal(entry.targetScope, "OUTSIDE_SCOPE");
  assert.equal(entry.parseStatus, "UNSAFE");
  assert.equal(entry.executablePath, null);
  assert.match(entry.limitations.join(" "), /not followed/);
});

test("malformed paths and traversal attempts cannot produce a usable target", () => {
  for (const command of [
    "..\\..\\Windows\\agent.exe",
    "C:\\Tools\\..\\Windows\\agent.exe",
    "\\\\?\\C:\\Tools\\agent.exe",
    "C:\\Tools\\agent.exe\u0000 --hidden",
  ]) {
    const parsed = parseStartupCommand(command, null, null, null, null);
    assert.equal(parsed.executablePath, null, command);
    assert.equal(parsed.targetScope, "OUTSIDE_SCOPE", command);
    assert.equal(parsed.parseStatus, "UNSAFE", command);
  }
});

test("duplicate startup evidence is normalized to one stable entry", () => {
  const first = runEntry();
  const second = runEntry();
  const result = normalize(rawStartup({ entries: [first, second] }));
  assert.equal(result.entries.length, 1);
  assert.match(result.inspection.limitations.join(" "), /duplicate startup entry/i);

  const a = normalize(rawStartup({ entries: [runEntry({ name: "A" }), runEntry({ name: "B" })] }));
  const b = normalize(rawStartup({ entries: [runEntry({ name: "B" }), runEntry({ name: "A" })] }));
  assert.deepEqual(
    a.entries.map((entry) => [entry.name, entry.entryId]).sort(),
    b.entries.map((entry) => [entry.name, entry.entryId]).sort(),
  );
});

test("startup evidence is capped and the omitted count is warned", () => {
  const entries = Array.from({ length: MAX_STARTUP_ENTRIES + 3 }, (_, index) =>
    runEntry({ name: `Entry${index}`, command: `C:\\Tools\\agent${index}.exe` }),
  );
  const result = normalize(rawStartup({ entries }));
  assert.equal(result.entries.length, MAX_STARTUP_ENTRIES);
  assert.equal(result.inspection.status, "PARTIAL");
  assert.equal(
    result.inspection.warnings.some((warning) => warning.code === "STARTUP_ENTRY_LIMIT"),
    true,
  );
  assert.match(result.inspection.limitations.join(" "), /coverage is bounded/i);
  assert.doesNotMatch(result.inspection.limitations.join(" "), /inaccessible or unchecked/i);
});

test("personal profile paths are redacted in startup evidence", () => {
  const result = normalizeStartupInspection(
    rawStartup({
      entries: [
        runEntry({
          command: '"C:\\Users\\Alice\\AppData\\Local\\Demo\\agent.exe"',
          executablePath: "C:\\Users\\Alice\\AppData\\Local\\Demo\\agent.exe",
        }),
      ],
    }),
    {
      scanId: SCAN_ID,
      source: "mocked",
      platform: "win32",
      scannerVersion: "mock-0.0.0",
      inspectedAt: INSPECTED_AT,
      homePath: "C:\\Users\\Alice",
    },
  );
  assert.doesNotMatch(result.entries[0]?.command ?? "", /Alice/);
  assert.match(result.entries[0]?.executablePath ?? "", /%USERPROFILE%/);
});
