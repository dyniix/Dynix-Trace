import assert from "node:assert/strict";
import { test } from "node:test";
import type { PowerShellResult, PowerShellRunner } from "../src/scanner/windows/powershell.ts";
import {
  REGISTRY_STARTUP_SCRIPT,
  SCHEDULED_TASKS_SCRIPT,
  STARTUP_FOLDER_SCRIPT,
  createWindowsStartupPersistenceCollector,
} from "../src/scanner/windows/startup.ts";

function ok(payload: unknown): PowerShellResult {
  return { ok: true, stdout: JSON.stringify(payload), durationMs: 1 };
}

function failed(code: string, stderr = "failure"): PowerShellResult {
  return { ok: false, code: code as "PS_FAILED", message: stderr, stderr };
}

function runner(payloads: {
  registry?: PowerShellResult;
  folder?: PowerShellResult;
  tasks?: PowerShellResult;
}): PowerShellRunner {
  return {
    async run(script, options) {
      if (options.signal?.aborted) {
        const error = new Error("The scan was cancelled.");
        error.name = "AbortError";
        throw error;
      }
      if (script === REGISTRY_STARTUP_SCRIPT) return payloads.registry ?? ok({ sources: [], entries: [] });
      if (script === STARTUP_FOLDER_SCRIPT) return payloads.folder ?? ok({ sources: [], entries: [] });
      if (script === SCHEDULED_TASKS_SCRIPT) {
        return payloads.tasks ?? ok({ available: true, reason: null, truncated: false, entries: [] });
      }
      throw new Error("unexpected script");
    },
  };
}

const registryPayload = {
  sources: [
    { source: "registry-hkcu-run", status: "AVAILABLE", detail: null },
    { source: "registry-hkcu-runonce", status: "AVAILABLE", detail: null },
    { source: "registry-hklm-run", status: "AVAILABLE", detail: null },
    { source: "registry-hklm-runonce", status: "AVAILABLE", detail: null },
    { source: "registry-hklm-wow64-run", status: "AVAILABLE", detail: null },
    { source: "registry-hklm-wow64-runonce", status: "AVAILABLE", detail: null },
  ],
  entries: [
    {
      source: "registry-hkcu-run",
      category: "REGISTRY_RUN",
      entryType: "REGISTRY_VALUE",
      name: "DemoAgent",
      location: "HKCU Run",
      command: '"C:\\Tools\\agent.exe" --startup',
      sourceApi: "PowerShell/Registry",
    },
  ],
};

const folderPayload = {
  sources: [
    { source: "startup-folder-user", status: "AVAILABLE", detail: null },
    { source: "startup-folder-common", status: "AVAILABLE", detail: null },
  ],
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
      collectionStatus: "COLLECTED",
      fileSizeBytes: 1234,
      modifiedAt: "2025-12-01T10:00:00.000Z",
      sourceApi: "PowerShell/StartupFolder",
    },
  ],
};

const taskPayload = {
  available: true,
  reason: null,
  truncated: false,
  entries: [
    {
      source: "scheduled-tasks",
      category: "SCHEDULED_TASK",
      entryType: "TASK",
      name: "DemoTask",
      location: "\\Demo",
      command: "C:\\Tools\\scheduler.exe",
      executablePath: "C:\\Tools\\scheduler.exe",
      arguments: "--run",
      enabled: true,
      triggerSummary: "Logon",
      sourceApi: "PowerShell/Get-ScheduledTask",
    },
  ],
};

test("the Windows collector combines bounded registry, Startup-folder and task metadata", async () => {
  const collector = createWindowsStartupPersistenceCollector(
    runner({ registry: ok(registryPayload), folder: ok(folderPayload), tasks: ok(taskPayload) }),
  );
  const raw = await collector.inspectStartup({});
  assert.equal(raw.entries.length, 3);
  assert.equal(raw.sourceStatuses.length, 9);
  assert.deepEqual(
    raw.sourceStatuses.map((source) => source.status),
    Array(9).fill("AVAILABLE"),
  );
  assert.equal(raw.entries.find((entry) => entry.source === "registry-hkcu-run")?.name, "DemoAgent");
  assert.equal(raw.entries.find((entry) => entry.source === "startup-folder-user")?.entryType, "SHORTCUT");
  assert.equal(raw.entries.find((entry) => entry.source === "scheduled-tasks")?.enabled, true);
});

test("one provider failure is isolated and the other startup sources remain usable", async () => {
  const collector = createWindowsStartupPersistenceCollector(
    runner({
      registry: failed("PS_FAILED", "Access is denied."),
      folder: ok(folderPayload),
      tasks: failed("PS_TIMEOUT", "timed out"),
    }),
  );
  const raw = await collector.inspectStartup({});
  assert.equal(raw.entries.length, 1);
  assert.equal(
    raw.sourceStatuses
      .filter((source) => source.source.startsWith("registry-"))
      .every((source) => source.status === "ACCESS_DENIED"),
    true,
  );
  assert.equal(
    raw.sourceStatuses.find((source) => source.source === "scheduled-tasks")?.status,
    "FAILED",
  );
  assert.equal(
    raw.warnings.some((warning) => warning.code === "STARTUP_SOURCE_ACCESS_DENIED"),
    true,
  );
  assert.equal(raw.warnings.some((warning) => warning.code === "STARTUP_SOURCE_UNAVAILABLE"), true);
});

test("task metadata can be unavailable or access-denied without breaking the collector", async () => {
  for (const [reason, expected] of [
    ["Access is denied.", "ACCESS_DENIED"],
    ["The system cannot find the file specified.", "NOT_SUPPORTED"],
    ["The task service failed.", "FAILED"],
  ] as const) {
    const collector = createWindowsStartupPersistenceCollector(
      runner({
        registry: ok(registryPayload),
        folder: ok(folderPayload),
        tasks: ok({ available: false, reason, truncated: false, entries: [] }),
      }),
    );
    const raw = await collector.inspectStartup({});
    assert.equal(
      raw.sourceStatuses.find((source) => source.source === "scheduled-tasks")?.status,
      expected,
    );
  }
});

test("a capped task listing is reported explicitly", async () => {
  const collector = createWindowsStartupPersistenceCollector(
    runner({
      registry: ok(registryPayload),
      folder: ok(folderPayload),
      tasks: ok({ available: true, reason: null, truncated: true, entries: [] }),
    }),
  );
  const raw = await collector.inspectStartup({});
  assert.equal(raw.warnings.some((warning) => warning.code === "STARTUP_TASK_LIMIT"), true);
});

test("cancellation propagates instead of being converted into empty evidence", async () => {
  const collector = createWindowsStartupPersistenceCollector(
    runner({
      registry: failed("PS_FAILED", "ignored"),
      folder: failed("PS_FAILED", "ignored"),
      tasks: failed("PS_FAILED", "ignored"),
    }),
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => collector.inspectStartup({ signal: controller.signal }),
    (error: unknown) => error instanceof Error && error.name === "AbortError",
  );
});

test("all three fixed scripts are read-only and never launch collected data", () => {
  const forbidden = [
    /Set-ItemProperty/i,
    /New-ItemProperty/i,
    /Remove-ItemProperty/i,
    /New-Item\b/i,
    /Remove-Item\b/i,
    /Rename-Item\b/i,
    /Set-ScheduledTask/i,
    /New-ScheduledTask/i,
    /Register-ScheduledTask/i,
    /Unregister-ScheduledTask/i,
    /Start-ScheduledTask/i,
    /Stop-ScheduledTask/i,
    /Enable-ScheduledTask/i,
    /Disable-ScheduledTask/i,
    /Start-Process/i,
    /Invoke-Expression/i,
    /Invoke-Command/i,
    /Stop-Process/i,
    /Remove-Item\b/i,
  ];
  for (const script of [REGISTRY_STARTUP_SCRIPT, STARTUP_FOLDER_SCRIPT, SCHEDULED_TASKS_SCRIPT]) {
    for (const pattern of forbidden) {
      assert.doesNotMatch(script, pattern);
    }
    assert.match(script, /Get-/);
  }
  assert.match(REGISTRY_STARTUP_SCRIPT, /Get-ItemProperty/);
  assert.match(STARTUP_FOLDER_SCRIPT, /CreateShortcut/);
  assert.match(SCHEDULED_TASKS_SCRIPT, /Get-ScheduledTask/);
});
