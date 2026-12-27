import { EMULATOR_REGISTRY_SOURCES, type ScanWarning } from "../contracts.ts";
import type { CollectionContext, RawEmulatorSourceStatus } from "../ports.ts";
import { createPowerShellRunner, type PowerShellRunner } from "./powershell.ts";

export const REGISTRY_QUERY_TIMEOUT_MS = 20000;

/**
 * Fixed, compile-time PowerShell script that reads Windows uninstall
 * registry entries from the 64-bit HKLM view, the 32-bit HKLM view
 * (WOW6432Node), the current-user view and the current-user 32-bit view.
 *
 * Read-only and bounded: it only lists keys under the fixed Uninstall roots
 * and only reports entries whose display name or key name mentions a
 * BlueStacks-family or MSI-Player-family product, so unrelated applications
 * are never collected. Values derived from the registry are never executed;
 * they are only copied into the JSON output for structured parsing.
 */
export const UNINSTALL_REGISTRY_SCRIPT = `
$views = @(
  [pscustomobject]@{ source='registry-hklm-64'; root='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall' },
  [pscustomobject]@{ source='registry-hklm-32'; root='HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall' },
  [pscustomobject]@{ source='registry-hkcu'; root='HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall' },
  [pscustomobject]@{ source='registry-hkcu-32'; root='HKCU:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall' }
)
$sources = New-Object System.Collections.ArrayList
$entries = New-Object System.Collections.ArrayList
foreach ($view in $views) {
  $available = $false
  $skipped = 0
  $detail = $null
  try {
    if (Test-Path -LiteralPath $view.root) {
      $keys = @(Get-ChildItem -LiteralPath $view.root -ErrorAction Stop)
      $available = $true
      foreach ($key in $keys) {
        try {
          $props = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction Stop
          if ($null -eq $props.DisplayName -or [string]::IsNullOrWhiteSpace([string]$props.DisplayName)) { continue }
          $haystack = ([string]$props.DisplayName + ' ' + [string]$key.PSChildName)
          if (-not (($haystack -match '(?i)bluestacks') -or (($haystack -match '(?i)msi') -and (($haystack -match '(?i)player') -or ($haystack -match '(?i)msi[\\s_-]?[45]'))))) { continue }
          $version = $null; if ($null -ne $props.DisplayVersion) { $version = [string]$props.DisplayVersion }
          $publisher = $null; if ($null -ne $props.Publisher) { $publisher = [string]$props.Publisher }
          $location = $null; if ($null -ne $props.InstallLocation) { $location = [string]$props.InstallLocation }
          [void]$entries.Add([pscustomobject]@{
            source = $view.source
            keyName = [string]$key.PSChildName
            displayName = [string]$props.DisplayName
            displayVersion = $version
            publisher = $publisher
            installLocation = $location
          })
        } catch {
          $skipped += 1
        }
      }
    } else {
      $detail = 'the registry view is not present on this machine'
    }
  } catch {
    $available = $false
    $detail = 'the registry view could not be read'
  }
  [void]$sources.Add([pscustomobject]@{ source = $view.source; available = $available; skipped = $skipped; detail = $detail })
}
[pscustomobject]@{ sources = @($sources); entries = @($entries) } | ConvertTo-Json -Compress -Depth 4
`.trim();

export type RegistryUninstallEntry = {
  source: (typeof EMULATOR_REGISTRY_SOURCES)[number];
  keyName: string;
  displayName: string;
  displayVersion: string | null;
  publisher: string | null;
  installLocation: string | null;
};

export type RegistryReadOutcome = {
  entries: RegistryUninstallEntry[];
  sourceStatuses: RawEmulatorSourceStatus[];
  warnings: ScanWarning[];
};

/**
 * Read-only Windows registry boundary for uninstall metadata. Failures are
 * reported as unavailable sources instead of being treated as proof that no
 * emulator is installed.
 */
export interface RegistryReader {
  readUninstallEntries(context: CollectionContext): Promise<RegistryReadOutcome>;
}

function warning(code: ScanWarning["code"], message: string): ScanWarning {
  return { code, message, occurrences: 1 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  // PowerShell converts single-element collections to bare objects in some
  // conditions, so a single object is accepted where an array is expected.
  return value === undefined || value === null ? [] : [value];
}

function asStringOrNull(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function isRegistrySource(value: unknown): value is (typeof EMULATOR_REGISTRY_SOURCES)[number] {
  return (
    typeof value === "string" &&
    (EMULATOR_REGISTRY_SOURCES as readonly string[]).includes(value)
  );
}

export function parseRegistryQueryOutput(stdout: string): RegistryReadOutcome {
  const invalid = (message: string): RegistryReadOutcome => ({
    entries: [],
    sourceStatuses: [],
    warnings: [warning("RAW_RECORD_INVALID", message)],
  });

  const trimmed = stdout.trim();
  if (trimmed.length === 0) {
    return invalid("The Windows uninstall registry query returned no output.");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(trimmed);
  } catch {
    return invalid("The Windows uninstall registry query returned invalid JSON.");
  }
  if (!isRecord(payload)) {
    return invalid("The Windows uninstall registry query returned an unexpected payload.");
  }

  const warnings: ScanWarning[] = [];
  const sourceStatuses: RawEmulatorSourceStatus[] = [];
  for (const rawSource of toArray(payload.sources)) {
    if (!isRecord(rawSource) || !isRegistrySource(rawSource.source)) {
      continue;
    }
    const available = rawSource.available === true;
    const detail = asStringOrNull(rawSource.detail, 300);
    sourceStatuses.push({
      source: rawSource.source,
      available,
      detail: available ? detail : (detail ?? "the registry view could not be read"),
    });
    const skipped =
      typeof rawSource.skipped === "number" && Number.isInteger(rawSource.skipped) && rawSource.skipped > 0
        ? rawSource.skipped
        : 0;
    if (available && skipped > 0) {
      warnings.push(
        warning(
          "RAW_RECORD_INVALID",
          `${skipped} uninstall ${skipped === 1 ? "entry was" : "entries were"} unreadable in ${rawSource.source} and excluded.`,
        ),
      );
    }
  }
  for (const source of EMULATOR_REGISTRY_SOURCES) {
    if (!sourceStatuses.some((status) => status.source === source)) {
      sourceStatuses.push({
        source,
        available: false,
        detail: "the registry view status was not reported",
      });
    }
  }

  let malformed = 0;
  const entries: RegistryUninstallEntry[] = [];
  for (const rawEntry of toArray(payload.entries)) {
    if (!isRecord(rawEntry) || !isRegistrySource(rawEntry.source)) {
      malformed += 1;
      continue;
    }
    const displayName = asStringOrNull(rawEntry.displayName, 200);
    if (displayName === null) {
      malformed += 1;
      continue;
    }
    entries.push({
      source: rawEntry.source,
      keyName: asStringOrNull(rawEntry.keyName, 200) ?? "unknown",
      displayName,
      displayVersion: asStringOrNull(rawEntry.displayVersion, 120),
      publisher: asStringOrNull(rawEntry.publisher, 200),
      installLocation: asStringOrNull(rawEntry.installLocation, 600),
    });
  }
  if (malformed > 0) {
    warnings.push(
      warning(
        "RAW_RECORD_INVALID",
        `${malformed} uninstall ${malformed === 1 ? "entry was" : "entries were"} malformed and excluded.`,
      ),
    );
  }

  return { entries, sourceStatuses, warnings };
}

export function createRegistryReader(
  runner: PowerShellRunner = createPowerShellRunner(),
): RegistryReader {
  return {
    async readUninstallEntries(context) {
      if (context.signal?.aborted) {
        const abort = new Error("The scan was cancelled.");
        abort.name = "AbortError";
        throw abort;
      }
      const result = await runner.run(UNINSTALL_REGISTRY_SCRIPT, {
        timeoutMs: REGISTRY_QUERY_TIMEOUT_MS,
        signal: context.signal,
      });
      if (!result.ok) {
        // Every registry view is reported honestly unavailable; this is not
        // a negative detection result.
        return {
          entries: [],
          sourceStatuses: EMULATOR_REGISTRY_SOURCES.map((source) => ({
            source,
            available: false,
            detail: result.message,
          })),
          warnings: [],
        };
      }
      return parseRegistryQueryOutput(result.stdout);
    },
  };
}
