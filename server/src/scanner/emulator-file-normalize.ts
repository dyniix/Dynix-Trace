import {
  emulatorFileEvidenceSchema,
  type CollectorProvenance,
  type EmulatorFamily,
  type EmulatorFileEvidence,
  type EmulatorFileHash,
  type EmulatorFileHashState,
  type EmulatorFilePathValidation,
  type EmulatorFileSignature,
  type EmulatorFileVersionInfo,
  type EmulatorInstallationEvidence,
  type ScanWarning,
  type SignatureMethod,
  type SignatureStatus,
} from "./contracts.ts";
import type { RawEmulatorFileCollection, RawEmulatorFileRecord } from "./ports.ts";

export type EmulatorFileNormalizeContext = {
  scanId: string;
  collectionTimestamp: string;
  source: CollectorProvenance;
  installations: readonly EmulatorInstallationEvidence[];
};

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const FORBIDDEN_PATH_PATTERN = /[\u0000-\u001f\u007f]/;

function warning(code: ScanWarning["code"], message: string): ScanWarning {
  return { code, message, occurrences: 1 };
}

function sanitize(value: string | null | undefined, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function sanitizeLimit(value: string | null | undefined): string | null {
  const text = sanitize(value, 300);
  if (text === null) {
    return null;
  }
  return text.replace(/\s+/g, " ");
}

function isoOrNull(value: string | null | undefined): string | null {
  if (typeof value !== "string" || !ISO_UTC_PATTERN.test(value)) {
    return null;
  }
  return value;
}

function extensionOf(fileName: string): string | null {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0 || dot === fileName.length - 1) {
    return null;
  }
  const extension = fileName.slice(dot + 1).toLowerCase();
  return /^[a-z0-9]{1,20}$/.test(extension) ? extension : null;
}

function fileNameOf(relativePath: string): string | null {
  const normalized = relativePath.replace(/\//g, "\\");
  const segments = normalized.split("\\");
  return sanitize(segments[segments.length - 1] ?? null, 260);
}

function rawHashOf(raw: RawEmulatorFileRecord): EmulatorFileHash {
  const state: EmulatorFileHashState = raw.hash.state;
  const value =
    state === "COMPUTED" &&
    typeof raw.hash.value === "string" &&
    SHA256_PATTERN.test(raw.hash.value)
      ? raw.hash.value
      : null;
  const note = sanitizeLimit(raw.hash.note ?? null);
  const hash: EmulatorFileHash = {
    algorithm: "sha256",
    value: state === "COMPUTED" ? value : null,
    state,
  };
  if (note !== null) {
    hash.note = note;
  }
  return hash;
}

const EMPTY_CERTIFICATE_STATUSES: readonly SignatureStatus[] = [
  "UNSIGNED",
  "ACCESS_DENIED",
  "FILE_MISSING",
];

function rawSignatureOf(
  raw: RawEmulatorFileRecord,
  context: EmulatorFileNormalizeContext,
): EmulatorFileSignature {
  const status: SignatureStatus = raw.signature.status;
  const method: SignatureMethod = raw.signature.method;
  const certificateAllowed = !EMPTY_CERTIFICATE_STATUSES.includes(status);
  return {
    status,
    method,
    subject: certificateAllowed ? sanitize(raw.signature.subject ?? null, 300) : null,
    issuer: certificateAllowed ? sanitize(raw.signature.issuer ?? null, 300) : null,
    thumbprint: certificateAllowed ? sanitize(raw.signature.thumbprint ?? null, 128) : null,
    rawStatus: sanitize(raw.signature.rawStatus ?? null, 80),
    checkedAt: isoOrNull(raw.signature.checkedAt) ?? context.collectionTimestamp,
  };
}

function rawVersionInfoOf(raw: RawEmulatorFileRecord): EmulatorFileVersionInfo {
  return {
    fileVersion: sanitize(raw.versionInfo?.fileVersion ?? null, 120),
    productVersion: sanitize(raw.versionInfo?.productVersion ?? null, 120),
    productName: sanitize(raw.versionInfo?.productName ?? null, 200),
    companyName: sanitize(raw.versionInfo?.companyName ?? null, 200),
  };
}

function normalizePathValidation(raw: RawEmulatorFileRecord): EmulatorFilePathValidation {
  return raw.pathValidation ?? "WITHIN_ROOT";
}

function buildCandidate(
  raw: RawEmulatorFileRecord,
  context: EmulatorFileNormalizeContext,
  installation: EmulatorInstallationEvidence,
  evidenceIndex: number,
): EmulatorFileEvidence | null {
  const relativePath = sanitize(raw.relativePath.replace(/\//g, "\\"), 300);
  if (
    relativePath === null ||
    FORBIDDEN_PATH_PATTERN.test(relativePath) ||
    relativePath.includes("..") ||
    /^[A-Za-z]:/.test(relativePath)
  ) {
    return null;
  }
  const fileName = fileNameOf(relativePath);
  if (fileName === null) {
    return null;
  }

  const pathValidation = normalizePathValidation(raw);
  const exists = typeof raw.exists === "boolean" ? raw.exists : null;
  const isRegularFile = raw.isRegularFile === true;
  const size =
    typeof raw.fileSizeBytes === "number" &&
    Number.isInteger(raw.fileSizeBytes) &&
    raw.fileSizeBytes >= 0
      ? raw.fileSizeBytes
      : null;
  const limitations = (raw.limitations ?? [])
    .map((value) => sanitizeLimit(value))
    .filter((value): value is string => value !== null)
    .slice(0, 12);

  const collectedAt = isoOrNull(raw.collectedAt) ?? context.collectionTimestamp;
  const candidate = {
    evidenceId: `${context.scanId}:emulator-file:${installation.family}:${evidenceIndex}`,
    scanId: context.scanId,
    installationEvidenceId: installation.evidenceId,
    family: installation.family,
    relativePath,
    fileName,
    fileExtension: extensionOf(fileName),
    path: pathValidation === "WITHIN_ROOT" ? sanitize(raw.path ?? null, 600) : null,
    pathValidation,
    exists,
    isRegularFile,
    fileSizeBytes: exists === false ? null : size,
    createdAt: exists === false ? null : isoOrNull(raw.createdAt),
    modifiedAt: exists === false ? null : isoOrNull(raw.modifiedAt),
    hash: rawHashOf(raw),
    signature: rawSignatureOf(raw, context),
    versionInfo: rawVersionInfoOf(raw),
    collectedAt,
    collectionMethod: context.source === "mocked" ? ("mock" as const) : ("windows-authenticode-sha256" as const),
    source: context.source,
    limitations,
  };
  const parsed = emulatorFileEvidenceSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function aggregateWarnings(warnings: ScanWarning[]): ScanWarning[] {
  const byCode = new Map<string, ScanWarning>();
  for (const item of warnings) {
    const existing = byCode.get(item.code);
    if (existing) {
      existing.occurrences += item.occurrences;
    } else {
      byCode.set(item.code, { ...item });
    }
  }
  return [...byCode.values()];
}

const FAMILY_ORDER: readonly EmulatorFamily[] = ["bluestacks-5", "bluestacks-4", "msi-5", "msi-4"];

/**
 * Converts raw file-inspection results into validated evidence records.
 *
 * Pure: no OS access and no clock. Duplicate records for the same
 * installation and relative path are folded into one record, and records
 * whose installation association or contract cannot be validated are
 * excluded with a structured warning instead of being stored.
 */
export function normalizeEmulatorFiles(
  raw: RawEmulatorFileCollection,
  context: EmulatorFileNormalizeContext,
): {
  files: EmulatorFileEvidence[];
  warnings: ScanWarning[];
  limitations: string[];
} {
  const warnings: ScanWarning[] = [...raw.warnings];
  const limitations: string[] = [];
  const installationsById = new Map(
    context.installations.map((installation) => [installation.evidenceId, installation]),
  );

  const pending = raw.records
    .map((record) => {
      const installation = installationsById.get(record.installationEvidenceId);
      if (installation === undefined || installation.family !== record.family) {
        warnings.push(
          warning(
            "RAW_RECORD_INVALID",
            "A file record was not associated with a discovered installation of the same family and was excluded.",
          ),
        );
        return null;
      }
      return { record, installation };
    })
    .filter((entry): entry is { record: RawEmulatorFileRecord; installation: EmulatorInstallationEvidence } => entry !== null)
    .sort((a, b) => {
      const familyDiff =
        FAMILY_ORDER.indexOf(a.installation.family) - FAMILY_ORDER.indexOf(b.installation.family);
      if (familyDiff !== 0) {
        return familyDiff;
      }
      const installationDiff = a.installation.evidenceId.localeCompare(b.installation.evidenceId);
      if (installationDiff !== 0) {
        return installationDiff;
      }
      return a.record.relativePath.toLowerCase().localeCompare(b.record.relativePath.toLowerCase());
    });

  const files: EmulatorFileEvidence[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  for (const entry of pending) {
    const key = `${entry.installation.evidenceId}::${entry.record.relativePath.toLowerCase()}`;
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    const candidate = buildCandidate(entry.record, context, entry.installation, files.length);
    if (candidate === null) {
      warnings.push(
        warning(
          "RAW_RECORD_INVALID",
          "A file record failed contract validation and was excluded from the evidence set.",
        ),
      );
      continue;
    }
    files.push(candidate);
  }

  if (duplicates > 0) {
    warnings.push(
      warning(
        "EMULATOR_FILE_DUPLICATE",
        "Duplicate selections of the same file within one installation were normalized to a single evidence record.",
      ),
    );
  }

  for (const value of raw.limitations) {
    const text = sanitizeLimit(value);
    if (text !== null) {
      limitations.push(text);
    }
  }

  if (files.some((file) => file.pathValidation !== "WITHIN_ROOT")) {
    limitations.push(
      "Some selected files were not inspected because their path failed safety validation.",
    );
  }
  if (files.some((file) => file.hash.state === "COMPUTED" || file.signature.status !== "UNAVAILABLE")) {
    limitations.push(
      "Hashes and Authenticode results are file-integrity observations, not proof that a file is appropriate for its installation.",
    );
    limitations.push(
      "Authenticode verification reflects the local Windows trust configuration at collection time.",
    );
  }
  if (context.source === "mocked") {
    limitations.push(
      "Mocked collector: emulator file integrity results are simulated test data and do not describe the real system.",
    );
  }

  return {
    files,
    warnings: aggregateWarnings(warnings).slice(0, 50),
    limitations: [...new Set(limitations)].slice(0, 20),
  };
}
