import type {
  ScanWarning,
  StartupSourceName,
  StartupSourceStatus,
} from "../contracts.ts";
import type {
  CollectionContext,
  RawStartupEntry,
  RawStartupInspection,
  RawStartupSourceStatus,
  StartupPersistenceCollector,
} from "../ports.ts";
import { WINDOWS_SCANNER_VERSION } from "./collector.ts";
import {
  createPowerShellRunner,
  type PowerShellResult,
  type PowerShellRunner,
} from "./powershell.ts";

export const STARTUP_QUERY_TIMEOUT_MS = 20000;

/**
 * Fixed, compile-time read-only registry script. It reads only six Run and
 * RunOnce keys, never writes, never recurses and never evaluates a value.
 */
export const REGISTRY_STARTUP_SCRIPT = `
$sources = @()
$entries = @()
$definitions = @(
  [pscustomobject]@{ source = 'registry-hkcu-run'; category = 'REGISTRY_RUN'; path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; label = 'HKCU Run' },
  [pscustomobject]@{ source = 'registry-hkcu-runonce'; category = 'REGISTRY_RUNONCE'; path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce'; label = 'HKCU RunOnce' },
  [pscustomobject]@{ source = 'registry-hklm-run'; category = 'REGISTRY_RUN'; path = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; label = 'HKLM Run' },
  [pscustomobject]@{ source = 'registry-hklm-runonce'; category = 'REGISTRY_RUNONCE'; path = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce'; label = 'HKLM RunOnce' },
  [pscustomobject]@{ source = 'registry-hklm-wow64-run'; category = 'REGISTRY_RUN'; path = 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'; label = 'HKLM WOW6432 Run' },
  [pscustomobject]@{ source = 'registry-hklm-wow64-runonce'; category = 'REGISTRY_RUNONCE'; path = 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\RunOnce'; label = 'HKLM WOW6432 RunOnce' }
)
$skip = @('PSPath','PSParentPath','PSChildName','PSDrive','PSProvider')
foreach ($definition in $definitions) {
  $status = 'AVAILABLE'
  $detail = $null
  try {
    if (-not (Test-Path -LiteralPath $definition.path)) {
      $detail = 'Key does not exist; no values were returned.'
    } else {
      $properties = Get-ItemProperty -LiteralPath $definition.path -ErrorAction Stop
      foreach ($property in $properties.PSObject.Properties) {
        if ($skip -contains $property.Name) { continue }
        $value = $null
        try { $value = [string]$property.Value } catch { $value = $null }
        $entries += [pscustomobject]@{
          source = $definition.source
          category = $definition.category
          entryType = 'REGISTRY_VALUE'
          name = [string]$property.Name
          location = $definition.label
          command = $value
          sourceApi = 'PowerShell/Registry'
        }
      }
    }
  } catch [System.UnauthorizedAccessException] {
    $status = 'ACCESS_DENIED'
    $detail = [string]$_.Exception.Message
  } catch [System.Security.SecurityException] {
    $status = 'ACCESS_DENIED'
    $detail = [string]$_.Exception.Message
  } catch {
    $message = [string]$_.Exception.Message
    if ($message -match 'denied|unauthorized') { $status = 'ACCESS_DENIED' } else { $status = 'FAILED' }
    $detail = $message
  }
  $sources += [pscustomobject]@{ source = $definition.source; status = $status; detail = $detail }
}
[pscustomobject]@{ sources = @($sources); entries = @($entries) } | ConvertTo-Json -Compress -Depth 5
`.trim();

/**
 * Fixed, compile-time script for the two documented Startup folders. It reads
 * direct child metadata and, only for .lnk files, shortcut target metadata via
 * WScript.Shell. It never launches a shortcut or follows its target.
 */
export const STARTUP_FOLDER_SCRIPT = `
$sources = @()
$entries = @()
$shell = $null
try { $shell = New-Object -ComObject WScript.Shell } catch { $shell = $null }
$definitions = @(
  [pscustomobject]@{ source = 'startup-folder-user'; label = 'Per-user Startup folder'; path = [Environment]::GetFolderPath('Startup') },
  [pscustomobject]@{ source = 'startup-folder-common'; label = 'Common Startup folder'; path = [Environment]::GetFolderPath('CommonStartup') }
)
foreach ($definition in $definitions) {
  $status = 'AVAILABLE'
  $detail = $null
  try {
    if ([string]::IsNullOrWhiteSpace([string]$definition.path)) {
      $status = 'UNAVAILABLE'
      $detail = 'Windows did not return a Startup folder path.'
    } elseif (-not (Test-Path -LiteralPath $definition.path)) {
      $detail = 'Startup folder does not exist.'
    } else {
      $items = @(Get-ChildItem -LiteralPath $definition.path -Force -File -ErrorAction Stop | Select-Object -First 201)
      if ($items.Count -gt 200) {
        $items = @($items | Select-Object -First 200)
        $detail = 'Startup folder listing was capped at 200 direct items.'
      }
      foreach ($item in $items) {
        if ($item.Name -ieq 'desktop.ini') { continue }
        $entryType = 'FILE'
        $collectionStatus = 'COLLECTED'
        $command = [string]$item.FullName
        $target = $null
        $arguments = $null
        $workingDirectory = $null
        $limitations = @()
        if ([System.IO.Path]::GetExtension($item.Name) -ieq '.lnk') {
          $entryType = 'SHORTCUT'
          if ($null -eq $shell) {
            $collectionStatus = 'PARTIAL'
            $limitations += 'Shortcut COM support was unavailable; target metadata could not be read.'
          } else {
            try {
              $shortcut = $shell.CreateShortcut($item.FullName)
              $target = [string]$shortcut.TargetPath
              $arguments = [string]$shortcut.Arguments
              $workingDirectory = [string]$shortcut.WorkingDirectory
              if ([string]::IsNullOrWhiteSpace($target)) {
                $collectionStatus = 'BROKEN'
                $command = $null
                $limitations += 'Shortcut target is empty or unreadable.'
              } else {
                $command = $target
                if (-not [string]::IsNullOrWhiteSpace($arguments)) { $command = $target + ' ' + $arguments }
              }
            } catch {
              $collectionStatus = 'BROKEN'
              $command = $null
              $limitations += 'Shortcut metadata could not be read; the target was not followed.'
            }
          }
        }
        $entries += [pscustomobject]@{
          source = $definition.source
          category = 'STARTUP_FOLDER'
          entryType = $entryType
          name = [string]$item.Name
          location = $definition.label
          command = $command
          executablePath = $target
          arguments = $arguments
          workingDirectory = $workingDirectory
          collectionStatus = $collectionStatus
          fileSizeBytes = [long]$item.Length
          modifiedAt = $item.LastWriteTimeUtc.ToString('o')
          sourceApi = 'PowerShell/StartupFolder'
          limitations = @($limitations)
        }
      }
    }
  } catch [System.UnauthorizedAccessException] {
    $status = 'ACCESS_DENIED'
    $detail = [string]$_.Exception.Message
  } catch [System.Security.SecurityException] {
    $status = 'ACCESS_DENIED'
    $detail = [string]$_.Exception.Message
  } catch {
    $message = [string]$_.Exception.Message
    if ($message -match 'denied|unauthorized') { $status = 'ACCESS_DENIED' } else { $status = 'FAILED' }
    $detail = $message
  }
  $sources += [pscustomobject]@{ source = $definition.source; status = $status; detail = $detail }
}
[pscustomobject]@{ sources = @($sources); entries = @($entries) } | ConvertTo-Json -Compress -Depth 5
`.trim();

/**
 * Bounded, read-only task metadata script. It considers only non-Windows
 * executable actions (Windows-owned actions are skipped), caps results at 100
 * and returns metadata rather than task definitions or XML.
 */
export const SCHEDULED_TASKS_SCRIPT = `
$payload = [ordered]@{ available = $false; reason = $null; truncated = $false; entries = @() }
function Convert-Iso([object]$value) {
  if ($null -eq $value) { return $null }
  try { return ([datetime]$value).ToUniversalTime().ToString('o') } catch { return $null }
}
try {
  $windowsRoot = (([string]$env:windir).TrimEnd('\\') + '\\').ToLowerInvariant()
  $tasks = @(Get-ScheduledTask -ErrorAction Stop)
  $entries = @()
  $truncated = $false
  foreach ($task in $tasks) {
    if ($null -eq $task) { continue }
    $enabled = ([string]$task.State -ne 'Disabled')
    $triggerNames = @()
    foreach ($trigger in @($task.Triggers)) {
      if ($null -eq $trigger) { continue }
      $className = [string]$trigger.CimClass.CimClassName
      if (-not [string]::IsNullOrWhiteSpace($className)) {
        $triggerNames += ($className -replace '^MSFT_Task', '' -replace 'Trigger$', '')
      }
    }
    $triggerSummary = (($triggerNames | Select-Object -Unique) -join ', ')
    foreach ($action in @($task.Actions)) {
      if ($null -eq $action) { continue }
      $execute = [string]$action.Execute
      if ([string]::IsNullOrWhiteSpace($execute)) { continue }
      $lower = $execute.ToLowerInvariant()
      if ($lower.StartsWith($windowsRoot)) { continue }
      $actionClass = [string]$action.CimClass.CimClassName
      $actionType = 'OTHER'
      if ($actionClass -match 'ExecAction$') { $actionType = 'EXEC' }
      elseif ($actionClass -match 'ComHandlerAction$') { $actionType = 'COM_HANDLER' }
      $entries += [pscustomobject]@{
        source = 'scheduled-tasks'
        category = 'SCHEDULED_TASK'
        entryType = 'TASK'
        name = [string]$task.TaskName
        location = [string]$task.TaskPath
        command = $execute
        executablePath = $execute
        arguments = [string]$action.Arguments
        workingDirectory = [string]$action.WorkingDirectory
        enabled = $enabled
        triggerSummary = $triggerSummary
        sourceApi = 'PowerShell/Get-ScheduledTask'
      }
      if ($entries.Count -ge 100) { $truncated = $true; break }
    }
    if ($truncated) { break }
  }
  $payload.available = $true
  $payload.truncated = $truncated
  $payload.entries = @($entries)
} catch {
  $payload.reason = [string]$_.Exception.Message
}
[pscustomobject]$payload | ConvertTo-Json -Compress -Depth 5
`.trim();

type SourceParseResult = {
  sourceStatuses: RawStartupSourceStatus[];
  entries: RawStartupEntry[];
  warnings: ScanWarning[];
  limitations: string[];
};

function warning(code: ScanWarning["code"], message: string): ScanWarning {
  return { code, message: message.slice(0, 300), occurrences: 1 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value === undefined || value === null ? [] : [value];
}

function asStringOrNull(value: unknown, maxLength = 1000): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asIso(value: unknown): string | null {
  const text = asStringOrNull(value, 80);
  if (text === null) {
    return null;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function parseJsonObject(stdout: string): Record<string, unknown> | null {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function classifyStartupQueryFailure(message: string): StartupSourceStatus {
  const text = message.toLowerCase();
  if (text.includes("access is denied") || text.includes("access denied") || text.includes("unauthorized")) {
    return "ACCESS_DENIED";
  }
  if (
    text.includes("not recognized") ||
    text.includes("not supported") ||
    text.includes("invalid namespace") ||
    text.includes("invalid class") ||
    text.includes("cannot find") ||
    text.includes("not found")
  ) {
    return "NOT_SUPPORTED";
  }
  return "FAILED";
}

const REGISTRY_SOURCES: readonly StartupSourceName[] = [
  "registry-hkcu-run",
  "registry-hkcu-runonce",
  "registry-hklm-run",
  "registry-hklm-runonce",
  "registry-hklm-wow64-run",
  "registry-hklm-wow64-runonce",
];
const FOLDER_SOURCES: readonly StartupSourceName[] = [
  "startup-folder-user",
  "startup-folder-common",
];

const SOURCE_LABELS: Record<StartupSourceName, string> = {
  "registry-hkcu-run": "current-user Run key",
  "registry-hkcu-runonce": "current-user RunOnce key",
  "registry-hklm-run": "machine-wide Run key",
  "registry-hklm-runonce": "machine-wide RunOnce key",
  "registry-hklm-wow64-run": "32-bit machine-wide Run key",
  "registry-hklm-wow64-runonce": "32-bit machine-wide RunOnce key",
  "startup-folder-user": "per-user Startup folder",
  "startup-folder-common": "common Startup folder",
  "scheduled-tasks": "Task Scheduler metadata",
};

function parseStatusEntry(value: unknown): RawStartupSourceStatus | null {
  if (!isRecord(value)) {
    return null;
  }
  const source = value.source;
  const status = value.status;
  if (typeof source !== "string" || !(source in SOURCE_LABELS)) {
    return null;
  }
  const allowed: readonly StartupSourceStatus[] = [
    "AVAILABLE",
    "UNAVAILABLE",
    "ACCESS_DENIED",
    "NOT_SUPPORTED",
    "NOT_CHECKED",
    "FAILED",
  ];
  if (typeof status !== "string" || !allowed.includes(status as StartupSourceStatus)) {
    return null;
  }
  return {
    source: source as StartupSourceName,
    status: status as StartupSourceStatus,
    detail: asStringOrNull(value.detail, 300),
  };
}

function parseRawEntry(value: unknown): RawStartupEntry | null {
  if (!isRecord(value)) {
    return null;
  }
  const source = value.source;
  const category = value.category;
  const entryType = value.entryType;
  if (typeof source !== "string" || !(source in SOURCE_LABELS)) {
    return null;
  }
  if (
    category !== "REGISTRY_RUN" &&
    category !== "REGISTRY_RUNONCE" &&
    category !== "STARTUP_FOLDER" &&
    category !== "SCHEDULED_TASK"
  ) {
    return null;
  }
  if (
    entryType !== "REGISTRY_VALUE" &&
    entryType !== "SHORTCUT" &&
    entryType !== "FILE" &&
    entryType !== "TASK"
  ) {
    return null;
  }
  const name = asStringOrNull(value.name, 260);
  if (name === null) {
    return null;
  }
  const location = asStringOrNull(value.location, 300);
  if (location === null) {
    return null;
  }
  return {
    source: source as StartupSourceName,
    category,
    entryType,
    name,
    location,
    command: asStringOrNull(value.command, 1000),
    executablePath: asStringOrNull(value.executablePath, 500),
    arguments: asStringOrNull(value.arguments, 600),
    workingDirectory: asStringOrNull(value.workingDirectory, 500),
    collectionStatus:
      value.collectionStatus === "COLLECTED" ||
      value.collectionStatus === "PARTIAL" ||
      value.collectionStatus === "UNREADABLE" ||
      value.collectionStatus === "BROKEN" ||
      value.collectionStatus === "CANCELLED"
        ? value.collectionStatus
        : undefined,
    enabled: asBoolean(value.enabled),
    triggerSummary: asStringOrNull(value.triggerSummary, 300),
    fileSizeBytes:
      typeof value.fileSizeBytes === "number" && Number.isFinite(value.fileSizeBytes)
        ? Math.max(0, Math.trunc(value.fileSizeBytes))
        : null,
    modifiedAt: asIso(value.modifiedAt),
    sourceApi: asStringOrNull(value.sourceApi, 80),
    limitations: toArray(value.limitations)
      .map((item) => asStringOrNull(item, 300))
      .filter((item): item is string => item !== null)
      .slice(0, 12),
  };
}

function parseSourceListPayload(
  payload: Record<string, unknown>,
  label: string,
): SourceParseResult | null {
  const rawSources = toArray(payload.sources);
  const statuses: RawStartupSourceStatus[] = [];
  for (const value of rawSources) {
    const parsed = parseStatusEntry(value);
    if (parsed !== null) {
      statuses.push(parsed);
    }
  }
  if (statuses.length === 0) {
    return null;
  }
  const entries: RawStartupEntry[] = [];
  let invalidEntries = 0;
  for (const value of toArray(payload.entries)) {
    const parsed = parseRawEntry(value);
    if (parsed === null) {
      invalidEntries += 1;
    } else {
      entries.push(parsed);
    }
  }
  const warnings: ScanWarning[] = [];
  if (invalidEntries > 0) {
    warnings.push(
      warning("STARTUP_QUERY_INVALID", `${label} returned ${invalidEntries} malformed startup entries that were not accepted.`),
    );
  }
  return {
    sourceStatuses: statuses,
    entries,
    warnings,
    limitations:
      statuses.some((source) => source.status !== "AVAILABLE")
        ? [`At least one ${label} source could not be read completely.`]
        : [],
  };
}

function failureFromRunner(
  sources: readonly StartupSourceName[],
  label: string,
  result: Exclude<PowerShellResult, { ok: true }>,
): SourceParseResult {
  const status: StartupSourceStatus =
    result.code === "PS_UNAVAILABLE"
      ? "UNAVAILABLE"
      : result.code === "PS_TIMEOUT"
        ? "FAILED"
        : classifyStartupQueryFailure(result.stderr);
  const detail =
    result.code === "PS_TIMEOUT"
      ? `${label} did not finish within the ${STARTUP_QUERY_TIMEOUT_MS} ms bound.`
      : result.message;
  return {
    sourceStatuses: sources.map((source) => ({ source, status, detail })),
    entries: [],
    warnings: [
      status === "ACCESS_DENIED"
        ? warning("STARTUP_SOURCE_ACCESS_DENIED", `${label} could not be read with the current permissions.`)
        : warning("STARTUP_SOURCE_UNAVAILABLE", `${label} could not be queried.`),
    ],
    limitations: [
      status === "ACCESS_DENIED"
        ? `${label} was denied by the operating system; this is not evidence that the source is empty.`
        : `${label} could not be queried; this is not evidence that no startup entries exist.`,
    ],
  };
}

function invalidPayload(
  sources: readonly StartupSourceName[],
  label: string,
): SourceParseResult {
  return {
    sourceStatuses: sources.map((source) => ({
      source,
      status: "FAILED",
      detail: "The provider returned an unexpected payload.",
    })),
    entries: [],
    warnings: [warning("STARTUP_QUERY_INVALID", `${label} returned an invalid payload.`)],
    limitations: [
      `${label} returned data that could not be parsed; no startup conclusion is drawn from it.`,
    ],
  };
}

function parseScheduledTasks(
  payload: Record<string, unknown>,
): SourceParseResult {
  if (payload.available !== true) {
    const reason = asStringOrNull(payload.reason, 300) ?? "Task Scheduler did not report a reason.";
    const status = classifyStartupQueryFailure(reason);
    return {
      sourceStatuses: [{ source: "scheduled-tasks", status, detail: reason }],
      entries: [],
      warnings:
        status === "ACCESS_DENIED"
          ? [warning("STARTUP_SOURCE_ACCESS_DENIED", "Task Scheduler metadata could not be read with the current permissions.")]
          : status === "NOT_SUPPORTED"
            ? []
            : [warning("STARTUP_SOURCE_UNAVAILABLE", "Task Scheduler metadata could not be queried.")],
      limitations: [
        status === "ACCESS_DENIED"
          ? "Task Scheduler metadata was denied; scheduled-task persistence may be missing from this evidence set."
          : "Task Scheduler metadata was unavailable; this is not evidence that no scheduled tasks exist.",
      ],
    };
  }
  const entries: RawStartupEntry[] = [];
  let invalid = 0;
  for (const value of toArray(payload.entries)) {
    const parsed = parseRawEntry(value);
    if (parsed === null) {
      invalid += 1;
    } else {
      entries.push(parsed);
    }
  }
  const warnings: ScanWarning[] = [];
  if (invalid > 0) {
    warnings.push(
      warning("STARTUP_QUERY_INVALID", `${invalid} Task Scheduler entries were malformed and were not accepted.`),
    );
  }
  if (payload.truncated === true) {
    warnings.push(
      warning("STARTUP_TASK_LIMIT", "Task Scheduler evidence was capped at 100 non-Windows executable actions."),
    );
  }
  return {
    sourceStatuses: [{ source: "scheduled-tasks", status: "AVAILABLE", detail: null }],
    entries,
    warnings,
    limitations: [
      "Task Scheduler inspection is deliberately bounded to non-Windows executable actions; Windows-owned actions and non-executable task actions are not collected.",
      "Scheduled tasks are metadata only: no task was run, enabled, disabled, created, modified or deleted.",
    ],
  };
}

function combine(results: readonly SourceParseResult[]): RawStartupInspection {
  return {
    entries: results.flatMap((result) => result.entries),
    sourceStatuses: results.flatMap((result) => result.sourceStatuses),
    warnings: results.flatMap((result) => result.warnings),
    limitations: results.flatMap((result) => result.limitations),
  };
}

export function createWindowsStartupPersistenceCollector(
  runner: PowerShellRunner = createPowerShellRunner(),
  timeoutMs: number = STARTUP_QUERY_TIMEOUT_MS,
): StartupPersistenceCollector {
  return {
    provenance: "windows-native",
    scannerVersion: WINDOWS_SCANNER_VERSION,
    async inspectStartup(context: CollectionContext): Promise<RawStartupInspection> {
      const results = await Promise.all([
        runner.run(REGISTRY_STARTUP_SCRIPT, { timeoutMs, signal: context.signal }).then(
          (result): SourceParseResult => {
            if (!result.ok) {
              return failureFromRunner(REGISTRY_SOURCES, "The Windows Run/RunOnce registry", result);
            }
            const payload = parseJsonObject(result.stdout);
            return (
              (payload === null ? null : parseSourceListPayload(payload, "Run/RunOnce registry")) ??
              invalidPayload(REGISTRY_SOURCES, "The Windows Run/RunOnce registry")
            );
          },
        ),
        runner.run(STARTUP_FOLDER_SCRIPT, { timeoutMs, signal: context.signal }).then(
          (result): SourceParseResult => {
            if (!result.ok) {
              return failureFromRunner(FOLDER_SOURCES, "The Windows Startup folders", result);
            }
            const payload = parseJsonObject(result.stdout);
            return (
              (payload === null ? null : parseSourceListPayload(payload, "Startup folders")) ??
              invalidPayload(FOLDER_SOURCES, "The Windows Startup folders")
            );
          },
        ),
        runner.run(SCHEDULED_TASKS_SCRIPT, { timeoutMs, signal: context.signal }).then(
          (result): SourceParseResult => {
            if (!result.ok) {
              return failureFromRunner(["scheduled-tasks"], "Task Scheduler metadata", result);
            }
            const payload = parseJsonObject(result.stdout);
            return payload === null
              ? invalidPayload(["scheduled-tasks"], "Task Scheduler metadata")
              : parseScheduledTasks(payload);
          },
        ),
      ]);
      return combine(results);
    },
  };
}
