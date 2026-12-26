import type { ScanModuleStatusRecord } from "../scanner/contracts.ts";
import type { ScanPersistencePort } from "../scanner/ports.ts";
import {
  type AiEvidenceCoverage,
  type AiEvidenceRecord,
  type AiAnalysisRequest,
} from "./analysis-contract.ts";
import {
  buildCaseGuidance,
  detectAnalysisCases,
  type AnalysisCase,
} from "./case-guidance.ts";
import { buildAiGameContext } from "./game-context.ts";

/**
 * Phase 2D.1 — deterministic evidence selection.
 *
 * The selection layer decides *what* the model is allowed to see. It is
 * intentionally boring: a fixed priority order, explicit per-category record
 * limits, a total character budget and a redactor. Every omission is
 * reported so the analysis can never imply that the model saw everything.
 */

export const EVIDENCE_CATEGORY_LIMITS = {
  modules: 10,
  findings: 30,
  processes: 20,
  emulatorInstallations: 15,
  emulatorFiles: 20,
  baselineAssessments: 20,
  securityObservations: 25,
  startupEntries: 20,
  historyChanges: 20,
} as const;

/**
 * The provider request is a single bounded document. The budget is
 * deliberately small enough to stay inside a conservative provider request
 * limit; oversized scans are truncated deterministically and the omission is
 * reported in the coverage notes.
 */
export const MAX_EVIDENCE_CHARACTERS = 6_000;
export const MAX_EVIDENCE_RECORDS = 60;
export const MAX_EVIDENCE_FACT_CHARACTERS = 180;
export const MAX_EVIDENCE_RECORD_CHARACTERS = 600;
export const MAX_ANALYSIS_FINDINGS = 20;

export type EvidenceSelectionOptions = {
  limits?: Partial<typeof EVIDENCE_CATEGORY_LIMITS>;
  maxCharacters?: number;
  maxRecords?: number;
};

export type EvidenceSelection = {
  evidence: AiEvidenceRecord[];
  coverage: AiEvidenceCoverage;
  evidenceIds: string[];
};

type SelectionState = {
  records: AiEvidenceRecord[];
  includedByCategory: Map<string, number>;
  omittedByCategory: Map<string, number>;
  notes: string[];
};

const SECRET_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\bsk-[A-Za-z0-9_-]{12,}/g, replacement: "[redacted-api-key]" },
  { pattern: /\bgsk_[A-Za-z0-9_-]{12,}/g, replacement: "[redacted-api-key]" },
  { pattern: /\bBearer\s+[A-Za-z0-9._-]{16,}/gi, replacement: "Bearer [redacted]" },
  {
    pattern: /(--?(?:api[-_]?key|token|secret|password|passwd|authorization)\s*[= ]\s*)(\S+)/gi,
    replacement: "$1[redacted]",
  },
  { pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: "[redacted-email]" },
];

/**
 * Redacts credential-shaped substrings and personal profile paths from any
 * string that is about to leave the machine.
 */
export function redactUntrustedText(value: string, maxLength = 400): string {
  let output = value;
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  output = output.replace(/%USERPROFILE%\\[^\s"']*/gi, "%USERPROFILE%\\...");
  output = output.replace(
    /[A-Za-z]:\\Users\\[^\\\s"']+/gi,
    "%USERPROFILE%\\...",
  );
  if (output.length > maxLength) {
    return `${output.slice(0, maxLength)}…`;
  }
  return output;
}

function clip(value: string, maxLength = 300): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}…` : value;
}

function pushRecord(
  state: SelectionState,
  category: string,
  record: AiEvidenceRecord,
  limit: number,
): void {
  const included = state.includedByCategory.get(category) ?? 0;
  if (included >= limit) {
    state.omittedByCategory.set(category, (state.omittedByCategory.get(category) ?? 0) + 1);
    return;
  }
  state.records.push(record);
  state.includedByCategory.set(category, included + 1);
}

function facts(values: readonly string[]): string[] {
  const clipped: string[] = [];
  let total = 0;
  for (const value of values) {
    if (value.trim().length === 0) continue;
    const fact = redactUntrustedText(clip(value, MAX_EVIDENCE_FACT_CHARACTERS), MAX_EVIDENCE_FACT_CHARACTERS);
    if (total + fact.length > MAX_EVIDENCE_RECORD_CHARACTERS) break;
    total += fact.length;
    clipped.push(fact);
    if (clipped.length >= 12) break;
  }
  return clipped;
}

/**
 * Builds the bounded evidence payload for one scan.
 *
 * Selection is deterministic: categories are visited in a fixed order, records
 * are taken in their persisted order, and truncation is only ever applied at
 * the end of a category — never in the middle of a record.
 */
export async function selectAnalysisEvidence(
  persistence: ScanPersistencePort,
  scanId: string,
  options: EvidenceSelectionOptions = {},
): Promise<EvidenceSelection> {
  const limits = { ...EVIDENCE_CATEGORY_LIMITS, ...(options.limits ?? {}) };
  const maxCharacters = options.maxCharacters ?? MAX_EVIDENCE_CHARACTERS;
  const maxRecords = options.maxRecords ?? MAX_EVIDENCE_RECORDS;

  const state: SelectionState = {
    records: [],
    includedByCategory: new Map(),
    omittedByCategory: new Map(),
    notes: [],
  };

  const job = await persistence.getJob(scanId);
  if (job === null) {
    return {
      evidence: [],
      coverage: {
        includedCategories: [],
        omittedCategories: ["scan"],
        includedEvidenceCount: 0,
        omittedEvidenceCount: 1,
        notes: ["The scan does not exist."],
      },
      evidenceIds: [],
    };
  }

  // 1. Module status — the honest outcome of every check in the scan.
  const modules = await persistence.listScanModuleStatuses(scanId);
  for (const module of modules as ScanModuleStatusRecord[]) {
    pushRecord(
      state,
      "modules",
      {
        evidenceId: `module:${module.module}`,
        category: "modules",
        label: `Module ${module.module}: ${module.status}`,
        facts: facts([
          module.detail ?? "",
          module.skippedReason ?? "",
          `${module.observedCount} observed, ${module.checkedCount} checked`,
          module.durationMs === null ? "" : `${module.durationMs} ms`,
          ...module.limitations,
        ]),
      },
      limits.modules,
    );
  }

  // 2. Deterministic findings first — they are the highest-signal records.
  const findings = await persistence.listFindings(scanId);
  for (const finding of findings) {
    pushRecord(
      state,
      "findings",
      {
        evidenceId: finding.findingId,
        category: "findings",
        label: clip(finding.title, 300),
        facts: facts([
          `severity=${finding.severity}`,
          `verification=${finding.verificationStatus}`,
          finding.description,
          ...finding.limitations,
          ...finding.alternativeExplanations,
        ]),
      },
      limits.findings,
    );
  }

  // 3. Processes relevant to the findings, then a bounded sample.
  const processEvidence = await persistence.listProcessEvidence(scanId, {
    limit: 400,
    offset: 0,
  });
  const referenced = new Set<string>();
  for (const finding of findings) {
    for (const reference of finding.evidenceReferences) {
      if (reference.kind === "process") referenced.add(reference.refId);
    }
  }
  const selectedProcesses = processEvidence.filter((record) =>
    referenced.has(record.evidenceId),
  );
  const remaining = processEvidence.filter((record) => !referenced.has(record.evidenceId));
  for (const record of [...selectedProcesses, ...remaining]) {
    const notable =
      record.executable?.signature.status === "UNSIGNED" ||
      record.executable?.signature.status === "INVALID";
    if (!referenced.has(record.evidenceId) && !notable) {
      state.omittedByCategory.set(
        "processes",
        (state.omittedByCategory.get("processes") ?? 0) + 1,
      );
      continue;
    }
    pushRecord(
      state,
      "processes",
      {
        evidenceId: record.evidenceId,
        category: "processes",
        label: clip(
          record.processName?.value === null || record.processName?.value === undefined
            ? "unknown process"
            : String(record.processName.value),
          300,
        ),
        facts: facts([
          `pid=${record.processId}`,
          record.executablePath?.value === null || record.executablePath?.value === undefined
            ? ""
            : String(record.executablePath.value),
          record.executable?.sha256.value
            ? `sha256=${String(record.executable.sha256.value)}`
            : `sha256=${record.executable?.sha256.status ?? "unavailable"}`,
          record.executable?.signature.status
            ? `signature=${record.executable.signature.status}`
            : "signature=unavailable",
          record.executable?.signature.signerName ?? "",
        ]),
      },
      limits.processes,
    );
  }

  // 4. Emulator installations and inspected files.
  const installations = await persistence.listEmulatorEvidence(scanId);
  for (const installation of installations) {
    pushRecord(
      state,
      "emulatorInstallations",
      {
        evidenceId: installation.evidenceId,
        category: "emulatorInstallations",
        label: clip(installation.productName, 300),
        facts: facts([
          `family=${installation.family}`,
          `version=${installation.observedVersion ?? "unresolved"}`,
          `category=${installation.category}`,
          installation.installPath ?? "",
        ]),
      },
      limits.emulatorInstallations,
    );
  }

  const files = await persistence.listEmulatorFileEvidence(scanId, {
    limit: 200,
    offset: 0,
  });
  for (const file of files) {
    pushRecord(
      state,
      "emulatorFiles",
      {
        evidenceId: file.evidenceId,
        category: "emulatorFiles",
        label: clip(file.relativePath, 300),
        facts: facts([
          `family=${file.family}`,
          file.hash.state === "COMPUTED" && file.hash.value !== null
            ? `sha256=${file.hash.value}`
            : `hash=${file.hash.state}`,
          `signature=${file.signature.status}`,
          file.signature.subject ?? "",
          file.path ?? "",
        ]),
      },
      limits.emulatorFiles,
    );
  }

  // 5. Baseline assessments.
  const assessments = await persistence.listIntegrityAssessments(scanId, {
    limit: 200,
    offset: 0,
  });
  for (const assessment of assessments) {
    pushRecord(
      state,
      "baselineAssessments",
      {
        evidenceId: assessment.assessmentId,
        category: "baselineAssessments",
        label: clip(`${assessment.relativePath} · ${assessment.classification}`, 300),
        facts: facts([
          `comparison=${assessment.comparisonStatus}`,
          `confidence=${assessment.confidence}`,
          `file=${assessment.fileEvidenceId}`,
          ...assessment.limitations,
          ...assessment.alternativeExplanations,
        ]),
      },
      limits.baselineAssessments,
    );
  }

  // 6. Security posture observations (configuration strings, never content).
  const observations = await persistence.listSecurityObservations(scanId, {
    limit: 200,
    offset: 0,
  });
  for (const observation of observations) {
    pushRecord(
      state,
      "securityObservations",
      {
        evidenceId: observation.observationId,
        category: "securityObservations",
        label: clip(observation.label, 300),
        facts: facts([
          `category=${observation.category}`,
          `value=${observation.value ?? "unavailable"}`,
          `valueStatus=${observation.valueStatus}`,
          observation.detail ?? "",
        ]),
      },
      limits.securityObservations,
    );
  }

  // 7. Startup entries (metadata only, never executed).
  const startupEntries = await persistence.listStartupEntries(scanId, {
    limit: 200,
    offset: 0,
  });
  for (const entry of startupEntries) {
    pushRecord(
      state,
      "startupEntries",
      {
        evidenceId: entry.entryId,
        category: "startupEntries",
        label: clip(entry.name, 300),
        facts: facts([
          `source=${entry.source}`,
          `category=${entry.category}`,
          `collectionStatus=${entry.collectionStatus}`,
          `parseStatus=${entry.parseStatus}`,
          entry.command ?? "",
        ]),
      },
      limits.startupEntries,
    );
  }

  // 8. Historical changes.
  const comparison = await persistence.getHistoryComparison(scanId);
  const changes = await persistence.listHistoryChanges(scanId, { limit: 200, offset: 0 });
  if (comparison !== null) {
    pushRecord(
      state,
      "historyChanges",
      {
        evidenceId: `history:${comparison.comparisonId}`,
        category: "historyChanges",
        label: `Historical comparison ${comparison.status}`,
        facts: facts([
          `previousScan=${comparison.previousScanId ?? "none"}`,
          `changeCount=${comparison.changeCount}`,
          ...comparison.limitations,
        ]),
      },
      limits.historyChanges,
    );
  }
  for (const change of changes) {
    pushRecord(
      state,
      "historyChanges",
      {
        evidenceId: change.changeId,
        category: "historyChanges",
        label: clip(`${change.category} · ${change.itemLabel}`, 300),
        facts: facts([
          `source=${change.source}`,
          change.explanation,
          ...change.limitations,
          ...change.alternativeExplanations,
        ]),
      },
      limits.historyChanges,
    );
  }

  // 9. Final bounded truncation — never inside a record.
  const seen = new Set<string>();
  const deduped: AiEvidenceRecord[] = [];
  for (const record of state.records) {
    if (seen.has(record.evidenceId)) {
      state.omittedByCategory.set(
        record.category,
        (state.omittedByCategory.get(record.category) ?? 0) + 1,
      );
      continue;
    }
    seen.add(record.evidenceId);
    deduped.push(record);
  }

  const bounded: AiEvidenceRecord[] = [];
  let characters = 0;
  for (const record of deduped) {
    const size = record.label.length + record.facts.join(" ").length;
    if (
      bounded.length >= maxRecords ||
      (bounded.length > 0 && characters + size > maxCharacters)
    ) {
      state.omittedByCategory.set(
        record.category,
        (state.omittedByCategory.get(record.category) ?? 0) + 1,
      );
      continue;
    }
    bounded.push(record);
    characters += size;
  }

  const includedCategories = [...state.includedByCategory.entries()]
    .filter(([, count]) => count > 0)
    .map(([category]) => category);
  const omittedCategories = [...state.omittedByCategory.entries()]
    .filter(([, count]) => count > 0)
    .map(([category]) => category);
  const omittedEvidenceCount = [...state.omittedByCategory.values()].reduce(
    (total, count) => total + count,
    0,
  );

  if (omittedEvidenceCount > 0) {
    state.notes.push(
      `${omittedEvidenceCount} evidence record(s) were not sent to the model because of the configured selection limits.`,
    );
  }
  if (job.status !== "COMPLETED" && job.status !== "COMPLETED_WITH_WARNINGS") {
    state.notes.push(
      `The scan status is ${job.status}; the analysis describes partial or failed evidence.`,
    );
  }

  return {
    evidence: bounded,
    coverage: {
      includedCategories,
      omittedCategories,
      includedEvidenceCount: bounded.length,
      omittedEvidenceCount,
      notes: state.notes,
    },
    evidenceIds: bounded.map((record) => record.evidenceId),
  };
}

/**
 * Builds the typed AI request from persisted evidence. The request contains
 * no credentials, no provider configuration and no unselected rows.
 */
export async function buildAnalysisRequest(
  persistence: ScanPersistencePort,
  scanId: string,
  analysisType: AiAnalysisRequest["analysisType"],
  promptVersion: number,
  options: EvidenceSelectionOptions = {},
): Promise<AiAnalysisRequest> {
  const job = await persistence.getJob(scanId);
  if (job === null) {
    throw new Error(`Scan "${scanId}" does not exist.`);
  }
  const selection = await selectAnalysisEvidence(persistence, scanId, options);
  const findings = await persistence.listFindings(scanId);
  return {
    analysisType,
    scanId,
    evidenceSchemaVersion: 1,
    promptVersion,
    scanStatus: job.status,
    evidence: selection.evidence,
    coverage: selection.coverage,
    findings: findings.slice(0, MAX_ANALYSIS_FINDINGS).map((finding) => ({
      findingId: finding.findingId,
      title: clip(finding.title, 200),
      severity: finding.severity,
      status: finding.verificationStatus,
      summary: redactUntrustedText(clip(finding.description, 300), 300),
      evidenceIds: finding.evidenceReferences
        .slice(0, 10)
        .map((reference) => reference.refId),
      alternativeExplanations: finding.alternativeExplanations
        .slice(0, 3)
        .map((value) => redactUntrustedText(clip(value, 200), 200)),
      limitations: finding.limitations
        .slice(0, 3)
        .map((value) => redactUntrustedText(clip(value, 200), 200)),
    })),
    limitations: job.limitations
      .slice(0, 15)
      .map((value) => redactUntrustedText(clip(value, 200), 200)),
    // Phase 3C: the validated profile of the scan and its honest coverage.
    gameContext: buildAiGameContext(job.gameProfile),
  };
}

/**
 * Phase 2D.2 — the request for an evidence-grounded finding analysis.
 *
 * It reuses the same bounded selection layer and adds the deterministic
 * situations that the analysis must address. The guidance is trusted
 * instruction; the evidence stays untrusted data.
 */
export async function buildFindingAnalysisRequest(
  persistence: ScanPersistencePort,
  scanId: string,
  promptVersion: number,
  options: EvidenceSelectionOptions = {},
): Promise<{ request: AiAnalysisRequest; cases: AnalysisCase[] }> {
  const request = await buildAnalysisRequest(
    persistence,
    scanId,
    "finding-analysis",
    promptVersion,
    options,
  );
  const cases = await detectAnalysisCases(persistence, scanId);
  request.guidance = buildCaseGuidance(cases);
  return { request, cases };
}
