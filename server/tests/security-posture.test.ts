import assert from "node:assert/strict";
import { test } from "node:test";
import { detectScannerCapabilities } from "../src/scanner/capabilities.ts";
import {
  normalizeSecurityInspection,
  redactPersonalPath,
  type NormalizeSecurityOptions,
} from "../src/scanner/security-normalize.ts";
import type { RawSecurityInspection } from "../src/scanner/ports.ts";
import type { PowerShellResult, PowerShellRunner } from "../src/scanner/windows/powershell.ts";
import {
  createWindowsSecurityPostureCollector,
  DEFENDER_PREFERENCES_SCRIPT,
  DEFENDER_STATUS_SCRIPT,
  parseDefenderPreferencesOutput,
  parseDefenderStatusOutput,
  parseSecurityCenterOutput,
  SECURITY_CENTER_SCRIPT,
} from "../src/scanner/windows/security-posture.ts";

const INSPECTED_AT = "2026-10-20T10:00:00.000Z";

function statusOutput(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    available: true,
    status: {
      amServiceEnabled: true,
      realTimeProtectionEnabled: true,
      antivirusEnabled: true,
      antispywareEnabled: true,
      isTamperProtected: false,
      antivirusSignatureVersion: "1.411.222.0",
      antivirusSignatureLastUpdated: "2026-10-19T08:00:00.000Z",
      amEngineVersion: "1.1.24090.11",
      amProductVersion: "4.18.24090.11",
      ...overrides,
    },
  });
}

function preferencesOutput(
  paths: unknown[] = [],
  processes: unknown[] = [],
  extensions: unknown[] = [],
): string {
  return JSON.stringify({
    available: true,
    exclusions: { paths, processes, extensions },
  });
}

function securityCenterOutput(products: unknown[] = []): string {
  return JSON.stringify({ available: true, products });
}

function normalize(
  inspection: RawSecurityInspection,
  overrides: Partial<NormalizeSecurityOptions> = {},
) {
  return normalizeSecurityInspection(inspection, {
    scanId: "scan-security-1",
    source: "mocked",
    platform: "win32",
    scannerVersion: "mock-0.0.0",
    inspectedAt: INSPECTED_AT,
    homePath: "C:\\Users\\SampleUser",
    ...overrides,
  });
}

function allAvailable(
  results: ReturnType<typeof parseDefenderStatusOutput>[],
): RawSecurityInspection {
  return {
    observations: results.flatMap((result) => result.observations),
    sourceStatuses: results.map((result) => result.sourceStatus),
    warnings: results.flatMap((result) => result.warnings),
    limitations: results.flatMap((result) => result.limitations),
  };
}

function parseAll(
  status = statusOutput(),
  preferences = preferencesOutput(),
  securityCenter = securityCenterOutput(),
) {
  return [
    parseDefenderStatusOutput(status),
    parseDefenderPreferencesOutput(preferences),
    parseSecurityCenterOutput(securityCenter),
  ] as const;
}

function scriptedRunner(results: {
  status: PowerShellResult;
  preferences: PowerShellResult;
  securityCenter: PowerShellResult;
}): PowerShellRunner {
  return {
    async run(script, options) {
      if (options.signal?.aborted) {
        const abort = new Error("The scan was cancelled.");
        abort.name = "AbortError";
        throw abort;
      }
      if (script === DEFENDER_STATUS_SCRIPT) return results.status;
      if (script === DEFENDER_PREFERENCES_SCRIPT) return results.preferences;
      if (script === SECURITY_CENTER_SCRIPT) return results.securityCenter;
      throw new Error("unexpected script");
    },
  };
}

const ok = (stdout: string): PowerShellResult => ({ ok: true, stdout, durationMs: 5 });

test("Defender status is collected and normalized without inventing fields", () => {
  const [status, preferences, center] = parseAll();
  assert.equal(status.sourceStatus.status, "AVAILABLE");
  const realTime = status.observations.find(
    (observation) => observation.category === "DEFENDER_REAL_TIME_PROTECTION",
  );
  assert.equal(realTime?.value, "true");
  assert.equal(realTime?.valueStatus, "OBSERVED");

  const normalized = normalize(allAvailable([status, preferences, center]));
  assert.equal(normalized.posture.status, "COMPLETED");
  assert.equal(normalized.posture.source, "mocked");
  assert.equal(normalized.posture.observationsCount, normalized.observations.length);
  assert.equal(
    normalized.observations.some(
      (observation) =>
        observation.category === "DEFENDER_SIGNATURE" &&
        observation.value === "1.411.222.0",
    ),
    true,
  );
  assert.equal(normalized.posture.exclusionCount, 0);
});

test("Defender unavailable is reported as unsupported, never as disabled", () => {
  const status = parseDefenderStatusOutput(
    JSON.stringify({
      available: false,
      reason: "The term 'Get-MpComputerStatus' is not recognized as the name of a cmdlet.",
    }),
  );
  assert.equal(status.sourceStatus.status, "NOT_SUPPORTED");
  assert.equal(status.observations.length, 0);
  const normalized = normalize(
    allAvailable([
      status,
      parseDefenderPreferencesOutput(
        JSON.stringify({ available: false, reason: "The term 'Get-MpPreference' is not recognized." }),
      ),
      parseSecurityCenterOutput(
        JSON.stringify({ available: false, reason: "Invalid namespace" }),
      ),
    ]),
  );
  assert.equal(normalized.posture.status, "UNAVAILABLE");
  assert.equal(
    normalized.observations.some((observation) => observation.value === "false"),
    false,
  );
  assert.equal(
    normalized.posture.limitations.some((limitation) =>
      limitation.includes("not evidence that Microsoft Defender"),
    ),
    true,
  );
});

test("an alternative antivirus product is preserved as an observed product", () => {
  const center = parseSecurityCenterOutput(
    securityCenterOutput([
      { displayName: "CrowdStrike Falcon", productState: 397568 },
      { displayName: "Microsoft Defender Antivirus", productState: 393472 },
    ]),
  );
  assert.equal(center.sourceStatus.status, "AVAILABLE");
  const products = center.observations.filter(
    (observation) => observation.category === "ANTIVIRUS_PRODUCT",
  );
  assert.equal(products.length, 2);
  assert.equal(products[0]?.value, "CrowdStrike Falcon");
  assert.match(products[0]?.label ?? "", /other registered product/);
  assert.match(products[1]?.label ?? "", /Microsoft Defender/);
  assert.match(products[0]?.detail ?? "", /providerState=397568/);
});

test("a missing real-time protection field stays unknown, not disabled", () => {
  const payload = JSON.parse(statusOutput()) as { status: Record<string, unknown> };
  delete payload.status.realTimeProtectionEnabled;
  const status = parseDefenderStatusOutput(JSON.stringify(payload));
  const realTime = status.observations.find(
    (observation) => observation.category === "DEFENDER_REAL_TIME_PROTECTION",
  );
  assert.equal(realTime?.value, null);
  assert.equal(realTime?.valueStatus, "UNKNOWN");
  assert.equal(realTime?.completeness, "PARTIAL");
  assert.equal(status.sourceStatus.status, "AVAILABLE");
});

test("Defender exclusions are collected as untrusted metadata", () => {
  const preferences = parseDefenderPreferencesOutput(
    preferencesOutput(
      ["C:\\Tools"],
      ["C:\\Tools\\helper.exe"],
      [".test"],
    ),
  );
  assert.equal(preferences.sourceStatus.status, "AVAILABLE");
  assert.equal(preferences.observations.length, 3);
  assert.deepEqual(
    preferences.observations.map((observation) => observation.detail),
    [
      "Defender exclusion type: path",
      "Defender exclusion type: process",
      "Defender exclusion type: extension",
    ],
  );
  const normalized = normalize(
    allAvailable([parseDefenderStatusOutput(statusOutput()), preferences, parseSecurityCenterOutput(securityCenterOutput())]),
  );
  assert.equal(normalized.posture.exclusionCount, 3);
  assert.equal(
    normalized.posture.limitations.some((limitation) =>
      limitation.includes("not proof of malicious intent"),
    ),
    true,
  );
});

test("an empty exclusion list is an honest empty result", () => {
  const preferences = parseDefenderPreferencesOutput(preferencesOutput());
  assert.equal(preferences.observations.length, 0);
  assert.equal(preferences.sourceStatus.status, "AVAILABLE");
  assert.equal(
    preferences.limitations.some((limitation) => limitation.includes("empty")),
    true,
  );
});

test("an access-denied exclusion query is not an empty successful result", () => {
  const preferences = parseDefenderPreferencesOutput(
    JSON.stringify({ available: false, reason: "Access is denied." }),
  );
  assert.equal(preferences.sourceStatus.status, "ACCESS_DENIED");
  assert.equal(
    preferences.warnings[0]?.code,
    "SECURITY_SOURCE_ACCESS_DENIED",
  );
  assert.equal(preferences.observations.length, 0);
});

test("unsupported Windows environments are reported honestly by capabilities", async () => {
  const capabilities = await detectScannerCapabilities({ platform: "linux" });
  assert.equal(capabilities.features.securityPosture.available, false);
  assert.match(capabilities.features.securityPosture.reason ?? "", /not available/i);
});

test("a malformed provider response fails that source without inventing values", () => {
  const status = parseDefenderStatusOutput("{not json");
  assert.equal(status.sourceStatus.status, "FAILED");
  assert.equal(status.observations.length, 0);
  assert.equal(status.warnings[0]?.code, "SECURITY_QUERY_INVALID");
});

test("a timed-out query is contained and leaves no protection conclusion", async () => {
  const collector = createWindowsSecurityPostureCollector({
    runner: scriptedRunner({
      status: { ok: false, code: "PS_TIMEOUT", message: "timed out", stderr: "" },
      preferences: { ok: false, code: "PS_TIMEOUT", message: "timed out", stderr: "" },
      securityCenter: { ok: false, code: "PS_TIMEOUT", message: "timed out", stderr: "" },
    }),
  });
  const raw = await collector.inspectSecurity({});
  const normalized = normalizeSecurityInspection(raw, {
    scanId: "scan-timeout",
    source: "mocked",
    platform: "win32",
    scannerVersion: "mock-0.0.0",
    inspectedAt: INSPECTED_AT,
  });
  assert.equal(normalized.posture.status, "FAILED");
  assert.equal(normalized.observations.length, 0);
  assert.equal(
    raw.sourceStatuses.every((source) => source.status === "FAILED"),
    true,
  );
});

test("cancellation stops the security collector before any provider query", async () => {
  let calls = 0;
  const collector = createWindowsSecurityPostureCollector({
    runner: {
      async run() {
        calls += 1;
        return ok(statusOutput());
      },
    },
  });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    collector.inspectSecurity({ signal: controller.signal }),
    (error: unknown) => error instanceof Error && error.name === "AbortError",
  );
  assert.equal(calls, 0);
});

test("one failed provider yields a partial posture while others remain usable", async () => {
  const collector = createWindowsSecurityPostureCollector({
    runner: scriptedRunner({
      status: ok(statusOutput()),
      preferences: ok(
        JSON.stringify({ available: false, reason: "Access is denied." }),
      ),
      securityCenter: ok(securityCenterOutput()),
    }),
  });
  const raw = await collector.inspectSecurity({});
  const normalized = normalizeSecurityInspection(raw, {
    scanId: "scan-partial",
    source: "mocked",
    platform: "win32",
    scannerVersion: "mock-0.0.0",
    inspectedAt: INSPECTED_AT,
  });
  assert.equal(normalized.posture.status, "PARTIAL");
  assert.equal(
    normalized.posture.sources.find((source) => source.source === "defender-preferences")
      ?.status,
    "ACCESS_DENIED",
  );
  assert.equal(normalized.observations.length > 0, true);
});

test("duplicate observations are stored once", () => {
  const parsed = parseDefenderPreferencesOutput(preferencesOutput(["C:\\Tools"]));
  const raw: RawSecurityInspection = {
    observations: [...parsed.observations, ...parsed.observations],
    sourceStatuses: [
      parsed.sourceStatus,
      { source: "defender-status", status: "UNAVAILABLE", detail: null },
      { source: "security-center", status: "UNAVAILABLE", detail: null },
    ],
    warnings: [],
    limitations: [],
  };
  const normalized = normalize(raw);
  assert.equal(normalized.observations.length, 1);
  assert.equal(normalized.posture.exclusionCount, 1);
});

test("personal profile paths are redacted before persistence", () => {
  const parsed = parseDefenderPreferencesOutput(
    preferencesOutput(["C:\\Users\\SampleUser\\Documents\\Tools", "C:\\Tools"]),
  );
  const normalized = normalize(
    {
      observations: parsed.observations,
      sourceStatuses: [parsed.sourceStatus],
      warnings: [],
      limitations: [],
    },
  );
  const values = normalized.observations
    .filter((observation) => observation.category === "DEFENDER_EXCLUSION")
    .map((observation) => observation.value);
  assert.equal(values.includes("%USERPROFILE%\\Documents\\Tools"), true);
  assert.equal(values.includes("C:\\Tools"), true);
  assert.equal(
    values.some((value) => value?.toLowerCase().includes("sampleuser")),
    false,
  );
  assert.equal(
    redactPersonalPath("Open C:\\Users\\SampleUser\\AppData\\Local\\x.log", "C:\\Users\\SampleUser"),
    "Open %USERPROFILE%\\AppData\\Local\\x.log",
  );
});

test("fixed security scripts contain only read-only queries", () => {
  const scripts = [DEFENDER_STATUS_SCRIPT, DEFENDER_PREFERENCES_SCRIPT, SECURITY_CENTER_SCRIPT].join(
    "\n",
  );
  for (const forbidden of [
    "Set-MpPreference",
    "Add-MpPreference",
    "Remove-MpPreference",
    "Set-MpComputerStatus",
    "Set-ItemProperty",
    "Remove-Item",
    "New-Item",
    "Start-Service",
    "Stop-Service",
    "Start-Process",
    "Invoke-Expression",
    "reg add",
    "reg delete",
  ]) {
    assert.equal(scripts.toLowerCase().includes(forbidden.toLowerCase()), false, forbidden);
  }
  assert.match(DEFENDER_STATUS_SCRIPT, /Get-MpComputerStatus/);
  assert.match(DEFENDER_PREFERENCES_SCRIPT, /Get-MpPreference/);
  assert.match(SECURITY_CENTER_SCRIPT, /Get-CimInstance/);
});
