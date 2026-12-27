import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import type {
  EmulatorFamily,
  EmulatorFileHashState,
  EmulatorFilePathValidation,
  EmulatorFileVersionInfo,
  EmulatorInstallationEvidence,
  ScanWarning,
  SignatureMethod,
  SignatureStatus,
} from "../contracts.ts";
import type {
  CollectionContext,
  EmulatorFileCollector,
  RawEmulatorFileCollection,
  RawEmulatorFileRecord,
} from "../ports.ts";
import { WINDOWS_SCANNER_VERSION } from "./collector.ts";
import { createPowerShellRunner, type PowerShellRunner } from "./powershell.ts";

export const EMULATOR_FILE_COLLECTOR_VERSION = WINDOWS_SCANNER_VERSION;
export const DEFAULT_MAX_EMULATOR_FILE_BYTES = 128 * 1024 * 1024;
export const DEFAULT_EMULATOR_HASH_TIMEOUT_MS = 30000;
export const DEFAULT_EMULATOR_SIGNATURE_TIMEOUT_MS = 20000;
export const DEFAULT_EMULATOR_FILE_CONCURRENCY = 2;
export const MAX_EMULATOR_FILES_PER_SCAN = 100;
export const HASH_READ_CHUNK_BYTES = 1024 * 1024;

const FAMILY_LABELS: Record<EmulatorFamily, string> = {
  "bluestacks-5": "BlueStacks 5",
  "bluestacks-4": "BlueStacks 4",
  "msi-5": "MSI App Player 5",
  "msi-4": "MSI App Player 4",
};

export type EmulatorFileSelectionRule = {
  family: EmulatorFamily;
  label: string;
  relativePaths: readonly string[];
};

/**
 * Small, deliberately conservative file set. These are vendor executables
 * and core runtime components that sit directly inside the installation
 * root; the set is data, not logic, so future phases can extend it without
 * changing the collector.
 */
export const DEFAULT_EMULATOR_FILE_RULES: readonly EmulatorFileSelectionRule[] = [
  {
    family: "bluestacks-5",
    label: "BlueStacks 5 core files",
    relativePaths: [
      "HD-Player.exe",
      "BlueStacksHelper.exe",
      "BstkVMMgr.exe",
      "BstkSVC.exe",
      "BstkRT.dll",
      "HD-Common.dll",
    ],
  },
  {
    family: "bluestacks-4",
    label: "BlueStacks 4 core files",
    relativePaths: [
      "HD-Player.exe",
      "BlueStacksHelper.exe",
      "BstkVMMgr.exe",
      "BstkSVC.exe",
      "BstkRT.dll",
      "HD-Common.dll",
    ],
  },
  {
    family: "msi-5",
    label: "MSI App Player 5 core files",
    relativePaths: [
      "HD-Player.exe",
      "BlueStacksHelper.exe",
      "BstkVMMgr.exe",
      "BstkSVC.exe",
      "BstkRT.dll",
      "HD-Common.dll",
    ],
  },
  {
    family: "msi-4",
    label: "MSI App Player 4 core files",
    relativePaths: [
      "HD-Player.exe",
      "BlueStacksHelper.exe",
      "BstkVMMgr.exe",
      "BstkSVC.exe",
      "BstkRT.dll",
      "HD-Common.dll",
    ],
  },
];

export const EMULATOR_FILE_QUERY_SCRIPT = `
$target = $env:DYNIX_TRACE_EMULATOR_FILE_TARGET
if ([string]::IsNullOrWhiteSpace($target)) {
  Write-Output '{"status":"Unavailable","subject":null,"issuer":null,"thumbprint":null,"fileVersion":null,"productVersion":null,"productName":null,"companyName":null}'
  exit 0
}
try {
  $item = Get-Item -LiteralPath $target -ErrorAction Stop
  $info = $item.VersionInfo
  $sig = Get-AuthenticodeSignature -LiteralPath $target -ErrorAction Stop
  $cert = $sig.SignerCertificate
  $subject = $null
  $issuer = $null
  $thumbprint = $null
  if ($cert) {
    $subject = [string]$cert.Subject
    $issuer = [string]$cert.Issuer
    $thumbprint = [string]$cert.Thumbprint
  }
  [pscustomobject]@{
    status = [string]$sig.Status
    subject = $subject
    issuer = $issuer
    thumbprint = $thumbprint
    fileVersion = [string]$info.FileVersion
    productVersion = [string]$info.ProductVersion
    productName = [string]$info.ProductName
    companyName = [string]$info.CompanyName
  } | ConvertTo-Json -Compress
} catch {
  Write-Output '{"status":"Error","subject":null,"issuer":null,"thumbprint":null,"fileVersion":null,"productVersion":null,"productName":null,"companyName":null}'
}
`.trim();

export type EmulatorFileHashOutcome = {
  state: EmulatorFileHashState;
  value: string | null;
  note?: string | null;
};

export type EmulatorFileHashFunction = (input: {
  path: string;
  maxBytes: number;
  timeoutMs: number;
  signal?: AbortSignal;
}) => Promise<EmulatorFileHashOutcome>;

type FileStats = {
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
  size: number;
  mtimeMs: number;
  birthtimeMs: number;
};

export type EmulatorFileSystem = {
  lstat(path: string): Promise<FileStats>;
  realpath(path: string): Promise<string>;
};

const DEFAULT_FILE_SYSTEM: EmulatorFileSystem = { lstat, realpath };

export type EmulatorFileSelection = {
  installation: EmulatorInstallationEvidence;
  relativePath: string;
};

export type EmulatorFileCollectorOptions = {
  rules?: readonly EmulatorFileSelectionRule[];
  runner?: PowerShellRunner;
  fileSystem?: EmulatorFileSystem;
  hashFile?: EmulatorFileHashFunction;
  maxFileBytes?: number;
  hashTimeoutMs?: number;
  signatureTimeoutMs?: number;
  concurrency?: number;
  now?: () => Date;
};

function warning(code: ScanWarning["code"], message: string): ScanWarning {
  return { code, message: message.slice(0, 300), occurrences: 1 };
}

function abortError(): Error {
  const abort = new Error("The scan was cancelled.");
  abort.name = "AbortError";
  return abort;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw abortError();
  }
}

function errorCodeOf(error: unknown): string | null {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return typeof code === "string" ? code : null;
}

function isMissingError(error: unknown): boolean {
  const code = errorCodeOf(error);
  return code === "ENOENT" || code === "ENOTDIR";
}

function isAccessError(error: unknown): boolean {
  const code = errorCodeOf(error);
  return code === "EACCES" || code === "EPERM" || code === "EBUSY";
}

const FORBIDDEN_RELATIVE_PATTERN = /[<>:"|?*\u0000-\u001f\u007f]/;
const RESERVED_DEVICE_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

/**
 * Validates a configured relative file selection. Only plain, relative
 * names (or a short chain of directories) are accepted; absolute paths,
 * traversal segments, device names, alternate data streams and network
 * prefixes are rejected before any filesystem access.
 */
export function parseRelativeSelectionPath(relativePath: string): string[] | null {
  if (
    relativePath.length === 0 ||
    relativePath.length > 300 ||
    relativePath !== relativePath.trim()
  ) {
    return null;
  }
  const normalized = relativePath.replace(/\//g, "\\");
  if (
    normalized.startsWith("\\") ||
    normalized.endsWith("\\") ||
    FORBIDDEN_RELATIVE_PATTERN.test(normalized)
  ) {
    return null;
  }
  const segments = normalized.split("\\");
  if (segments.length === 0 || segments.length > 8) {
    return null;
  }
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment.length > 255 ||
      segment === "." ||
      segment === ".." ||
      segment !== segment.trim() ||
      segment.endsWith(".") ||
      RESERVED_DEVICE_NAMES.test(segment)
    ) {
      return null;
    }
  }
  return segments;
}

export function selectEmulatorFiles(
  installations: readonly EmulatorInstallationEvidence[],
  rules: readonly EmulatorFileSelectionRule[] = DEFAULT_EMULATOR_FILE_RULES,
): {
  selections: EmulatorFileSelection[];
  skippedInstallations: EmulatorInstallationEvidence[];
  truncated: boolean;
} {
  const rulesByFamily = new Map<EmulatorFamily, EmulatorFileSelectionRule>();
  for (const rule of rules) {
    if (!rulesByFamily.has(rule.family)) {
      rulesByFamily.set(rule.family, rule);
    }
  }
  const selections: EmulatorFileSelection[] = [];
  const skippedInstallations: EmulatorInstallationEvidence[] = [];
  let truncated = false;
  for (const installation of installations) {
    if (installation.installPath === null) {
      skippedInstallations.push(installation);
      continue;
    }
    const rule = rulesByFamily.get(installation.family);
    if (rule === undefined) {
      continue;
    }
    const seen = new Set<string>();
    for (const relativePath of rule.relativePaths) {
      const key = relativePath.trim().toLowerCase();
      if (key.length === 0 || seen.has(key)) {
        continue;
      }
      seen.add(key);
      if (selections.length >= MAX_EMULATOR_FILES_PER_SCAN) {
        truncated = true;
        break;
      }
      selections.push({ installation, relativePath });
    }
    if (truncated) {
      break;
    }
  }
  return { selections, skippedInstallations, truncated };
}

type RootResolution =
  | { ok: true; canonicalRoot: string }
  | {
      ok: false;
      validation: Extract<
        EmulatorFilePathValidation,
        "MALFORMED" | "NETWORK_PATH" | "ROOT_UNAVAILABLE" | "REPARSE_POINT"
      >;
      reason: string;
    };

function driveRootDepthOk(path: string): boolean {
  if (!/^[A-Za-z]:\\/.test(path)) {
    return false;
  }
  const remainder = path.slice(3);
  return remainder.split("\\").filter((segment) => segment.length > 0).length >= 1;
}

/**
 * Resolves the installation root once. UNC/device paths are rejected, the
 * root must be an absolute drive path that is not a bare drive, and a root
 * that is itself a reparse point is not followed.
 */
async function resolveInstallationRoot(
  installation: EmulatorInstallationEvidence,
  fs: EmulatorFileSystem,
): Promise<RootResolution> {
  const path = installation.installPath;
  if (path === null) {
    return { ok: false, validation: "ROOT_UNAVAILABLE", reason: "the installation path is unknown" };
  }
  if (path.startsWith("\\\\") || path.startsWith("\\??\\")) {
    return {
      ok: false,
      validation: "NETWORK_PATH",
      reason: "network and device paths are outside the approved local scope",
    };
  }
  if (!/^[A-Za-z]:\\/.test(path) || !driveRootDepthOk(path)) {
    return {
      ok: false,
      validation: "MALFORMED",
      reason: "the installation root is not a usable absolute local directory",
    };
  }
  let stats: FileStats;
  try {
    stats = await fs.lstat(path);
  } catch (error) {
    if (isMissingError(error)) {
      return { ok: false, validation: "ROOT_UNAVAILABLE", reason: "the installation root does not exist" };
    }
    if (isAccessError(error)) {
      return {
        ok: false,
        validation: "ROOT_UNAVAILABLE",
        reason: "the installation root could not be read due to an access or sharing restriction",
      };
    }
    return { ok: false, validation: "ROOT_UNAVAILABLE", reason: "the installation root could not be inspected" };
  }
  if (stats.isSymbolicLink()) {
    return {
      ok: false,
      validation: "REPARSE_POINT",
      reason: "the installation root is a reparse point and is not followed",
    };
  }
  if (!stats.isDirectory()) {
    return {
      ok: false,
      validation: "MALFORMED",
      reason: "the installation root is not a directory",
    };
  }
  try {
    const canonical = await fs.realpath(path);
    return { ok: true, canonicalRoot: canonical };
  } catch {
    return { ok: false, validation: "ROOT_UNAVAILABLE", reason: "the installation root could not be resolved" };
  }
}

function isWithinRoot(canonicalRoot: string, candidate: string): boolean {
  const root = canonicalRoot.endsWith("\\") ? canonicalRoot : `${canonicalRoot}\\`;
  return candidate.toLowerCase().startsWith(root.toLowerCase());
}

type ParsedPowerShellResult = {
  status: string;
  subject: string | null;
  issuer: string | null;
  thumbprint: string | null;
  fileVersion: string | null;
  productVersion: string | null;
  productName: string | null;
  companyName: string | null;
};

function nullableString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function parsePowerShellResult(stdout: string): ParsedPowerShellResult | null {
  const text = stdout.replace(/^\uFEFF/, "").trim();
  if (text.length === 0) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const status = nullableString(record.status, 80);
  if (status === null) {
    return null;
  }
  return {
    status,
    subject: nullableString(record.subject, 300),
    issuer: nullableString(record.issuer, 300),
    thumbprint: nullableString(record.thumbprint, 128),
    fileVersion: nullableString(record.fileVersion, 120),
    productVersion: nullableString(record.productVersion, 120),
    productName: nullableString(record.productName, 200),
    companyName: nullableString(record.companyName, 200),
  };
}

export function mapEmulatorFileSignatureStatus(status: string): SignatureStatus {
  switch (status) {
    case "Valid":
      return "VALID";
    case "NotSigned":
      return "UNSIGNED";
    case "HashMismatch":
      return "INVALID";
    default:
      return "UNKNOWN";
  }
}

function signatureFromParsed(
  parsed: ParsedPowerShellResult,
  checkedAt: string,
): { signature: RawEmulatorFileRecord["signature"]; warning: ScanWarning | null } {
  if (parsed.status === "Error" || parsed.status === "Unavailable") {
    return {
      signature: {
        status: "UNAVAILABLE",
        method: "none",
        subject: null,
        issuer: null,
        thumbprint: null,
        rawStatus: parsed.status,
        checkedAt,
      },
      warning: null,
    };
  }
  const status = mapEmulatorFileSignatureStatus(parsed.status);
  const method: SignatureMethod = "windows-authenticode";
  return {
    signature: {
      status,
      method,
      subject: status === "UNSIGNED" ? null : parsed.subject,
      issuer: status === "UNSIGNED" ? null : parsed.issuer,
      thumbprint: status === "UNSIGNED" ? null : parsed.thumbprint,
      rawStatus: parsed.status,
      checkedAt,
    },
    warning: null,
  };
}

function versionInfoOf(parsed: ParsedPowerShellResult | null): EmulatorFileVersionInfo {
  return {
    fileVersion: parsed?.fileVersion ?? null,
    productVersion: parsed?.productVersion ?? null,
    productName: parsed?.productName ?? null,
    companyName: parsed?.companyName ?? null,
  };
}

/**
 * Streaming SHA-256 with a per-file timeout and external cancellation.
 * A completed hash is returned only when the whole stream closed cleanly and
 * the file's size/mtime did not change during the read.
 */
export const hashEmulatorFileWithStream: EmulatorFileHashFunction = async ({
  path,
  maxBytes,
  timeoutMs,
  signal,
}) => {
  throwIfAborted(signal);

  let before: FileStats;
  try {
    before = await lstat(path);
  } catch (error) {
    if (isMissingError(error)) {
      return { state: "FILE_UNAVAILABLE", value: null, note: "the file disappeared before hashing" };
    }
    if (isAccessError(error)) {
      return { state: "ACCESS_DENIED", value: null, note: "the file could not be opened for reading" };
    }
    return { state: "FAILED", value: null, note: "file metadata could not be read before hashing" };
  }

  return new Promise<EmulatorFileHashOutcome>((resolve) => {
    const hash = createHash("sha256");
    const local = new AbortController();
    let timedOut = false;
    let settled = false;
    let bytes = 0;

    const finish = (outcome: EmulatorFileHashOutcome): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
      resolve(outcome);
    };

    const failFromError = (error: unknown): void => {
      if (signal?.aborted) {
        finish({ state: "CANCELLED", value: null, note: "the scan was cancelled" });
        return;
      }
      if (timedOut) {
        finish({ state: "TIMED_OUT", value: null, note: "hashing exceeded the configured timeout" });
        return;
      }
      if (isAccessError(error)) {
        finish({ state: "ACCESS_DENIED", value: null, note: "the file could not be read" });
        return;
      }
      if (isMissingError(error)) {
        finish({ state: "FILE_UNAVAILABLE", value: null, note: "the file disappeared during hashing" });
        return;
      }
      finish({ state: "FAILED", value: null, note: "hashing failed unexpectedly" });
    };

    const onExternalAbort = (): void => {
      local.abort();
      try {
        stream.destroy();
      } catch {
        // The stream is already finished.
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      local.abort();
      try {
        stream.destroy();
      } catch {
        // The stream is already finished.
      }
    }, Math.max(1, timeoutMs));

    if (signal?.aborted) {
      finish({ state: "CANCELLED", value: null, note: "the scan was cancelled" });
      return;
    }
    signal?.addEventListener("abort", onExternalAbort, { once: true });

    const stream = createReadStream(path, { highWaterMark: HASH_READ_CHUNK_BYTES });
    stream.on("data", (chunk: Buffer | string) => {
      if (local.signal.aborted) {
        return;
      }
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      bytes += buffer.byteLength;
      if (bytes > maxBytes) {
        local.abort();
        try {
          stream.destroy();
        } catch {
          // The stream is already finished.
        }
        finish({
          state: "SIZE_LIMIT_EXCEEDED",
          value: null,
          note: "the file exceeded the configured hashing safety limit while being read",
        });
        return;
      }
      hash.update(buffer);
    });
    stream.on("error", failFromError);
    stream.on("close", async () => {
      if (settled) {
        return;
      }
      if (signal?.aborted) {
        finish({ state: "CANCELLED", value: null, note: "the scan was cancelled" });
        return;
      }
      if (timedOut) {
        finish({ state: "TIMED_OUT", value: null, note: "hashing exceeded the configured timeout" });
        return;
      }
      try {
        const after = await lstat(path);
        if (
          after.size !== before.size ||
          after.mtimeMs !== before.mtimeMs ||
          bytes !== before.size
        ) {
          finish({
            state: "CHANGED_DURING_COLLECTION",
            value: null,
            note: "file size or modification time changed while hashing; the hash was discarded",
          });
          return;
        }
      } catch (error) {
        failFromError(error);
        return;
      }
      finish({ state: "COMPUTED", value: hash.digest("hex") });
    });
  });
};

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(concurrency, items.length)) },
    async () => {
      while (true) {
        const index = next;
        next += 1;
        if (index >= items.length) {
          return;
        }
        const item = items[index];
        if (item === undefined) {
          return;
        }
        results[index] = await worker(item, index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

type FileInspection = {
  hash: RawEmulatorFileRecord["hash"];
  signature: RawEmulatorFileRecord["signature"];
  versionInfo: EmulatorFileVersionInfo;
  limitations: string[];
  warnings: ScanWarning[];
};

function selectedLabel(installation: EmulatorInstallationEvidence, relativePath: string): string {
  return `${FAMILY_LABELS[installation.family]} file "${relativePath}"`;
}

/**
 * Read-only Windows emulator file collector. Files are selected from a fixed
 * configuration beneath the discovered installation root, opened only for
 * streaming reads, and never executed or loaded.
 */
export function createWindowsEmulatorFileCollector(
  options: EmulatorFileCollectorOptions = {},
): EmulatorFileCollector {
  const rules = options.rules ?? DEFAULT_EMULATOR_FILE_RULES;
  const runner = options.runner ?? createPowerShellRunner();
  const fileSystem = options.fileSystem ?? DEFAULT_FILE_SYSTEM;
  const hashFile = options.hashFile ?? hashEmulatorFileWithStream;
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_EMULATOR_FILE_BYTES;
  const hashTimeoutMs = options.hashTimeoutMs ?? DEFAULT_EMULATOR_HASH_TIMEOUT_MS;
  const signatureTimeoutMs = options.signatureTimeoutMs ?? DEFAULT_EMULATOR_SIGNATURE_TIMEOUT_MS;
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_EMULATOR_FILE_CONCURRENCY);
  const now = options.now ?? (() => new Date());

  return {
    provenance: "windows-native",
    scannerVersion: EMULATOR_FILE_COLLECTOR_VERSION,
    async collectEmulatorFiles({
      installations,
      context,
    }: {
      installations: readonly EmulatorInstallationEvidence[];
      context: CollectionContext;
    }): Promise<RawEmulatorFileCollection> {
      throwIfAborted(context.signal);
      const warnings: ScanWarning[] = [];
      const limitations: string[] = [];
      // Phase 3E: the records are collected per selection index, so the
      // evidence order is deterministic even though the files are inspected
      // concurrently. A shared push order depended on completion timing.
      const recordsByIndex = new Map<number, RawEmulatorFileRecord>();
      const { selections, skippedInstallations, truncated } = selectEmulatorFiles(installations, rules);

      for (const installation of skippedInstallations) {
        limitations.push(
          `${installation.productName} installation has no confirmed install path; its configured files were not inspected.`,
        );
      }
      if (truncated) {
        limitations.push(
          `File selection was capped at ${MAX_EMULATOR_FILES_PER_SCAN} entries; additional configured files were not inspected.`,
        );
      }
      if (installations.length === 0) {
        limitations.push(
          "No supported emulator installation was discovered, so no emulator files were inspected.",
        );
      }

      const roots = new Map<string, RootResolution>();
      for (const installation of installations) {
        if (!roots.has(installation.evidenceId)) {
          roots.set(
            installation.evidenceId,
            await resolveInstallationRoot(installation, fileSystem),
          );
        }
      }

      const inspections = new Map<string, Promise<FileInspection>>();
      const inspectOne = async (
        selection: EmulatorFileSelection,
        index: number,
      ): Promise<void> => {
        throwIfAborted(context.signal);
        const installation = selection.installation;
        const installId = installation.evidenceId;
        const relativeLabel = selectedLabel(installation, selection.relativePath);
        const segments = parseRelativeSelectionPath(selection.relativePath);
        const root = roots.get(installId);

        if (root === undefined || !root.ok) {
          const validation = root?.ok === false ? root.validation : "ROOT_UNAVAILABLE";
          const reason = root?.ok === false ? root.reason : "the installation root is unavailable";
          const rootMissing = validation === "ROOT_UNAVAILABLE";
          recordsByIndex.set(index, {
            installationEvidenceId: installId,
            family: installation.family,
            relativePath: selection.relativePath,
            path: null,
            pathValidation: validation,
            exists: rootMissing ? false : null,
            isRegularFile: false,
            fileSizeBytes: null,
            createdAt: null,
            modifiedAt: null,
            hash: {
              algorithm: "sha256",
              value: null,
              state: rootMissing ? "FILE_UNAVAILABLE" : "FAILED",
              note: reason,
            },
            signature: {
              status: rootMissing ? "FILE_MISSING" : "UNAVAILABLE",
              method: "none",
              subject: null,
              issuer: null,
              thumbprint: null,
              rawStatus: null,
              checkedAt: now().toISOString(),
            },
            versionInfo: versionInfoOf(null),
            collectedAt: now().toISOString(),
            limitations: [`The file was not inspected because ${reason}.`],
          });
          warnings.push(
            rootMissing
              ? warning(
                  "EMULATOR_FILE_UNAVAILABLE",
                  `${relativeLabel} was not found because the installation root does not exist.`,
                )
              : warning(
                  "EMULATOR_FILE_PATH_REJECTED",
                  `${relativeLabel} was skipped because ${reason}.`,
                ),
          );
          return;
        }

        if (segments === null) {
          recordsByIndex.set(index, {
            installationEvidenceId: installId,
            family: installation.family,
            relativePath: selection.relativePath,
            path: null,
            pathValidation: "MALFORMED",
            exists: null,
            isRegularFile: false,
            fileSizeBytes: null,
            createdAt: null,
            modifiedAt: null,
            hash: {
              algorithm: "sha256",
              value: null,
              state: "FAILED",
              note: "the configured relative path is malformed",
            },
            signature: {
              status: "UNAVAILABLE",
              method: "none",
              subject: null,
              issuer: null,
              thumbprint: null,
              rawStatus: null,
              checkedAt: now().toISOString(),
            },
            versionInfo: versionInfoOf(null),
            collectedAt: now().toISOString(),
            limitations: ["The configured relative path is malformed, so the file was not inspected."],
          });
          warnings.push(
            warning(
              "EMULATOR_FILE_PATH_REJECTED",
              `${relativeLabel} was skipped because its configured path is malformed.`,
            ),
          );
          return;
        }

        const joined = join(root.canonicalRoot, ...segments);
        const normalizedRelative = segments.join("\\");
        const collectedAt = now().toISOString();
        const baseRecord = (): RawEmulatorFileRecord => ({
          installationEvidenceId: installId,
          family: installation.family,
          relativePath: normalizedRelative,
          path: joined,
          pathValidation: "WITHIN_ROOT",
          exists: null,
          isRegularFile: false,
          fileSizeBytes: null,
          createdAt: null,
          modifiedAt: null,
          hash: { algorithm: "sha256", value: null, state: "FAILED" },
          signature: {
            status: "UNAVAILABLE",
            method: "none",
            subject: null,
            issuer: null,
            thumbprint: null,
            rawStatus: null,
            checkedAt: collectedAt,
          },
          versionInfo: versionInfoOf(null),
          collectedAt,
          limitations: [],
        });

        let stats: FileStats;
        try {
          stats = await fileSystem.lstat(joined);
        } catch (error) {
          if (isMissingError(error)) {
            const record = baseRecord();
            record.exists = false;
            record.hash = {
              algorithm: "sha256",
              value: null,
              state: "FILE_UNAVAILABLE",
              note: "the file was not present at the expected installation path",
            };
            record.signature.status = "FILE_MISSING";
            record.limitations = ["The selected file was not present at the expected installation path."];
            recordsByIndex.set(index, record);
            warnings.push(
              warning("EMULATOR_FILE_UNAVAILABLE", `${relativeLabel} was not present.`),
            );
            return;
          }
          const access = isAccessError(error);
          const record = baseRecord();
          record.exists = null;
          // A junction under the root makes lstat fail instead of exposing the
          // outside target; never label an unresolved path as within-root.
          if (!access) {
            record.pathValidation = "OUTSIDE_ROOT";
            record.path = null;
          }
          record.hash = {
            algorithm: "sha256",
            value: null,
            state: access ? "ACCESS_DENIED" : "FAILED",
            note: access
              ? "the file or its metadata could not be read"
              : "file metadata could not be read",
          };
          record.signature = {
            ...record.signature,
            status: access ? "ACCESS_DENIED" : "UNAVAILABLE",
          };
          record.limitations = [
            access
              ? "The file could not be read due to an access or sharing restriction."
              : "File metadata could not be read for this file.",
          ];
          recordsByIndex.set(index, record);
          warnings.push(
            warning(
              access ? "EMULATOR_FILE_ACCESS_DENIED" : "EMULATOR_FILE_HASH_FAILED",
              access
                ? `${relativeLabel} could not be read (access or sharing violation).`
                : `${relativeLabel} metadata could not be read.`,
            ),
          );
          return;
        }

        const beforeRecord = baseRecord();
        beforeRecord.exists = true;
        beforeRecord.isRegularFile = stats.isFile();
        beforeRecord.fileSizeBytes = stats.size;
        beforeRecord.createdAt =
          Number.isFinite(stats.birthtimeMs) && stats.birthtimeMs > 0
            ? new Date(stats.birthtimeMs).toISOString()
            : null;
        beforeRecord.modifiedAt =
          Number.isFinite(stats.mtimeMs) && stats.mtimeMs > 0
            ? new Date(stats.mtimeMs).toISOString()
            : null;

        if (stats.isSymbolicLink()) {
          beforeRecord.pathValidation = "REPARSE_POINT";
          beforeRecord.path = null;
          beforeRecord.isRegularFile = false;
          beforeRecord.hash = {
            algorithm: "sha256",
            value: null,
            state: "FAILED",
            note: "the selected file is a reparse point and was not followed",
          };
          beforeRecord.limitations = ["The selected file is a reparse point and was not followed."];
          recordsByIndex.set(index, beforeRecord);
          warnings.push(
            warning(
              "EMULATOR_FILE_PATH_REJECTED",
              `${relativeLabel} is a reparse point and was not inspected.`,
            ),
          );
          return;
        }

        if (!stats.isFile()) {
          beforeRecord.hash = {
            algorithm: "sha256",
            value: null,
            state: "FAILED",
            note: "the selected path is not a regular file",
          };
          beforeRecord.limitations = ["The selected path is not a regular file, so it was not hashed."];
          recordsByIndex.set(index, beforeRecord);
          warnings.push(
            warning("EMULATOR_FILE_HASH_FAILED", `${relativeLabel} is not a regular file.`),
          );
          return;
        }

        let canonicalFile: string;
        try {
          canonicalFile = await fileSystem.realpath(joined);
        } catch (error) {
          const access = isAccessError(error);
          const record = baseRecord();
          record.exists = true;
          record.isRegularFile = access;
          record.fileSizeBytes = stats.size;
          // A junction under the root makes realpath fail instead of returning
          // the outside target; never label an unresolved path as within-root.
          if (!access) {
            record.pathValidation = "OUTSIDE_ROOT";
            record.path = null;
          }
          record.hash = {
            algorithm: "sha256",
            value: null,
            state: access ? "ACCESS_DENIED" : "FAILED",
            note: "the file path could not be resolved safely",
          };
          record.signature = {
            ...record.signature,
            status: access ? "ACCESS_DENIED" : "UNAVAILABLE",
          };
          record.limitations = ["The file path could not be resolved safely, so the file was not read."];
          recordsByIndex.set(index, record);
          warnings.push(
            warning(
              access ? "EMULATOR_FILE_ACCESS_DENIED" : "EMULATOR_FILE_PATH_REJECTED",
              `${relativeLabel} could not be resolved within its installation root.`,
            ),
          );
          return;
        }

        if (!isWithinRoot(root.canonicalRoot, canonicalFile)) {
          beforeRecord.pathValidation = "OUTSIDE_ROOT";
          beforeRecord.path = null;
          beforeRecord.isRegularFile = false;
          beforeRecord.hash = {
            algorithm: "sha256",
            value: null,
            state: "FAILED",
            note: "the resolved file path left the approved installation root",
          };
          beforeRecord.limitations = [
            "The file resolves outside the approved installation root and was not inspected.",
          ];
          recordsByIndex.set(index, beforeRecord);
          warnings.push(
            warning(
              "EMULATOR_FILE_PATH_REJECTED",
              `${relativeLabel} resolves outside its installation root and was not inspected.`,
            ),
          );
          return;
        }

        const cacheKey = canonicalFile.toLowerCase();
        let pending = inspections.get(cacheKey);
        if (pending === undefined) {
          pending = inspectFileContents({
            canonicalFile,
            joined,
            sizes: { size: stats.size },
            maxFileBytes,
            hashTimeoutMs,
            signatureTimeoutMs,
            context,
            runner,
            hashFile,
            now,
          });
          inspections.set(cacheKey, pending);
          warnings.push(...(await pending).warnings);
        }
        const inspection = await pending;

        recordsByIndex.set(index, {
          ...beforeRecord,
          hash: inspection.hash,
          signature: inspection.signature,
          versionInfo: inspection.versionInfo,
          limitations: [...(beforeRecord.limitations ?? []), ...inspection.limitations].slice(0, 12),
        });
      };

      await mapWithConcurrency(selections, concurrency, async (selection, index) => {
        await inspectOne(selection, index);
        return null;
      });

      limitations.push(
        "File hashes are SHA-256 of the complete file content; a hash or a valid signature is not proof of trustworthiness or version appropriateness.",
      );
      limitations.push(
        "Authenticode results reflect local Windows trust and revocation configuration at collection time.",
      );
      limitations.push(
        "Before/after size and modification-time checks reduce, but do not eliminate, concurrent-modification risk.",
      );

      const records = [...recordsByIndex.entries()]
        .sort((left, right) => left[0] - right[0])
        .map(([, record]) => record);

      return {
        records,
        installationsConsidered: installations.length,
        filesSelected: selections.length,
        filesInspected: records.length,
        warnings,
        limitations: [...new Set(limitations)].slice(0, 20),
      };
    },
  };
}

async function inspectFileContents(input: {
  canonicalFile: string;
  joined: string;
  sizes: { size: number };
  maxFileBytes: number;
  hashTimeoutMs: number;
  signatureTimeoutMs: number;
  context: CollectionContext;
  runner: PowerShellRunner;
  hashFile: EmulatorFileHashFunction;
  now: () => Date;
}): Promise<FileInspection> {
  const {
    canonicalFile,
    joined,
    sizes,
    maxFileBytes,
    hashTimeoutMs,
    signatureTimeoutMs,
    context,
    runner,
    hashFile,
    now,
  } = input;
  const warnings: ScanWarning[] = [];
  const limitations: string[] = [];

  let hash: RawEmulatorFileRecord["hash"] = {
    algorithm: "sha256",
    value: null,
    state: "FAILED",
  };

  if (sizes.size > maxFileBytes) {
    hash = {
      algorithm: "sha256",
      value: null,
      state: "SIZE_LIMIT_EXCEEDED",
      note: "the file exceeds the configured hashing safety limit",
    };
    limitations.push(
      "The file exceeds the configured hashing safety limit, so hashing and signature verification were skipped.",
    );
    warnings.push(
      warning(
        "EMULATOR_FILE_SIZE_LIMIT",
        "An emulator file exceeded the configured hashing safety limit and was not hashed.",
      ),
    );
    return {
      hash,
      signature: {
        status: "UNAVAILABLE",
        method: "none",
        subject: null,
        issuer: null,
        thumbprint: null,
        rawStatus: null,
        checkedAt: now().toISOString(),
      },
      versionInfo: versionInfoOf(null),
      limitations,
      warnings,
    };
  }

  const hashed = await hashFile({
    path: canonicalFile,
    maxBytes: maxFileBytes,
    timeoutMs: hashTimeoutMs,
    signal: context.signal,
  });
  throwIfAborted(context.signal);
  if (hashed.state === "CANCELLED") {
    throw abortError();
  }
  hash = {
    algorithm: "sha256",
    value: hashed.state === "COMPUTED" ? hashed.value : null,
    state: hashed.state,
  };
  if (hashed.note !== undefined && hashed.note !== null) {
    hash.note = hashed.note.slice(0, 300);
  }
  switch (hashed.state) {
    case "CHANGED_DURING_COLLECTION":
      warnings.push(
        warning(
          "EMULATOR_FILE_CHANGED",
          "An emulator file changed while it was being hashed; the hash was discarded.",
        ),
      );
      limitations.push(
        "The file changed during hashing, so no SHA-256 value is reported for this observation.",
      );
      break;
    case "TIMED_OUT":
      warnings.push(
        warning("EMULATOR_FILE_TIMEOUT", "Hashing an emulator file exceeded the configured timeout."),
      );
      limitations.push("Hashing exceeded the configured timeout, so no SHA-256 value is reported.");
      break;
    case "ACCESS_DENIED":
      warnings.push(
        warning("EMULATOR_FILE_ACCESS_DENIED", "An emulator file could not be read for hashing."),
      );
      limitations.push("The file could not be read due to an access or sharing restriction.");
      break;
    case "FILE_UNAVAILABLE":
      warnings.push(
        warning("EMULATOR_FILE_UNAVAILABLE", "An emulator file disappeared before it could be hashed."),
      );
      limitations.push("The file was unavailable while hashing, so no SHA-256 value is reported.");
      break;
    case "SIZE_LIMIT_EXCEEDED":
      warnings.push(
        warning("EMULATOR_FILE_SIZE_LIMIT", "An emulator file exceeded the configured hashing safety limit."),
      );
      limitations.push("The file exceeded the hashing safety limit; no SHA-256 value is reported.");
      break;
    case "FAILED":
      warnings.push(
        warning("EMULATOR_FILE_HASH_FAILED", "An emulator file could not be hashed for a documented reason."),
      );
      limitations.push("Hashing failed for a documented reason, so no SHA-256 value is reported.");
      break;
    case "COMPUTED":
      break;
  }

  let signature: RawEmulatorFileRecord["signature"] = {
    status: "UNAVAILABLE",
    method: "none",
    subject: null,
    issuer: null,
    thumbprint: null,
    rawStatus: null,
    checkedAt: now().toISOString(),
  };
  let versionInfo = versionInfoOf(null);

  if (hashed.state === "FILE_UNAVAILABLE") {
    signature = { ...signature, status: "FILE_MISSING" };
    return { hash, signature, versionInfo, limitations, warnings };
  }
  if (hashed.state === "ACCESS_DENIED") {
    signature = { ...signature, status: "ACCESS_DENIED" };
    return { hash, signature, versionInfo, limitations, warnings };
  }

  try {
    const result = await runner.run(EMULATOR_FILE_QUERY_SCRIPT, {
      timeoutMs: signatureTimeoutMs,
      signal: context.signal,
      env: { DYNIX_TRACE_EMULATOR_FILE_TARGET: joined },
    });
    throwIfAborted(context.signal);
    if (!result.ok) {
      warnings.push(
        warning(
          "EMULATOR_FILE_SIGNATURE_UNAVAILABLE",
          "Authenticode verification was unavailable for an emulator file.",
        ),
      );
      limitations.push(
        "Windows could not verify the file signature, so no signature result is reported.",
      );
      return { hash, signature, versionInfo, limitations, warnings };
    }
    const parsed = parsePowerShellResult(result.stdout);
    if (parsed === null) {
      warnings.push(
        warning(
          "EMULATOR_FILE_SIGNATURE_UNAVAILABLE",
          "Authenticode verification returned an unreadable result for an emulator file.",
        ),
      );
      limitations.push("The signature verification output could not be interpreted.");
      return { hash, signature, versionInfo, limitations, warnings };
    }
    const checkedAt = now().toISOString();
    const mapped = signatureFromParsed(parsed, checkedAt);
    signature = mapped.signature;
    if (mapped.warning !== null) {
      warnings.push(mapped.warning);
    }
    versionInfo = versionInfoOf(parsed);
    if (signature.status === "UNAVAILABLE") {
      warnings.push(
        warning(
          "EMULATOR_FILE_SIGNATURE_UNAVAILABLE",
          "Windows could not produce a signature result for an emulator file.",
        ),
      );
      limitations.push("Signature verification was unavailable for this file.");
    } else if (signature.status === "UNKNOWN") {
      limitations.push(
        `Authenticode returned "${signature.rawStatus ?? "UnknownError"}", which is preserved without treating it as a valid or cryptographically invalid signature.`,
      );
    } else if (signature.status === "INVALID") {
      limitations.push(
        "The Authenticode hash does not match the signed content; this is not by itself a conclusion about the file's purpose.",
      );
    }
    if (
      versionInfo.fileVersion === null &&
      versionInfo.productVersion === null &&
      versionInfo.productName === null &&
      versionInfo.companyName === null
    ) {
      limitations.push("File version resources were not available for this file.");
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    warnings.push(
      warning(
        "EMULATOR_FILE_SIGNATURE_UNAVAILABLE",
        "Authenticode verification failed for an emulator file.",
      ),
    );
    limitations.push("Signature verification failed for a documented reason.");
  }

  return { hash, signature, versionInfo, limitations, warnings };
}
