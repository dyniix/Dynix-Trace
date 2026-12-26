'use strict';

/**
 * DYNIX TRACE - post-uninstall cleanup helper.
 *
 * Windows cannot delete the folder of a running executable, so the installed
 * app hands the already-validated directories to a fixed, non-interactive
 * PowerShell worker and exits. The script text is constant; paths are passed
 * only through environment variables and read with -LiteralPath, never
 * interpolated into command text. Only the install folder and (when the user
 * explicitly chose it) the app's own %APPDATA% data folders are removed.
 */

const { spawn } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');

const CLEANUP_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  'function Remove-DynixDirectory([string]$targetPath) {',
  '  if (-not $targetPath) { return }',
  '  for ($i = 0; $i -lt 20; $i++) {',
  '    Remove-Item -LiteralPath $targetPath -Recurse -Force -ErrorAction SilentlyContinue',
  '    if (-not (Test-Path -LiteralPath $targetPath)) { break }',
  '    Start-Sleep -Milliseconds 500',
  '  }',
  '}',
  '$waitPid = 0',
  'if ($env:DYNIX_UNINSTALL_WAIT_PID) { [void][int]::TryParse($env:DYNIX_UNINSTALL_WAIT_PID, [ref]$waitPid) }',
  'if ($waitPid -gt 0) {',
  '  $deadline = (Get-Date).AddSeconds(60)',
  '  while ((Get-Process -Id $waitPid -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 250 }',
  '}',
  '$dir = $env:DYNIX_UNINSTALL_DIR',
  'if ($dir -and (Test-Path -LiteralPath $dir -PathType Container)) { Remove-DynixDirectory $dir }',
  '$data = $env:DYNIX_UNINSTALL_DATA_DIR',
  'if ($data -and (Test-Path -LiteralPath $data -PathType Container)) { Remove-DynixDirectory $data }',
  '$userData = $env:DYNIX_UNINSTALL_USER_DATA_DIR',
  'if ($userData -and (Test-Path -LiteralPath $userData -PathType Container)) { Remove-DynixDirectory $userData }',
  '',
].join('\r\n');

function isSafeDirectoryLiteral(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length <= 3) return false;
  if (!/^[A-Za-z]:\\/.test(trimmed)) return false;
  if (trimmed.includes('\0')) return false;
  return path.win32.resolve(trimmed).length > 3;
}

function encodePowerShellCommand(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function spawnCleanup(options = {}) {
  const { installDir, dataDir, userDataDir, waitPid } = options;
  if (!isSafeDirectoryLiteral(installDir)) {
    throw new Error('Refusing to schedule cleanup for an unsafe installation directory.');
  }
  if (dataDir !== undefined && dataDir !== null && !isSafeDirectoryLiteral(dataDir)) {
    throw new Error('Refusing to schedule data cleanup for an unsafe directory.');
  }
  if (
    userDataDir !== undefined &&
    userDataDir !== null &&
    !isSafeDirectoryLiteral(userDataDir)
  ) {
    throw new Error('Refusing to schedule user-data cleanup for an unsafe directory.');
  }

  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const powershellPath =
    options.powershellPath ||
    path.win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

  const env = {
    SystemRoot: systemRoot,
    windir: process.env.windir || systemRoot,
    ComSpec: process.env.ComSpec || path.win32.join(systemRoot, 'System32', 'cmd.exe'),
    TEMP: process.env.TEMP || os.tmpdir(),
    TMP: process.env.TMP || os.tmpdir(),
    PATHEXT: process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD',
    PATH: `${path.win32.join(systemRoot, 'System32')};${systemRoot}`,
    DYNIX_UNINSTALL_DIR: path.win32.resolve(installDir),
    ...(dataDir ? { DYNIX_UNINSTALL_DATA_DIR: path.win32.resolve(dataDir) } : {}),
    ...(userDataDir ? { DYNIX_UNINSTALL_USER_DATA_DIR: path.win32.resolve(userDataDir) } : {}),
    ...(Number.isInteger(waitPid) && waitPid > 0 ? { DYNIX_UNINSTALL_WAIT_PID: String(waitPid) } : {}),
  };

  // Windows PowerShell launched directly with DETACHED_PROCESS exits without
  // running its command, so a short fixed bootstrap shell asks
  // Start-Process for a hidden, independent worker that survives the app exit.
  // The command text is constant (the worker gets its paths from env vars).
  const workerArguments = [
    '-NoProfile',
    '-NonInteractive',
    '-WindowStyle',
    'Hidden',
    '-EncodedCommand',
    encodePowerShellCommand(CLEANUP_SCRIPT),
  ];
  const bootstrapCommand = [
    `Start-Process -FilePath '${powershellPath.replace(/'/g, "''")}'`,
    '-WindowStyle Hidden',
    `-ArgumentList ${workerArguments.map((arg) => `'${arg.replace(/'/g, "''")}'`).join(',')}`,
  ].join(' ');

  const child = spawn(
    powershellPath,
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', bootstrapCommand],
    {
      cwd: os.tmpdir(),
      // Do NOT pass detached: true here. On Windows Node maps that to
      // DETACHED_PROCESS, which makes Windows PowerShell exit before running
      // its bootstrap command. Start-Process inside the bootstrap already
      // creates the independent hidden worker.
      stdio: 'ignore',
      windowsHide: true,
      env,
    },
  );
  child.unref();
  return child;
}

module.exports = { CLEANUP_SCRIPT, encodePowerShellCommand, spawnCleanup, isSafeDirectoryLiteral };
