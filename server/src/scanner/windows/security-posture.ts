import type {
  ScanWarning,
  SecuritySourceName,
  SecuritySourceStatus,
} from "../contracts.ts";
import type {
  CollectionContext,
  RawSecurityInspection,
  RawSecurityObservation,
  RawSecuritySourceStatus,
  SecurityPostureCollector,
} from "../ports.ts";
import { WINDOWS_SCANNER_VERSION } from "./collector.ts";
import {
  createPowerShellRunner,
  type PowerShellResult,
  type PowerShellRunner,
} from "./powershell.ts";

export const SECURITY_QUERY_TIMEOUT_MS = 20000;

/**
 * Fixed, compile-time read-only script. It never imports a module, accepts
 * user input, changes a setting, or opens an excluded file.
 */
export const DEFENDER_STATUS_SCRIPT = `
$payload = [ordered]@{ available = $false; reason = $null; status = $null }
function Convert-Iso([object]$value) {
  if ($null -eq $value) { return $null }
  try { return ([datetime]$value).ToUniversalTime().ToString('o') } catch { return $null }
}
try {
  $s = Get-MpComputerStatus -ErrorAction Stop
  $payload.available = $true
  $payload.status = [ordered]@{
    amServiceEnabled = $s.AMServiceEnabled
    realTimeProtectionEnabled = $s.RealTimeProtectionEnabled
    antivirusEnabled = $s.AntivirusEnabled
    antispywareEnabled = $s.AntispywareEnabled
    isTamperProtected = $s.IsTamperProtected
    antivirusSignatureVersion = [string]$s.AntivirusSignatureVersion
    antivirusSignatureLastUpdated = Convert-Iso $s.AntivirusSignatureLastUpdated
    amEngineVersion = [string]$s.AMEngineVersion
    amProductVersion = [string]$s.AMProductVersion
  }
} catch {
  $payload.reason = [string]$_.Exception.Message
}
[pscustomobject]$payload | ConvertTo-Json -Compress -Depth 4
`.trim();

export const DEFENDER_PREFERENCES_SCRIPT = `
$payload = [ordered]@{ available = $false; reason = $null; exclusions = $null }
try {
  $p = Get-MpPreference -ErrorAction Stop
  $paths = @()
  $processes = @()
  $extensions = @()
  if ($null -ne $p.ExclusionPath) { $paths = @($p.ExclusionPath | ForEach-Object { [string]$_ }) }
  if ($null -ne $p.ExclusionProcess) { $processes = @($p.ExclusionProcess | ForEach-Object { [string]$_ }) }
  if ($null -ne $p.ExclusionExtension) { $extensions = @($p.ExclusionExtension | ForEach-Object { [string]$_ }) }
  $payload.available = $true
  $payload.exclusions = [ordered]@{ paths = $paths; processes = $processes; extensions = $extensions }
} catch {
  $payload.reason = [string]$_.Exception.Message
}
[pscustomobject]$payload | ConvertTo-Json -Compress -Depth 4
`.trim();

export const SECURITY_CENTER_SCRIPT = `
$payload = [ordered]@{ available = $false; reason = $null; products = @() }
try {
  $found = @(Get-CimInstance -Namespace 'root/SecurityCenter2' -ClassName AntivirusProduct -ErrorAction Stop)
  $products = @()
  foreach ($product in $found) {
    $products += [pscustomobject]@{
      displayName = [string]$product.displayName
      productState = $product.productState
    }
  }
  $payload.available = $true
  $payload.products = @($products)
} catch {
  $payload.reason = [string]$_.Exception.Message
}
[pscustomobject]$payload | ConvertTo-Json -Compress -Depth 4
`.trim();

type SourceParseResult = {
  sourceStatus: RawSecuritySourceStatus;
  observations: RawSecurityObservation[];
  warnings: ScanWarning[];
  limitations: string[];
};

const SOURCE_LABELS: Record<SecuritySourceName, string> = {
  "defender-status": "Microsoft Defender status",
  "defender-preferences": "Microsoft Defender exclusions",
  "security-center": "Windows Security Center antivirus products",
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

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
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

function asIsoTimestamp(value: unknown): string | null {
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

export function classifySecurityQueryFailure(message: string): SecuritySourceStatus {
  const text = message.toLowerCase();
  if (text.includes("access is denied") || text.includes("access denied") || text.includes("unauthorizedaccess")) {
    return "ACCESS_DENIED";
  }
  if (
    text.includes("not recognized") ||
    text.includes("not supported") ||
    text.includes("invalid namespace") ||
    text.includes("invalid class") ||
    text.includes("unable to find") ||
    text.includes("cannot find") ||
    text.includes("not found")
  ) {
    return "NOT_SUPPORTED";
  }
  return "FAILED";
}

function failureFromRunner(
  source: SecuritySourceName,
  result: Exclude<PowerShellResult, { ok: true }>,
): SourceParseResult {
  const label = SOURCE_LABELS[source];
  if (result.code === "PS_UNAVAILABLE") {
    return {
      sourceStatus: { source, status: "UNAVAILABLE", detail: result.message },
      observations: [],
      warnings: [
        warning("SECURITY_SOURCE_UNAVAILABLE", `${label} could not be queried because PowerShell is unavailable.`),
      ],
      limitations: [`${label} could not be queried on this machine.`],
    };
  }
  if (result.code === "PS_TIMEOUT") {
    return {
      sourceStatus: { source, status: "FAILED", detail: result.message },
      observations: [],
      warnings: [
        warning("SECURITY_SOURCE_UNAVAILABLE", `${label} did not finish within the ${SECURITY_QUERY_TIMEOUT_MS} ms bound.`),
      ],
      limitations: [`${label} timed out; no conclusion is drawn from the missing result.`],
    };
  }
  const status = classifySecurityQueryFailure(result.stderr);
  return {
    sourceStatus: {
      source,
      status,
      detail: result.message,
    },
    observations: [],
    warnings: [
      status === "ACCESS_DENIED"
        ? warning(
            "SECURITY_SOURCE_ACCESS_DENIED",
            `${label} could not be read with the current permissions.`,
          )
        : warning("SECURITY_SOURCE_UNAVAILABLE", `${label} could not be queried.`),
    ],
    limitations: [
      status === "ACCESS_DENIED"
        ? `${label} was denied by the operating system; this is not a negative protection result.`
        : `${label} could not be queried; this is not a negative protection result.`,
    ],
  };
}

function failureFromPayload(
  source: SecuritySourceName,
  reason: string | null,
): SourceParseResult {
  const label = SOURCE_LABELS[source];
  const status = classifySecurityQueryFailure(reason ?? "");
  const detail = reason ?? `${label} did not report a reason.`;
  return {
    sourceStatus: { source, status, detail },
    observations: [],
    warnings:
      status === "ACCESS_DENIED"
        ? [warning("SECURITY_SOURCE_ACCESS_DENIED", `${label} could not be read with the current permissions.`)]
        : status === "NOT_SUPPORTED"
          ? []
          : [warning("SECURITY_SOURCE_UNAVAILABLE", `${label} could not be queried.`)],
    limitations: [
      status === "NOT_SUPPORTED"
        ? `${label} is not supported by this Windows installation or edition.`
        : `${label} was unavailable; this is not a negative protection result.`,
    ],
  };
}

function invalidPayload(source: SecuritySourceName): SourceParseResult {
  return {
    sourceStatus: {
      source,
      status: "FAILED",
      detail: "The provider returned an unexpected payload.",
    },
    observations: [],
    warnings: [warning("SECURITY_QUERY_INVALID", `${SOURCE_LABELS[source]} returned an invalid payload.`)],
    limitations: [
      `${SOURCE_LABELS[source]} returned data that could not be parsed; no protection conclusion is drawn from it.`,
    ],
  };
}

function observed(
  category: RawSecurityObservation["category"],
  label: string,
  value: string | null,
  status: RawSecurityObservation["valueStatus"],
  source: SecuritySourceName,
  detail: string | null = null,
  limitations: string[] = [],
  completeness: RawSecurityObservation["completeness"] = "COMPLETE",
): RawSecurityObservation {
  return {
    category,
    label,
    value,
    valueStatus: status,
    source,
    completeness,
    detail,
    limitations,
  };
}

export function parseDefenderStatusOutput(stdout: string): SourceParseResult {
  const source: SecuritySourceName = "defender-status";
  const payload = parseJsonObject(stdout);
  if (payload === null) {
    return invalidPayload(source);
  }
  if (payload.available !== true) {
    return failureFromPayload(source, asStringOrNull(payload.reason, 300));
  }
  if (!isRecord(payload.status)) {
    return invalidPayload(source);
  }
  const status = payload.status;
  const observations: RawSecurityObservation[] = [];
  const limitations: string[] = [];

  const booleanFields: Array<{
    category: RawSecurityObservation["category"];
    label: string;
    key: string;
  }> = [
    { category: "DEFENDER_AVAILABILITY", label: "Defender service enabled", key: "amServiceEnabled" },
    { category: "DEFENDER_REAL_TIME_PROTECTION", label: "Real-time protection enabled", key: "realTimeProtectionEnabled" },
    { category: "DEFENDER_ANTIVIRUS_PROTECTION", label: "Antivirus protection enabled", key: "antivirusEnabled" },
    { category: "DEFENDER_ANTISPYWARE_PROTECTION", label: "Antispyware protection enabled", key: "antispywareEnabled" },
    { category: "DEFENDER_TAMPER_PROTECTION", label: "Tamper protection enabled", key: "isTamperProtected" },
  ];
  for (const field of booleanFields) {
    const value = asBoolean(status[field.key]);
    if (value === null) {
      observations.push(
        observed(
          field.category,
          field.label,
          null,
          "UNKNOWN",
          source,
          "Microsoft Defender did not return this field.",
          ["A missing status field is not evidence that protection is disabled."],
          "PARTIAL",
        ),
      );
      limitations.push(`${field.label.replace(" enabled", "")} status was not returned by the provider.`);
      continue;
    }
    observations.push(observed(field.category, field.label, value ? "true" : "false", "OBSERVED", source));
  }

  const signatureVersion = asStringOrNull(status.antivirusSignatureVersion, 120);
  observations.push(
    signatureVersion === null
      ? observed(
          "DEFENDER_SIGNATURE",
          "Antivirus signature version",
          null,
          "UNKNOWN",
          source,
          "Microsoft Defender did not return a signature version.",
          [],
          "PARTIAL",
        )
      : observed("DEFENDER_SIGNATURE", "Antivirus signature version", signatureVersion, "OBSERVED", source),
  );
  const signatureUpdated = asIsoTimestamp(status.antivirusSignatureLastUpdated);
  observations.push(
    signatureUpdated === null
      ? observed(
          "DEFENDER_SIGNATURE",
          "Antivirus signature last updated",
          null,
          "UNKNOWN",
          source,
          "Microsoft Defender did not return a usable signature timestamp.",
          [],
          "PARTIAL",
        )
      : observed(
          "DEFENDER_SIGNATURE",
          "Antivirus signature last updated",
          signatureUpdated,
          "OBSERVED",
          source,
        ),
  );

  const engine = asStringOrNull(status.amEngineVersion, 120);
  observations.push(
    engine === null
      ? observed(
          "DEFENDER_ENGINE",
          "Antivirus engine version",
          null,
          "UNKNOWN",
          source,
          "Microsoft Defender did not return an engine version.",
          [],
          "PARTIAL",
        )
      : observed("DEFENDER_ENGINE", "Antivirus engine version", engine, "OBSERVED", source),
  );
  const platform = asStringOrNull(status.amProductVersion, 120);
  observations.push(
    platform === null
      ? observed(
          "DEFENDER_PLATFORM",
          "Antivirus platform version",
          null,
          "UNKNOWN",
          source,
          "Microsoft Defender did not return a platform version.",
          [],
          "PARTIAL",
        )
      : observed("DEFENDER_PLATFORM", "Antivirus platform version", platform, "OBSERVED", source),
  );

  const usable = observations.some((observation) => observation.valueStatus === "OBSERVED");
  if (!usable) {
    limitations.push("Microsoft Defender returned no usable protection fields.");
  }
  limitations.push(
    "Defender status reflects the provider response at collection time; it does not prove overall system protection.",
  );
  return {
    sourceStatus: {
      source,
      status: "AVAILABLE",
      detail: usable ? null : "The provider returned no usable protection fields.",
    },
    observations,
    warnings:
      usable
        ? []
        : [warning("SECURITY_QUERY_INVALID", "Microsoft Defender returned no usable protection fields.")],
    limitations,
  };
}

export function parseDefenderPreferencesOutput(stdout: string): SourceParseResult {
  const source: SecuritySourceName = "defender-preferences";
  const payload = parseJsonObject(stdout);
  if (payload === null) {
    return invalidPayload(source);
  }
  if (payload.available !== true) {
    return failureFromPayload(source, asStringOrNull(payload.reason, 300));
  }
  if (!isRecord(payload.exclusions)) {
    return invalidPayload(source);
  }
  const groups: Array<{
    key: "paths" | "processes" | "extensions";
    label: string;
    kind: string;
  }> = [
    { key: "paths", label: "Excluded path", kind: "path" },
    { key: "processes", label: "Excluded process", kind: "process" },
    { key: "extensions", label: "Excluded file extension", kind: "extension" },
  ];
  const observations: RawSecurityObservation[] = [];
  const warnings: ScanWarning[] = [];
  let malformed = 0;
  let excludedCount = 0;
  for (const group of groups) {
    const rawValues = payload.exclusions[group.key];
    const values = toArray(rawValues);
    for (const rawValue of values) {
      const value = asStringOrNull(rawValue, 600);
      if (value === null) {
        malformed += 1;
        continue;
      }
      excludedCount += 1;
      observations.push(
        observed(
          "DEFENDER_EXCLUSION",
          group.label,
          value,
          "OBSERVED",
          source,
          `Defender exclusion type: ${group.kind}`,
          [],
          "COMPLETE",
        ),
      );
    }
  }
  if (malformed > 0) {
    warnings.push(
      warning(
        "SECURITY_QUERY_INVALID",
        `${malformed} Defender ${malformed === 1 ? "exclusion was" : "exclusions were"} incomplete and excluded.`,
      ),
    );
  }
  const limitations = [
    "Defender exclusions are read as configuration strings only; excluded files and directories are never opened, scanned or executed.",
    "An exclusion alone is not proof of malicious intent, cheating or tampering.",
  ];
  if (excludedCount === 0) {
    limitations.push(
      "Microsoft Defender reported an empty path, process and extension exclusion list for this query.",
    );
  }
  return {
    sourceStatus: { source, status: "AVAILABLE", detail: null },
    observations,
    warnings,
    limitations,
  };
}

export function parseSecurityCenterOutput(stdout: string): SourceParseResult {
  const source: SecuritySourceName = "security-center";
  const payload = parseJsonObject(stdout);
  if (payload === null) {
    return invalidPayload(source);
  }
  if (payload.available !== true) {
    return failureFromPayload(source, asStringOrNull(payload.reason, 300));
  }
  if (!Array.isArray(payload.products)) {
    return invalidPayload(source);
  }
  const observations: RawSecurityObservation[] = [];
  let malformed = 0;
  for (const rawProduct of payload.products) {
    if (!isRecord(rawProduct)) {
      malformed += 1;
      continue;
    }
    const name = asStringOrNull(rawProduct.displayName, 200);
    if (name === null) {
      malformed += 1;
      continue;
    }
    const stateValue = rawProduct.productState;
    const state =
      typeof stateValue === "number" && Number.isInteger(stateValue) && stateValue >= 0
        ? String(stateValue)
        : null;
    const isDefender = /(microsoft|windows)\s+defender/i.test(name);
    observations.push(
      observed(
        "ANTIVIRUS_PRODUCT",
        isDefender ? "Antivirus product (Microsoft Defender)" : "Antivirus product (other registered product)",
        name,
        "OBSERVED",
        source,
        state === null ? "The provider did not return a numeric product state." : `Windows Security Center providerState=${state}`,
        ["Provider state is reported by Windows and may lag the actual product state."],
        state === null ? "PARTIAL" : "COMPLETE",
      ),
    );
  }
  const warnings: ScanWarning[] = [];
  if (malformed > 0) {
    warnings.push(
      warning(
        "SECURITY_QUERY_INVALID",
        `${malformed} Security Center ${malformed === 1 ? "product entry was" : "product entries were"} malformed and excluded.`,
      ),
    );
  }
  const limitations = [
    "Windows Security Center product state is advisory and may lag the actual antivirus product.",
  ];
  if (observations.length === 0) {
    limitations.push(
      "Windows Security Center returned no antivirus products; this does not prove that no antivirus product is installed.",
    );
  }
  return {
    sourceStatus: { source, status: "AVAILABLE", detail: null },
    observations,
    warnings,
    limitations,
  };
}

function abortError(): Error {
  const abort = new Error("The scan was cancelled.");
  abort.name = "AbortError";
  return abort;
}

export type WindowsSecurityOptions = {
  runner?: PowerShellRunner;
  timeoutMs?: number;
};

/**
 * Read-only security posture collection through fixed PowerShell scripts.
 * Each provider is queried separately so one denied or unsupported source does
 * not erase the others. No script changes settings or reads excluded content.
 */
export function createWindowsSecurityPostureCollector(
  options: WindowsSecurityOptions = {},
): SecurityPostureCollector {
  const runner = options.runner ?? createPowerShellRunner();
  const timeoutMs = options.timeoutMs ?? SECURITY_QUERY_TIMEOUT_MS;
  return {
    provenance: "windows-native",
    scannerVersion: WINDOWS_SCANNER_VERSION,
    async inspectSecurity(context: CollectionContext): Promise<RawSecurityInspection> {
      if (context.signal?.aborted) {
        throw abortError();
      }
      const run = async (
        source: SecuritySourceName,
        script: string,
        parser: (stdout: string) => SourceParseResult,
      ): Promise<SourceParseResult> => {
        if (context.signal?.aborted) {
          throw abortError();
        }
        const result = await runner.run(script, { timeoutMs, signal: context.signal });
        if (context.signal?.aborted) {
          throw abortError();
        }
        return result.ok ? parser(result.stdout) : failureFromRunner(source, result);
      };

      const status = await run("defender-status", DEFENDER_STATUS_SCRIPT, parseDefenderStatusOutput);
      const preferences = await run(
        "defender-preferences",
        DEFENDER_PREFERENCES_SCRIPT,
        parseDefenderPreferencesOutput,
      );
      const securityCenter = await run(
        "security-center",
        SECURITY_CENTER_SCRIPT,
        parseSecurityCenterOutput,
      );
      const results = [status, preferences, securityCenter];
      return {
        observations: results.flatMap((result) => result.observations),
        sourceStatuses: results.map((result) => result.sourceStatus),
        warnings: results.flatMap((result) => result.warnings),
        limitations: results.flatMap((result) => result.limitations),
      };
    },
  };
}
