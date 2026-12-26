import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPowerShellChildEnv } from "../src/scanner/windows/powershell.ts";

const WINDOWS_POWERSHELL = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
const POWERSHELL_7 = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
const PS7_MODULE_PATH =
  "C:\\Program Files\\PowerShell\\7\\Modules;C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules";

test("Windows PowerShell child env drops an inherited PSModulePath so built-in modules load", () => {
  const env = buildPowerShellChildEnv(
    WINDOWS_POWERSHELL,
    { PSModulePath: PS7_MODULE_PATH, SystemRoot: "C:\\Windows" },
    { DYNIX_TRACE_TARGET: "x" },
  );
  assert.equal(env.PSModulePath, undefined);
  assert.equal(env.SystemRoot, "C:\\Windows");
  assert.equal(env.DYNIX_TRACE_TARGET, "x");
});

test("Windows PowerShell keeps an explicit PSModulePath override supplied by the caller", () => {
  const env = buildPowerShellChildEnv(
    WINDOWS_POWERSHELL,
    { PSModulePath: PS7_MODULE_PATH },
    { PSModulePath: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules" },
  );
  assert.equal(
    env.PSModulePath,
    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules",
  );
});

test("PowerShell 7 child env keeps PSModulePath unchanged", () => {
  const env = buildPowerShellChildEnv(
    POWERSHELL_7,
    { PSModulePath: PS7_MODULE_PATH },
    { DYNIX_TRACE_TARGET: "x" },
  );
  assert.equal(env.PSModulePath, PS7_MODULE_PATH);
});

test("PSModulePath detection is case-insensitive and handles bare executable names", () => {
  for (const executable of ["powershell.exe", "POWERSHELL.EXE", "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\PowerShell.Exe"]) {
    const env = buildPowerShellChildEnv(executable, { PSModulePath: PS7_MODULE_PATH });
    assert.equal(env.PSModulePath, undefined, executable);
  }
});
