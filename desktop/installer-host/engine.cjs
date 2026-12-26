'use strict';

/**
 * DYNIX TRACE - native Windows installer engine.
 *
 * This module performs the real, user-confirmed installation work that the
 * original setup-wizard prototype only simulated. It is deliberately kept
 * free of Electron imports so the whole installation flow can be verified by
 * plain Node tests. The Electron main process injects the three Windows-side
 * capabilities the engine does not implement itself:
 *   - shortcutWriter: creates a .lnk through Electron's shell API
 *   - registryWriter: registers / removes the per-user uninstall entry
 *   - getSpecialFolders: returns trusted Desktop / Start Menu / Startup paths
 *
 * Safety rules preserved from the DYNIX TRACE architecture:
 *   - the payload is verified against its SHA-256 manifest before any write
 *   - writes are restricted to the user-confirmed target directory
 *   - shortcut and registry writes are limited to the standard per-user
 *     locations and are rolled back if installation fails or is cancelled
 *   - user paths are never passed through a shell command string
 */

const nodeFs = require('node:fs');
const nodeFsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

// Under Electron, node:fs treats every ".asar" archive as a virtual directory.
// The payload contains the application's own resources/app.asar, which must be
// verified and copied as an ordinary file. Electron's "original-fs" module
// exposes the unpatched filesystem; plain Node builds keep the normal modules.
let fs = nodeFs;
let fsp = nodeFsp;
if (process.versions && process.versions.electron) {
  try {
    const originalFs = require('original-fs');
    if (originalFs && originalFs.promises) {
      fs = originalFs;
      fsp = originalFs.promises;
    }
  } catch {
    // Fall back to node:fs when original-fs is not available.
  }
}

const PRODUCT_NAME = 'DYNIX TRACE';
const MARKER_FILENAME = 'dynix-trace-install.json';
const MARKER_SCHEMA_VERSION = 1;
const PAYLOAD_MANIFEST_SCHEMA_VERSION = 1;
const PAYLOAD_MANIFEST_FILENAME = 'payload-manifest.json';
const MAX_PATH_LENGTH = 240;
const MIN_FREE_SPACE_MARGIN_BYTES = 64 * 1024 * 1024;

const RESERVED_DEVICE_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

class InstallCancelledError extends Error {
  constructor() {
    super('Installation cancelled.');
    this.name = 'InstallCancelledError';
    this.code = 'INSTALL_CANCELLED';
  }
}

class InstallError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'InstallError';
    this.code = code;
  }
}

function invalidPath(reason) {
  return { valid: false, reason };
}

/**
 * Pure syntactic validation of the user-entered target path. Mirrors the
 * wizard's client-side rules and adds server-side checks for absolute drive
 * paths, device names and protected locations.
 */
function validatePathSyntax(rawPath, options = {}) {
  const env = options.env ?? process.env;
  const homedir = options.homedir ?? os.homedir();

  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    return invalidPath('Enter an installation path to continue.');
  }

  const trimmed = rawPath.trim();
  if (trimmed.length > MAX_PATH_LENGTH) {
    return invalidPath(`Installation path must be under ${MAX_PATH_LENGTH} characters.`);
  }

  // Reject UNC paths, device namespaces and relative paths outright.
  if (!/^[A-Za-z]:\\/.test(trimmed)) {
    return invalidPath(
      'Enter an absolute Windows path starting with a drive letter (for example, C:\\Users\\YourName\\AppData\\Local\\Programs\\DYNIX TRACE).',
    );
  }

  const remainder = trimmed.slice(3);
  if (remainder.trim().length === 0) {
    return invalidPath('Specify a target folder inside the selected drive.');
  }
  if (/[<>:"/|?*\x00-\x1f]/.test(remainder)) {
    return invalidPath('Path contains characters that are not allowed in Windows folder names.');
  }
  if (remainder.includes('\\\\')) {
    return invalidPath('Path cannot contain empty folder segments.');
  }

  const segments = remainder.split('\\').filter((segment) => segment.length > 0);
  for (const segment of segments) {
    if (segment === '.' || segment === '..') {
      return invalidPath('Relative directory traversal segments (. or ..) are not allowed.');
    }
    if (segment.length > 255) {
      return invalidPath('A folder name in the path is too long.');
    }
    if (segment.endsWith('.') || segment.endsWith(' ')) {
      return invalidPath('Folder names in Windows cannot end with a period or space.');
    }
    const baseName = segment.split('.')[0]?.toUpperCase() ?? '';
    if (RESERVED_DEVICE_NAMES.has(baseName)) {
      return invalidPath(`"${segment}" is a reserved Windows system name.`);
    }
  }

  let resolved;
  try {
    resolved = path.win32.resolve(trimmed);
  } catch {
    return invalidPath('The installation path is not a valid Windows path.');
  }

  const parsed = path.win32.parse(resolved);
  if (!parsed.root || !/^[A-Za-z]:\\$/.test(parsed.root)) {
    return invalidPath('The installation path is not a valid absolute Windows path.');
  }
  const relative = resolved.slice(parsed.root.length);
  if (relative.length === 0) {
    return invalidPath('Choose a folder inside the drive, not the drive root itself.');
  }

  const lower = resolved.replace(/[\\/]+$/g, '').toLowerCase();
  const forbidden = new Set();
  const addForbidden = (value) => {
    if (typeof value === 'string' && /^[A-Za-z]:\\/.test(value)) {
      const normalized = path.win32.resolve(value).replace(/[\\/]+$/g, '').toLowerCase();
      if (normalized.length > 3) forbidden.add(normalized);
    }
  };
  addForbidden(env.SystemRoot || 'C:\\Windows');
  addForbidden(env.ProgramFiles || 'C:\\Program Files');
  addForbidden(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)');
  addForbidden(env.ProgramData || 'C:\\ProgramData');
  addForbidden(env.APPDATA);
  addForbidden(env.LOCALAPPDATA);
  addForbidden(env.USERPROFILE);
  addForbidden(homedir);

  if (forbidden.has(lower)) {
    return invalidPath('Choose a folder inside this location rather than the shared location itself.');
  }

  const systemRoot = path.win32
    .resolve(env.SystemRoot || 'C:\\Windows')
    .replace(/[\\/]+$/g, '')
    .toLowerCase();
  if (lower === systemRoot || lower.startsWith(`${systemRoot}\\`)) {
    return invalidPath('Installing inside the Windows system folder is not allowed.');
  }

  return { valid: true, canonicalPath: resolved };
}

function splitWindowsComponents(canonicalPath) {
  const parsed = path.win32.parse(canonicalPath);
  const parts = canonicalPath.slice(parsed.root.length).split('\\');
  const components = [];
  let current = parsed.root;
  for (const part of parts) {
    current = path.win32.join(current, part);
    components.push(current);
  }
  return { root: parsed.root, components };
}

async function lstatOrNull(filePath) {
  try {
    return await fsp.lstat(filePath);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

function permissionMessage() {
  return 'Windows denied write access to this location. Choose a folder under your user profile, or run setup as administrator to install into a protected folder such as Program Files.';
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return `${Math.ceil(mb)} MB`;
}

/**
 * Validates the target path against the real filesystem.
 *
 * Returns { valid, reason?, canonicalPath?, existingInstall?, existingVersion? }.
 * Never creates, modifies or deletes anything.
 */
async function validateTargetDirectory(rawPath, options = {}) {
  const syntax = validatePathSyntax(rawPath, options);
  if (!syntax.valid) return syntax;
  const target = syntax.canonicalPath;

  const payloadInfo = options.payloadInfo ?? null;
  const hasPayloadInfo = payloadInfo !== null && Number.isFinite(payloadInfo.totalBytes);

  const { root, components } = splitWindowsComponents(target);
  let driveStats;
  try {
    driveStats = await fsp.statfs(root);
  } catch {
    return { valid: false, canonicalPath: target, reason: `Drive ${root.slice(0, 2)} is not available.` };
  }

  let targetExists = false;
  let nearestExisting = root;
  for (let index = 0; index < components.length; index += 1) {
    const component = components[index];
    let stats;
    try {
      stats = await lstatOrNull(component);
    } catch (error) {
      if (error && (error.code === 'EPERM' || error.code === 'EACCES')) {
        return { valid: false, canonicalPath: target, reason: permissionMessage() };
      }
      return { valid: false, canonicalPath: target, reason: 'The selected folder could not be inspected.' };
    }
    if (stats === null) {
      // First missing component: the remaining path will be created on install.
      break;
    }
    if (stats.isSymbolicLink()) {
      return {
        valid: false,
        canonicalPath: target,
        reason: 'The selected path contains a symbolic link or junction. Choose a real folder instead.',
      };
    }
    if (!stats.isDirectory()) {
      return {
        valid: false,
        canonicalPath: target,
        reason: 'The selected path points to a file. Choose a folder instead.',
      };
    }
    nearestExisting = component;
    if (index === components.length - 1) targetExists = true;
  }

  let existingInstall = false;
  let existingVersion;
  if (targetExists) {
    let entries;
    try {
      entries = await fsp.readdir(target, { withFileTypes: true });
    } catch (error) {
      if (error && (error.code === 'EPERM' || error.code === 'EACCES')) {
        return { valid: false, canonicalPath: target, reason: permissionMessage() };
      }
      return { valid: false, canonicalPath: target, reason: 'The selected folder could not be read.' };
    }

    if (entries.length > 0) {
      const markerPath = path.join(target, MARKER_FILENAME);
      const markerStats = await lstatOrNull(markerPath);
      if (markerStats === null || !markerStats.isFile() || markerStats.isSymbolicLink()) {
        return {
          valid: false,
          canonicalPath: target,
          reason:
            'The selected folder is not empty. Choose an empty folder or an existing DYNIX TRACE installation folder.',
        };
      }
      try {
        const marker = JSON.parse(await fsp.readFile(markerPath, 'utf8'));
        const recordedPath =
          typeof marker?.installPath === 'string'
            ? path.win32.resolve(marker.installPath).toLowerCase()
            : '';
        if (
          marker?.schemaVersion !== MARKER_SCHEMA_VERSION ||
          marker?.product !== PRODUCT_NAME ||
          recordedPath !== target.toLowerCase()
        ) {
          throw new Error('marker mismatch');
        }
        existingInstall = true;
        existingVersion = typeof marker.version === 'string' ? marker.version : undefined;
      } catch {
        return {
          valid: false,
          canonicalPath: target,
          reason:
            'The selected folder is not empty and does not contain a valid DYNIX TRACE installation marker. Choose an empty folder instead.',
        };
      }
    }
  }

  // The parent directory chain must be writable so staging can be created and
  // (for upgrades) the existing installation can be swapped atomically.
  const writableAnchor = targetExists ? path.win32.dirname(target) : nearestExisting;
  try {
    await fsp.access(writableAnchor, fs.constants.W_OK | fs.constants.R_OK | fs.constants.X_OK);
    if (targetExists) {
      await fsp.access(target, fs.constants.W_OK | fs.constants.R_OK);
    }
  } catch {
    return { valid: false, canonicalPath: target, reason: permissionMessage() };
  }

  if (hasPayloadInfo) {
    const required =
      payloadInfo.totalBytes * (existingInstall ? 2 : 1) + MIN_FREE_SPACE_MARGIN_BYTES;
    const availableRaw = Number(driveStats.bavail ?? driveStats.bfree ?? 0) * Number(driveStats.bsize ?? 0);
    if (Number.isFinite(availableRaw) && availableRaw > 0 && availableRaw < required) {
      return {
        valid: false,
        canonicalPath: target,
        reason: `Not enough free disk space on ${root.slice(0, 2)}. At least ${formatBytes(required)} is required; ${formatBytes(availableRaw)} is available.`,
      };
    }
  }

  return {
    valid: true,
    canonicalPath: target,
    exists: targetExists,
    existingInstall,
    ...(existingVersion ? { existingVersion } : {}),
  };
}

function validateManifestRelativePath(relPath) {
  if (typeof relPath !== 'string' || relPath.length === 0 || relPath.length > 1024) {
    return 'contains an invalid empty or oversized file path';
  }
  if (relPath.includes('\\') || relPath.startsWith('/') || relPath.includes('\0')) {
    return `contains an unsafe file path "${relPath}"`;
  }
  if (/^[A-Za-z]:/.test(relPath)) {
    return `contains an absolute drive path "${relPath}"`;
  }
  const segments = relPath.split('/');
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..' || segment.length > 255) {
      return `contains an unsafe path segment in "${relPath}"`;
    }
    if (/[<>:"|?*\x00-\x1f]/.test(segment)) {
      return `contains forbidden characters in "${relPath}"`;
    }
    if (segment.endsWith('.') || segment.endsWith(' ')) {
      return `contains a trailing dot or space in "${relPath}"`;
    }
    const base = segment.split('.')[0]?.toUpperCase() ?? '';
    if (RESERVED_DEVICE_NAMES.has(base)) {
      return `contains reserved device name "${segment}"`;
    }
  }
  return null;
}

function resolveWithinRoot(rootDir, relPath) {
  const segments = relPath.split('/');
  const resolved = path.resolve(rootDir, ...segments);
  const rootResolved = path.resolve(rootDir);
  const relative = path.relative(rootResolved, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new InstallError('UNSAFE_PAYLOAD_PATH', `Installation package contains an unsafe path: ${relPath}`);
  }
  return resolved;
}

async function readPayloadManifest(manifestPath, payloadDir) {
  let raw;
  try {
    raw = await fsp.readFile(manifestPath, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new InstallError(
        'PAYLOAD_MANIFEST_MISSING',
        'The setup package is incomplete: the payload manifest is missing. Download or rebuild the installer.',
      );
    }
    throw new InstallError('PAYLOAD_MANIFEST_UNREADABLE', 'The setup package manifest could not be read.');
  }

  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch {
    throw new InstallError('PAYLOAD_MANIFEST_INVALID', 'The setup package manifest is not valid JSON.');
  }

  if (
    !manifest ||
    typeof manifest !== 'object' ||
    manifest.schemaVersion !== PAYLOAD_MANIFEST_SCHEMA_VERSION ||
    manifest.product !== PRODUCT_NAME ||
    typeof manifest.version !== 'string' ||
    manifest.version.length === 0 ||
    !Array.isArray(manifest.files) ||
    manifest.files.length === 0
  ) {
    throw new InstallError('PAYLOAD_MANIFEST_INVALID', 'The setup package manifest has an unsupported format.');
  }

  const seen = new Set();
  const files = [];
  let totalBytes = 0;
  for (const entry of manifest.files) {
    if (!entry || typeof entry !== 'object') {
      throw new InstallError('PAYLOAD_MANIFEST_INVALID', 'The setup package manifest contains an invalid entry.');
    }
    const pathProblem = validateManifestRelativePath(entry.path);
    if (pathProblem) {
      throw new InstallError('PAYLOAD_MANIFEST_INVALID', `The setup package manifest ${pathProblem}.`);
    }
    const key = entry.path.toLowerCase();
    if (seen.has(key)) {
      throw new InstallError('PAYLOAD_MANIFEST_INVALID', `The setup package manifest lists "${entry.path}" twice.`);
    }
    seen.add(key);
    if (
      !Number.isInteger(entry.size) ||
      entry.size < 0 ||
      typeof entry.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(entry.sha256)
    ) {
      throw new InstallError(
        'PAYLOAD_MANIFEST_INVALID',
        `The setup package manifest entry for "${entry.path}" is missing a valid size or SHA-256.`,
      );
    }
    const absPath = resolveWithinRoot(payloadDir, entry.path);
    files.push({ relPath: entry.path, absPath, size: entry.size, sha256: entry.sha256 });
    totalBytes += entry.size;
  }

  if (manifest.totalBytes !== undefined && manifest.totalBytes !== totalBytes) {
    throw new InstallError('PAYLOAD_MANIFEST_INVALID', 'The setup package manifest total size is inconsistent.');
  }

  const executable =
    typeof manifest.executable === 'string' ? manifest.executable : '';
  if (!executable || validateManifestRelativePath(executable) !== null) {
    throw new InstallError('PAYLOAD_MANIFEST_INVALID', 'The setup package manifest does not name a valid executable.');
  }
  if (!seen.has(executable.toLowerCase())) {
    throw new InstallError('PAYLOAD_MANIFEST_INVALID', 'The setup package manifest executable is not part of the payload.');
  }

  const manifestSha256 = crypto.createHash('sha256').update(raw).digest('hex');

  return {
    manifest,
    executable,
    files,
    totalBytes,
    manifestSha256,
  };
}

async function sha256File(filePath, signal) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      stream.destroy();
      reject(error);
    };
    stream.on('data', (chunk) => {
      if (signal?.aborted) {
        fail(new InstallCancelledError());
        return;
      }
      hash.update(chunk);
    });
    stream.on('error', (error) => {
      if (settled) return;
      settled = true;
      if (error && (error.code === 'ENOENT' || error.code === 'EISDIR')) {
        reject(new InstallError('PAYLOAD_FILE_MISSING', 'A file listed in the setup package manifest is missing.'));
        return;
      }
      reject(error);
    });
    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(hash.digest('hex'));
    });
  });
}

async function listPayloadFiles(payloadDir) {
  const found = [];
  async function walk(currentDir, relativePrefix) {
    const entries = await fsp.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const abs = path.join(currentDir, entry.name);
      const rel = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;
      const stats = await lstatOrNull(abs);
      if (stats === null) continue;
      if (stats.isSymbolicLink()) {
        throw new InstallError('PAYLOAD_INVALID', 'The setup package contains an unexpected symbolic link.');
      }
      if (stats.isDirectory()) {
        await walk(abs, rel);
      } else if (stats.isFile()) {
        found.push(rel);
      }
    }
  }
  await walk(payloadDir, '');
  return found;
}

async function assertPayloadDirectoryIntegrity(manifestInfo, payloadDir, options = {}) {
  const { onProgress } = options;
  const actual = await listPayloadFiles(payloadDir);
  const expectedKeys = new Set(manifestInfo.files.map((file) => file.relPath.toLowerCase()));
  const actualKeys = new Set(actual.map((file) => file.toLowerCase()));
  for (const rel of actual) {
    if (!expectedKeys.has(rel.toLowerCase())) {
      throw new InstallError(
        'PAYLOAD_UNEXPECTED_FILE',
        'The setup package contents do not match the signed-off payload manifest. Rebuild the installer.',
      );
    }
  }
  for (const file of manifestInfo.files) {
    if (!actualKeys.has(file.relPath.toLowerCase())) {
      throw new InstallError(
        'PAYLOAD_FILE_MISSING',
        `The setup package is missing "${file.relPath}". Rebuild the installer.`,
      );
    }
  }

  return true;
}

/**
 * Verifies every payload file against the manifest sizes and SHA-256 hashes.
 * Returns the manifest info; throws InstallError / InstallCancelledError.
 */
async function verifyPayload(manifestInfo, payloadDir, options = {}) {
  const { signal, onVerified } = options;
  await assertPayloadDirectoryIntegrity(manifestInfo, payloadDir);
  let verifiedBytes = 0;
  for (const file of manifestInfo.files) {
    if (signal?.aborted) throw new InstallCancelledError();
    let stats;
    try {
      stats = await fsp.lstat(file.absPath);
    } catch {
      throw new InstallError('PAYLOAD_FILE_MISSING', `The setup package is missing "${file.relPath}".`);
    }
    if (!stats.isFile() || stats.isSymbolicLink() || stats.size !== file.size) {
      throw new InstallError(
        'PAYLOAD_TAMPERED',
        `The setup package file "${file.relPath}" does not match its recorded size. Rebuild the installer.`,
      );
    }
    const digest = await sha256File(file.absPath, signal);
    if (digest !== file.sha256) {
      throw new InstallError(
        'PAYLOAD_HASH_MISMATCH',
        `The setup package file "${file.relPath}" failed SHA-256 verification. Rebuild the installer.`,
      );
    }
    verifiedBytes += file.size;
    if (onVerified) onVerified(verifiedBytes, manifestInfo.totalBytes);
  }
  return manifestInfo;
}

function normalisePreferences(preferences) {
  if (!preferences || typeof preferences !== 'object') {
    throw new InstallError('INVALID_PREFERENCES', 'Installation preferences are missing.');
  }
  const syntax = validatePathSyntax(preferences.installationPath);
  if (!syntax.valid) throw new InstallError('INVALID_PATH', syntax.reason);
  for (const key of ['desktopShortcut', 'startMenuShortcut', 'startWithWindows']) {
    if (typeof preferences[key] !== 'boolean') {
      throw new InstallError('INVALID_PREFERENCES', `Installation preference "${key}" is invalid.`);
    }
  }
  return {
    installationPath: syntax.canonicalPath,
    desktopShortcut: preferences.desktopShortcut,
    startMenuShortcut: preferences.startMenuShortcut,
    startWithWindows: preferences.startWithWindows,
  };
}

function friendlyError(error, phaseHint) {
  if (error instanceof InstallError) return error.message;
  const code = error && typeof error === 'object' ? error.code : undefined;
  if (code === 'EPERM' || code === 'EACCES') return permissionMessage();
  if (code === 'ENOSPC') return 'There is not enough free disk space to complete the installation.';
  if (code === 'EBUSY' || code === 'ENOTEMPTY') {
    return 'A file in the installation folder is in use. Close DYNIX TRACE and try again.';
  }
  if (code === 'EROFS') return 'The selected drive is read-only.';
  const detail = error instanceof Error && error.message ? error.message : 'An unexpected error occurred.';
  return phaseHint ? `${phaseHint}: ${detail}` : detail;
}

async function readIfExists(filePath) {
  try {
    return await fsp.readFile(filePath);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function removeIfExists(filePath) {
  try {
    await fsp.rm(filePath, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {
    // Best-effort cleanup; the caller records rollback failures explicitly.
  }
}

/**
 * Installs the verified payload to the user-confirmed target directory.
 *
 * Exactly one outcome is returned:
 *   native_succeeded | native_failed | native_cancelled
 * Progress events are always { mode: 'native', percentage, statusMessage,
 * isComplete } and are monotonic.
 */
async function installDynixTrace(options) {
  const {
    preferences: rawPreferences,
    payloadDir,
    payloadManifestPath = path.join(payloadDir, PAYLOAD_MANIFEST_FILENAME),
    onProgress,
    signal,
    shortcutWriter,
    registryWriter,
    getSpecialFolders,
    now = () => new Date(),
  } = options ?? {};

  let lastPercentage = 0;
  let lastMessage = 'Preparing installation';
  const emit = (percentage, statusMessage, optionsEmit = {}) => {
    const safe = Math.max(0, Math.min(100, Math.round(percentage)));
    const monotonic = Math.max(lastPercentage, safe);
    const complete = optionsEmit.complete === true || monotonic >= 100;
    lastPercentage = monotonic;
    lastMessage = statusMessage;
    if (typeof onProgress === 'function') {
      try {
        onProgress({
          mode: 'native',
          percentage: monotonic,
          statusMessage,
          isComplete: complete,
        });
      } catch {
        // A renderer progress callback must never break the installation.
      }
    }
  };

  const appliedFallback = rawPreferences && typeof rawPreferences === 'object'
    ? { ...rawPreferences }
    : {};

  const cancelledResult = () => ({
    outcome: 'native_cancelled',
    completedAtIso: now().toISOString(),
    appliedPreferences: appliedFallback,
  });
  const failedResult = (message) => ({
    outcome: 'native_failed',
    completedAtIso: now().toISOString(),
    appliedPreferences: appliedFallback,
    errorMessage: message,
  });

  if (signal?.aborted) return cancelledResult();

  let preferences;
  try {
    preferences = normalisePreferences(rawPreferences);
  } catch (error) {
    return failedResult(friendlyError(error));
  }
  const appliedPreferences = { ...preferences };

  const state = {
    createdDirs: [],
    stagingDir: null,
    backupDir: null,
    swapped: false,
    targetMovedToBackup: false,
    shortcutBackups: new Map(),
    registryRegistered: false,
    exePath: null,
  };

  async function rollback() {
    const problems = [];

    // Restore or remove shortcuts we touched.
    for (const [lnkPath, previous] of state.shortcutBackups.entries()) {
      try {
        if (previous === null) {
          await fsp.rm(lnkPath, { force: true });
        } else {
          await fsp.mkdir(path.dirname(lnkPath), { recursive: true });
          await fsp.writeFile(lnkPath, previous);
        }
      } catch (error) {
        problems.push(`shortcut restore failed: ${error?.message ?? error}`);
      }
    }
    state.shortcutBackups.clear();

    if (state.registryRegistered) {
      try {
        if (registryWriter && typeof registryWriter.unregisterUninstall === 'function') {
          await registryWriter.unregisterUninstall();
        }
      } catch (error) {
        problems.push(`uninstall entry cleanup failed: ${error?.message ?? error}`);
      }
      state.registryRegistered = false;
    }

    const target = preferences.installationPath;
    try {
      if (state.swapped) {
        await fsp.rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        state.swapped = false;
      }
      if (state.targetMovedToBackup && state.backupDir) {
        await fsp.rename(state.backupDir, target);
        state.backupDir = null;
        state.targetMovedToBackup = false;
      }
    } catch (error) {
      problems.push(`installation folder restore failed: ${error?.message ?? error}`);
    }

    if (state.stagingDir) {
      try {
        await fsp.rm(state.stagingDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch (error) {
        problems.push(`staging cleanup failed: ${error?.message ?? error}`);
      }
      state.stagingDir = null;
    }

    // Remove only the directories this run created, deepest first, and only if empty.
    for (let index = state.createdDirs.length - 1; index >= 0; index -= 1) {
      try {
        await fsp.rmdir(state.createdDirs[index]);
      } catch {
        // Directory not empty or already gone: leave it alone.
      }
    }

    return problems;
  }

  try {
    emit(0, 'Verifying installation package');

    const manifestInfo = await readPayloadManifest(payloadManifestPath, payloadDir);
    await verifyPayload(manifestInfo, payloadDir, {
      signal,
      onVerified: (verifiedBytes, totalBytes) => {
        const ratio = totalBytes > 0 ? verifiedBytes / totalBytes : 1;
        emit(Math.round(ratio * 18), 'Verifying installation package');
      },
    });
    if (signal?.aborted) throw new InstallCancelledError();

    const validation = await validateTargetDirectory(preferences.installationPath, {
      payloadInfo: { totalBytes: manifestInfo.totalBytes },
    });
    if (!validation.valid) {
      throw new InstallError('TARGET_INVALID', validation.reason || 'The installation folder is not valid.');
    }
    const target = validation.canonicalPath;
    preferences.installationPath = target;
    appliedPreferences.installationPath = target;
    state.exePath = path.join(target, ...manifestInfo.executable.split('/'));

    emit(18, 'Preparing destination folder');
    const { components: parentComponents } = splitWindowsComponents(path.win32.dirname(target));
    for (const component of parentComponents) {
      if (signal?.aborted) throw new InstallCancelledError();
      const stats = await lstatOrNull(component);
      if (stats === null) {
        await fsp.mkdir(component);
        state.createdDirs.push(component);
      } else if (stats.isSymbolicLink() || !stats.isDirectory()) {
        throw new InstallError(
          'TARGET_INVALID',
          'A parent path changed while preparing the installation. Choose the folder again.',
        );
      }
    }

    const parentDir = path.win32.dirname(target);
    const baseName = path.win32.basename(target);
    const suffix = crypto.randomBytes(6).toString('hex');
    const stagingDir = path.join(parentDir, `.${baseName}.dynix-setup-${suffix}`);
    await fsp.mkdir(stagingDir);
    state.stagingDir = stagingDir;

    emit(22, 'Copying application files');
    let copiedBytes = 0;
    for (const file of manifestInfo.files) {
      if (signal?.aborted) throw new InstallCancelledError();
      const destination = resolveWithinRoot(stagingDir, file.relPath);
      await fsp.mkdir(path.dirname(destination), { recursive: true });
      await fsp.copyFile(file.absPath, destination, fs.constants.COPYFILE_EXCL);
      const copiedStats = await fsp.stat(destination);
      if (copiedStats.size !== file.size) {
        throw new InstallError(
          'COPY_INCOMPLETE',
          `Copying "${file.relPath}" did not produce the expected file size.`,
        );
      }
      copiedBytes += file.size;
      const ratio = manifestInfo.totalBytes > 0 ? copiedBytes / manifestInfo.totalBytes : 1;
      emit(22 + Math.round(ratio * 60), 'Copying application files');
    }
    if (signal?.aborted) throw new InstallCancelledError();

    const installedAtIso = now().toISOString();
    const marker = {
      schemaVersion: MARKER_SCHEMA_VERSION,
      product: PRODUCT_NAME,
      version: manifestInfo.manifest.version,
      installedAt: installedAtIso,
      installPath: target,
      executable: manifestInfo.executable,
      files: { count: manifestInfo.files.length, totalBytes: manifestInfo.totalBytes },
      shortcuts: {
        desktop: preferences.desktopShortcut,
        startMenu: preferences.startMenuShortcut,
        startWithWindows: preferences.startWithWindows,
      },
    };
    await fsp.writeFile(path.join(stagingDir, MARKER_FILENAME), `${JSON.stringify(marker, null, 2)}\n`, 'utf8');

    emit(85, 'Applying shortcuts and preferences');

    // Swap the verified staging directory into place atomically on the same volume.
    if (validation.exists) {
      state.backupDir = path.join(parentDir, `.${baseName}.dynix-backup-${suffix}`);
      try {
        await fsp.rename(target, state.backupDir);
        state.targetMovedToBackup = true;
      } catch (error) {
        if (error && (error.code === 'EBUSY' || error.code === 'EPERM' || error.code === 'EACCES')) {
          throw new InstallError(
            'TARGET_IN_USE',
            'DYNIX TRACE or one of its files is currently open. Close DYNIX TRACE and try again.',
          );
        }
        throw error;
      }
    }
    if (signal?.aborted) throw new InstallCancelledError();
    await fsp.rename(stagingDir, target);
    state.stagingDir = null;
    state.swapped = true;

    // Windows-side configuration through injected capabilities.
    const hasShortcutPreference =
      preferences.desktopShortcut || preferences.startMenuShortcut || preferences.startWithWindows;
    const specialFolders =
      hasShortcutPreference && typeof getSpecialFolders === 'function' ? getSpecialFolders() : null;
    if (hasShortcutPreference) {
      if (
        !specialFolders ||
        typeof specialFolders.desktop !== 'string' ||
        typeof specialFolders.startMenuPrograms !== 'string' ||
        typeof specialFolders.startup !== 'string'
      ) {
        throw new InstallError('SHORTCUT_CONFIGURATION', 'Windows shortcut folders could not be located.');
      }
      if (typeof shortcutWriter !== 'function') {
        throw new InstallError('SHORTCUT_CONFIGURATION', 'Shortcut creation is not available in this build.');
      }
    }

    const shortcutPlan = [
      {
        enabled: preferences.desktopShortcut,
        folder: specialFolders?.desktop,
        args: '',
      },
      {
        enabled: preferences.startMenuShortcut,
        folder: specialFolders?.startMenuPrograms,
        args: '',
      },
      {
        enabled: preferences.startWithWindows,
        folder: specialFolders?.startup,
        args: '--autostart',
      },
    ];

    for (const item of shortcutPlan) {
      if (signal?.aborted) throw new InstallCancelledError();
      if (typeof item.folder !== 'string' || !path.win32.isAbsolute(item.folder)) {
        if (item.enabled) {
          throw new InstallError('SHORTCUT_CONFIGURATION', 'Windows shortcut folders could not be located.');
        }
        continue;
      }
      const lnkPath = path.join(item.folder, 'DYNIX TRACE.lnk');
      if (!lnkPath.toLowerCase().endsWith('.lnk')) {
        throw new InstallError('SHORTCUT_CONFIGURATION', 'Shortcut paths must be standard .lnk files.');
      }
      const previous = await readIfExists(lnkPath);
      if (item.enabled) {
        state.shortcutBackups.set(lnkPath, previous);
        await shortcutWriter({
          path: lnkPath,
          target: state.exePath,
          args: item.args,
          cwd: target,
          description: PRODUCT_NAME,
          icon: state.exePath,
          iconIndex: 0,
        });
      } else if (previous !== null) {
        state.shortcutBackups.set(lnkPath, previous);
        await fsp.rm(lnkPath, { force: true });
      }
    }

    if (!registryWriter || typeof registryWriter.registerUninstall !== 'function') {
      throw new InstallError('REGISTRY_CONFIGURATION', 'Uninstall registration is not available in this build.');
    }
    emit(94, 'Applying shortcuts and preferences');
    await registryWriter.registerUninstall({
      productName: PRODUCT_NAME,
      version: manifestInfo.manifest.version,
      installPath: target,
      executablePath: state.exePath,
      iconPath: state.exePath,
      uninstallArgs: '--uninstall',
    });
    state.registryRegistered = true;
    if (signal?.aborted) throw new InstallCancelledError();

    emit(98, 'Finalizing installation');

    let warning;
    if (state.backupDir) {
      try {
        await fsp.rm(state.backupDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        state.backupDir = null;
        state.targetMovedToBackup = false;
      } catch {
        warning =
          'The previous version was replaced, but its temporary backup folder could not be fully removed yet. It can be deleted after closing any program using it.';
      }
    }

    emit(100, 'Installation complete', { complete: true });
    return {
      outcome: 'native_succeeded',
      completedAtIso: now().toISOString(),
      appliedPreferences,
      installPath: target,
      executablePath: state.exePath,
      installedVersion: manifestInfo.manifest.version,
      ...(warning ? { warning } : {}),
    };
  } catch (error) {
    const cancelled =
      error instanceof InstallCancelledError ||
      (error && typeof error === 'object' && error.code === 'INSTALL_CANCELLED');
    const rollbackProblems = await rollback();
    if (cancelled) {
      return cancelledResult();
    }
    let message = friendlyError(error);
    if (rollbackProblems.length > 0) {
      message += ' Some cleanup steps also reported: ' + rollbackProblems.join('; ');
    }
    return failedResult(message);
  }
}

module.exports = {
  PRODUCT_NAME,
  MARKER_FILENAME,
  PAYLOAD_MANIFEST_FILENAME,
  InstallCancelledError,
  InstallError,
  validatePathSyntax,
  validateTargetDirectory,
  readPayloadManifest,
  verifyPayload,
  installDynixTrace,
};
