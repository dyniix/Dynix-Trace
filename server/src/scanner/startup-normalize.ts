import { createHash } from "node:crypto";
import { homedir } from "node:os";
import {
  STARTUP_SOURCE_NAMES,
  type CollectorProvenance,
  type ScanWarning,
  type StartupEntry,
  type StartupInspection,
  type StartupSourceStatusEntry,
  type StartupTargetScope,
} from "./contracts.ts";
import type { RawStartupEntry, RawStartupInspection } from "./ports.ts";

export const MAX_STARTUP_ENTRIES = 500;
const MAX_COMMAND_LENGTH = 1000;
const MAX_ARGUMENTS_LENGTH = 600;
const MAX_PATH_LENGTH = 500;
const PROFILE_PATH_PATTERN = /([A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"';]+)/gi;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/g;
const TRAVERSAL_PATTERN = /(^|[\\/])\.\.($|[\\/])/;
const SAFE_ENV_PREFIX = /^%[A-Za-z_][A-Za-z0-9_()]*%[\\/]/;

function sanitizeText(
  value: string | null | undefined,
  maxLength: number,
  home: string | null,
): string | null {
  if (typeof value !== "string") {
    return null;
  }
  let text = value.replace(CONTROL_CHARACTER_PATTERN, " ").replace(/\s+/g, " ").trim();
  if (text.length === 0) {
    return null;
  }
  if (home !== null && home.length > 0) {
    const escaped = home.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(escaped, "gi"), "%USERPROFILE%");
  }
  text = text.replace(PROFILE_PATH_PATTERN, "%USERPROFILE%");
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function warning(code: ScanWarning["code"], message: string, occurrences = 1): ScanWarning {
  return { code, message: message.slice(0, 300), occurrences };
}

function mergeWarnings(warnings: readonly ScanWarning[]): ScanWarning[] {
  const merged = new Map<string, ScanWarning>();
  for (const item of warnings) {
    if (typeof item.code !== "string" || typeof item.message !== "string") {
      continue;
    }
    const message = item.message.trim().slice(0, 300);
    if (message.length === 0) {
      continue;
    }
    const key = `${item.code}\u0000${message}`;
    const occurrences =
      Number.isInteger(item.occurrences) && item.occurrences > 0 ? item.occurrences : 1;
    const existing = merged.get(key);
    if (existing === undefined) {
      merged.set(key, { code: item.code, message, occurrences: Math.min(occurrences, 10000) });
    } else {
      existing.occurrences = Math.min(existing.occurrences + occurrences, 10000);
    }
  }
  return [...merged.values()].slice(0, 50);
}

function uniqueLimitations(limitations: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const limitation of limitations) {
    if (typeof limitation !== "string") {
      continue;
    }
    const text = limitation.trim().slice(0, 300);
    if (text.length === 0 || seen.has(text)) {
      continue;
    }
    seen.add(text);
    result.push(text);
    if (result.length >= 20) {
      break;
    }
  }
  return result;
}

function asIsoTimestamp(value: string | null | undefined): string | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Redacts common credential-bearing arguments while retaining enough of the
 * command for a human to understand what would run. It never expands or
 * evaluates the command.
 */
export function redactStartupCommand(command: string): { value: string; redacted: boolean } {
  let value = command;
  let redacted = false;
  const replace = (pattern: RegExp, replacement: string): void => {
    const next = value.replace(pattern, replacement);
    if (next !== value) {
      redacted = true;
      value = next;
    }
  };
  replace(
    /\bauthorization\s*[=:]\s*bearer\s+[A-Za-z0-9._~+/-]+=*/gi,
    "Authorization: [REDACTED]",
  );
  replace(
    /(\b(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|authorization|credential|session[_-]?id|cookie)\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s"']+)/gi,
    "$1[REDACTED]",
  );
  replace(
    /(--?(?:password|passwd|pwd|token|secret|api[-_]?key|access[-_]?key|authorization|credential)\s+)("[^"]*"|'[^']*'|\S+)/gi,
    "$1[REDACTED]",
  );
  replace(/(\bbearer\s+)[A-Za-z0-9._~+/-]+=*/gi, "$1[REDACTED]");
  replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/gi, "$1[REDACTED]@");
  return { value, redacted };
}

function classifyPath(path: string): StartupTargetScope {
  const trimmed = path.trim();
  if (trimmed.length === 0) {
    return "UNRESOLVED";
  }
  if (CONTROL_CHARACTER_PATTERN.test(trimmed)) {
    CONTROL_CHARACTER_PATTERN.lastIndex = 0;
    return "OUTSIDE_SCOPE";
  }
  CONTROL_CHARACTER_PATTERN.lastIndex = 0;
  if (TRAVERSAL_PATTERN.test(trimmed)) {
    return "OUTSIDE_SCOPE";
  }
  if (/^(?:\\\\|\/\/)/.test(trimmed)) {
    return "OUTSIDE_SCOPE";
  }
  if (/^[A-Za-z]:[\\/]/.test(trimmed)) {
    return "LOCAL_ABSOLUTE";
  }
  if (SAFE_ENV_PREFIX.test(trimmed)) {
    return "LOCAL_ABSOLUTE";
  }
  return "OUTSIDE_SCOPE";
}

function splitCommand(command: string): { path: string | null; argumentsText: string | null } {
  const trimmed = command.trim();
  if (trimmed.startsWith('"')) {
    const closing = trimmed.indexOf('"', 1);
    if (closing === -1) {
      return { path: null, argumentsText: null };
    }
    const path = trimmed.slice(1, closing).trim();
    const argumentsText = trimmed.slice(closing + 1).trim();
    return {
      path: path.length > 0 ? path : null,
      argumentsText: argumentsText.length > 0 ? argumentsText : null,
    };
  }
  const match = /^(\S+)(?:\s+([\s\S]+))?$/.exec(trimmed);
  if (match === null) {
    return { path: null, argumentsText: null };
  }
  const first = match[1] ?? "";
  const rest = match[2]?.trim() ?? "";
  const hasExecutableExtension = /\.(?:exe|com|bat|cmd|ps1|vbs|js|jar|lnk)$/i.test(first);
  const pathShaped =
    /^[A-Za-z]:[\\/]/.test(first) ||
    SAFE_ENV_PREFIX.test(first) ||
    /^(?:\.\.?[\\/]|[\\/])/.test(first);
  if (!hasExecutableExtension || !pathShaped) {
    return { path: null, argumentsText: trimmed };
  }
  return { path: first, argumentsText: rest.length > 0 ? rest : null };
}

export type ParsedStartupCommand = {
  command: string | null;
  executablePath: string | null;
  arguments: string | null;
  workingDirectory: string | null;
  targetScope: StartupTargetScope;
  parseStatus: StartupEntry["parseStatus"];
  redacted: boolean;
};

/**
 * Conservative command parsing for untrusted startup values. The parser only
 * recognises a quoted path or an unquoted token that is unambiguously an
 * absolute executable path. Everything else is preserved as unresolved text;
 * no token is executed, expanded or used as a filesystem lookup.
 */
export function parseStartupCommand(
  rawCommand: string | null | undefined,
  rawPath: string | null | undefined,
  rawArguments: string | null | undefined,
  rawWorkingDirectory: string | null | undefined,
  home: string | null = homedir(),
): ParsedStartupCommand {
  const hadControlCharacters = [rawCommand, rawPath, rawArguments, rawWorkingDirectory].some(
    (value) => typeof value === "string" && CONTROL_CHARACTER_PATTERN.test(value),
  );
  CONTROL_CHARACTER_PATTERN.lastIndex = 0;
  const commandText = sanitizeText(rawCommand, MAX_COMMAND_LENGTH, home);
  const commandRedaction = commandText === null ? null : redactStartupCommand(commandText);
  const command = commandRedaction?.value ?? null;
  const workingDirectory = sanitizeText(rawWorkingDirectory, MAX_PATH_LENGTH, home);

  const pathHint = sanitizeText(rawPath, MAX_PATH_LENGTH, home);
  let argumentsText = sanitizeText(rawArguments, MAX_ARGUMENTS_LENGTH, home);
  let pathCandidate = pathHint;
  if (pathCandidate === null && command !== null) {
    const split = splitCommand(command);
    pathCandidate = sanitizeText(split.path, MAX_PATH_LENGTH, home);
    if (argumentsText === null) {
      argumentsText = sanitizeText(split.argumentsText, MAX_ARGUMENTS_LENGTH, home);
    }
  }
  const argumentsRedaction =
    argumentsText === null ? null : redactStartupCommand(argumentsText);
  const safeArguments = argumentsRedaction?.value ?? null;

  let targetScope = pathCandidate === null ? "UNRESOLVED" : classifyPath(pathCandidate);
  let parseStatus: StartupEntry["parseStatus"] =
    pathCandidate === null ? "UNRESOLVED" : "PARSED";
  if (pathCandidate !== null && targetScope === "OUTSIDE_SCOPE") {
    parseStatus = "UNSAFE";
  }
  if (pathCandidate === null && command !== null) {
    parseStatus = "UNRESOLVED";
  }
  if (pathCandidate === null && command === null) {
    targetScope = "UNRESOLVED";
    parseStatus = "UNRESOLVED";
  }
  if (hadControlCharacters) {
    targetScope = "OUTSIDE_SCOPE";
    parseStatus = "UNSAFE";
  }

  return {
    command,
    executablePath: parseStatus === "PARSED" ? pathCandidate : null,
    arguments: safeArguments,
    workingDirectory,
    targetScope,
    parseStatus,
    redacted: (commandRedaction?.redacted ?? false) || (argumentsRedaction?.redacted ?? false),
  };
}

const DEFAULT_SOURCE_API: Record<RawStartupEntry["category"], string> = {
  REGISTRY_RUN: "PowerShell/Registry",
  REGISTRY_RUNONCE: "PowerShell/Registry",
  STARTUP_FOLDER: "PowerShell/StartupFolder",
  SCHEDULED_TASK: "PowerShell/Get-ScheduledTask",
};

function entryKey(entry: StartupEntry): string {
  return [
    entry.source,
    entry.category,
    entry.entryType,
    entry.location,
    entry.name,
    entry.command ?? "",
    entry.executablePath ?? "",
    entry.arguments ?? "",
  ].join("\u0000");
}

function stableEntryId(scanId: string, entry: StartupEntry): string {
  const digest = createHash("sha256").update(entryKey(entry)).digest("hex").slice(0, 20);
  return `${scanId.slice(0, 48)}:startup:${digest}`;
}

function normalizeEntry(
  raw: RawStartupEntry,
  options: { scanId: string; inspectedAt: string; home: string | null; index: number },
): { entry: StartupEntry | null; warnings: ScanWarning[] } {
  const warnings: ScanWarning[] = [];
  const limitations = [...(raw.limitations ?? [])];
  const name = sanitizeText(raw.name, 260, options.home) ?? `(unnamed entry ${options.index + 1})`;
  const location = sanitizeText(raw.location, 300, options.home);
  if (location === null) {
    warnings.push(
      warning("STARTUP_ENTRY_INVALID", "A startup entry without a usable source location was excluded."),
    );
    return { entry: null, warnings };
  }
  if (!STARTUP_SOURCE_NAMES.includes(raw.source)) {
    warnings.push(
      warning("STARTUP_QUERY_INVALID", "A startup entry carried an unknown source and was excluded."),
    );
    return { entry: null, warnings };
  }

  const parsed = parseStartupCommand(
    raw.command ?? null,
    raw.executablePath ?? null,
    raw.arguments ?? null,
    raw.workingDirectory ?? null,
    options.home,
  );
  if (parsed.redacted) {
    warnings.push(
      warning(
        "STARTUP_COMMAND_REDACTED",
        "Sensitive credential-like argument values were redacted from startup evidence.",
      ),
    );
    limitations.push(
      "Credential-like argument values were redacted; the stored command is not byte-for-byte complete.",
    );
  }
  if (parsed.parseStatus === "UNRESOLVED") {
    warnings.push(
      warning(
        "STARTUP_PARSE_UNRESOLVED",
        "One or more startup commands could not be parsed conservatively; no executable was inferred.",
      ),
    );
    limitations.push(
      "The command was preserved as untrusted text; it was neither executed nor expanded, and no executable path was inferred.",
    );
  }
  if (parsed.parseStatus === "UNSAFE") {
    limitations.push(
      "The command target is outside the approved local-path scope or contains unsafe path syntax; it was not followed.",
    );
  }
  if (raw.collectionStatus === "BROKEN") {
    warnings.push(
      warning("STARTUP_SHORTCUT_BROKEN", "A Startup-folder shortcut had no readable target."),
    );
  }

  const collectionStatus =
    raw.collectionStatus ??
    (parsed.command === null ? "UNREADABLE" : parsed.parseStatus === "UNRESOLVED" ? "PARTIAL" : "COLLECTED");
  const modifiedAt = asIsoTimestamp(raw.modifiedAt);
  const fileSizeBytes =
    typeof raw.fileSizeBytes === "number" &&
    Number.isFinite(raw.fileSizeBytes) &&
    raw.fileSizeBytes >= 0
      ? Math.min(Math.trunc(raw.fileSizeBytes), 1_000_000_000_000)
      : null;

  const entry: StartupEntry = {
    entryId: "",
    scanId: options.scanId,
    source: raw.source,
    category: raw.category,
    entryType: raw.entryType,
    name,
    location,
    command: parsed.command,
    executablePath: parsed.executablePath,
    arguments: parsed.arguments,
    workingDirectory: parsed.workingDirectory,
    targetScope: parsed.targetScope,
    parseStatus: parsed.parseStatus,
    collectionStatus,
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : null,
    triggerSummary: sanitizeText(raw.triggerSummary ?? null, 300, options.home),
    fileSizeBytes,
    modifiedAt,
    sourceApi:
      sanitizeText(raw.sourceApi ?? null, 80, options.home) ??
      DEFAULT_SOURCE_API[raw.category] ??
      "PowerShell/Startup",
    collectedAt: asIsoTimestamp(raw.collectedAt) ?? options.inspectedAt,
    limitations: uniqueLimitations(limitations).slice(0, 12),
  };
  entry.entryId = stableEntryId(options.scanId, entry);
  return { entry, warnings };
}

function statusForSource(
  raw: readonly RawStartupInspection["sourceStatuses"][number][],
  home: string | null,
): StartupSourceStatusEntry[] {
  const bySource = new Map<string, StartupSourceStatusEntry>();
  for (const item of raw) {
    if (bySource.has(item.source)) {
      continue;
    }
    bySource.set(item.source, {
      source: item.source,
      status: item.status,
      detail: sanitizeText(item.detail ?? null, 300, home),
    });
  }
  return STARTUP_SOURCE_NAMES.map((source) => {
    return (
      bySource.get(source) ?? {
        source,
        status: "NOT_CHECKED" as const,
        detail: "This startup source was not queried in this scan.",
      }
    );
  });
}

function inspectionStatus(
  sources: readonly StartupSourceStatusEntry[],
): StartupInspection["status"] {
  if (sources.length > 0 && sources.every((source) => source.status === "FAILED")) {
    return "FAILED";
  }
  const available = sources.filter((source) => source.status === "AVAILABLE").length;
  if (available === 0) {
    return "UNAVAILABLE";
  }
  if (available === sources.length) {
    return "COMPLETED";
  }
  return "PARTIAL";
}

export type NormalizeStartupOptions = {
  scanId: string;
  source: CollectorProvenance;
  platform: string;
  scannerVersion: string;
  inspectedAt: string;
  homePath?: string | null;
};

export type NormalizedStartup = {
  inspection: StartupInspection;
  entries: StartupEntry[];
};

/**
 * Converts raw startup observations into bounded persisted contracts. All
 * strings are untrusted: commands are redacted and never executed, personal
 * profile paths are replaced, duplicate evidence is removed, and unavailable
 * sources remain visible instead of producing a misleading empty success.
 */
export function normalizeStartupInspection(
  raw: RawStartupInspection,
  options: NormalizeStartupOptions,
): NormalizedStartup {
  const home = options.homePath === undefined ? homedir() : options.homePath;
  const warnings: ScanWarning[] = [...raw.warnings];
  const limitations: string[] = [...raw.limitations];
  const seen = new Set<string>();
  const entries: StartupEntry[] = [];
  let dropped = 0;
  let duplicates = 0;
  let omitted = 0;

  for (const [index, rawEntry] of raw.entries.entries()) {
    if (entries.length >= MAX_STARTUP_ENTRIES) {
      omitted += 1;
      continue;
    }
    const normalized = normalizeEntry(rawEntry, {
      scanId: options.scanId,
      inspectedAt: options.inspectedAt,
      home,
      index,
    });
    warnings.push(...normalized.warnings);
    if (normalized.entry === null) {
      dropped += 1;
      continue;
    }
    const key = entryKey(normalized.entry);
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    entries.push(normalized.entry);
  }

  if (dropped > 0) {
    warnings.push(
      warning(
        "STARTUP_ENTRY_INVALID",
        `${dropped} startup ${dropped === 1 ? "entry was" : "entries were"} incomplete and excluded.`,
      ),
    );
  }
  if (duplicates > 0) {
    limitations.push(
      `${duplicates} duplicate startup ${duplicates === 1 ? "entry was" : "entries were"} collapsed during normalization.`,
    );
  }
  if (omitted > 0) {
    warnings.push(
      warning(
        "STARTUP_ENTRY_LIMIT",
        `${omitted} startup ${omitted === 1 ? "entry was" : "entries were"} omitted beyond the ${MAX_STARTUP_ENTRIES}-entry bound.`,
      ),
    );
    limitations.push(
      `Startup evidence is capped at ${MAX_STARTUP_ENTRIES} entries per scan; the omitted entries were not inspected further.`,
    );
  }

  const sources = statusForSource(raw.sourceStatuses, home);
  let status = inspectionStatus(sources);
  if (
    status === "COMPLETED" &&
    warnings.some(
      (item) => item.code === "STARTUP_ENTRY_LIMIT" || item.code === "STARTUP_TASK_LIMIT",
    )
  ) {
    status = "PARTIAL";
  }
  if (status === "UNAVAILABLE") {
    limitations.push(
      "No startup source was available; this is not evidence that the machine has no startup entries.",
    );
  } else if (status === "PARTIAL") {
    const unavailableSources = sources.filter(
      (source) => source.status !== "AVAILABLE" && source.status !== "NOT_SUPPORTED",
    );
    const hasBound = warnings.some(
      (item) => item.code === "STARTUP_ENTRY_LIMIT" || item.code === "STARTUP_TASK_LIMIT",
    );
    if (unavailableSources.length > 0) {
      limitations.push(
        "At least one startup source was inaccessible or unchecked; entries from that source may be missing.",
      );
    }
    if (sources.some((source) => source.status === "NOT_SUPPORTED")) {
      limitations.push(
        "At least one startup source is not supported in this environment and was not inspected.",
      );
    }
    if (hasBound) {
      limitations.push(
        "Startup coverage is bounded: entries or task actions beyond the documented caps were not collected.",
      );
    }
    if (!hasBound && unavailableSources.length === 0) {
      limitations.push(
        "Startup coverage is partial; one or more sources did not provide a complete result.",
      );
    }
  }

  const inspection: StartupInspection = {
    scanId: options.scanId,
    status,
    platform: options.platform,
    source: options.source,
    scannerVersion: options.scannerVersion,
    inspectedAt: options.inspectedAt,
    sources,
    entryCount: entries.length,
    warnings: mergeWarnings(warnings),
    limitations: uniqueLimitations(limitations),
  };
  return { inspection, entries };
}

export function createFailedStartupInspection(options: {
  scanId: string;
  platform: string;
  source: CollectorProvenance;
  scannerVersion: string;
  inspectedAt: string;
  message: string;
}): StartupInspection {
  return {
    scanId: options.scanId,
    status: "FAILED",
    platform: options.platform,
    source: options.source,
    scannerVersion: options.scannerVersion,
    inspectedAt: options.inspectedAt,
    sources: STARTUP_SOURCE_NAMES.map((source) => ({
      source,
      status: "FAILED" as const,
      detail: options.message.slice(0, 300),
    })),
    entryCount: 0,
    warnings: [
      warning(
        "STARTUP_INSPECTION_FAILED",
        "The Windows startup inspection failed unexpectedly; no startup conclusion is available.",
      ),
    ],
    limitations: [
      "Startup evidence was not collected for this scan. A failed inspection is not proof that no startup entries exist.",
    ],
  };
}
