import type { ScanPersistencePort } from "../scanner/ports.ts";
import { type AiAnalysisRequest } from "./analysis-contract.ts";

/**
 * Phase 2D.2 — deterministic situation detection.
 *
 * The engine does not decide what the situation *means*; it decides which
 * facts the analysis must cover. The guidance below is trusted instruction
 * (it is never collected evidence) and is sent next to the evidence so the
 * model cannot miss a known limitation such as "there is no trusted
 * baseline".
 */

export type AnalysisCaseId =
  | "A_HASH_MISMATCH"
  | "B_NO_VERIFIED_BASELINE"
  | "C_UNSIGNED_FILE"
  | "D_DEFENDER_EXCLUSION"
  | "E_STARTUP_ENTRY"
  | "F_HISTORICAL_CHANGE"
  | "G_INCOMPLETE_SCAN"
  | "H_NO_FINDINGS"
  | "I_CONFLICTING_EVIDENCE";

export type AnalysisCase = {
  id: AnalysisCaseId;
  title: string;
  guidance: string;
  findingIds: string[];
  evidenceIds: string[];
};

export const CASE_GUIDANCE: Record<AnalysisCaseId, string> = {
  A_HASH_MISMATCH:
    "The observed SHA-256 digest of a file differs from an applicable verified baseline reference. Explain the difference and the plausible causes (a legitimate update, a repair or reinstall, a different build or channel, an unauthorized replacement). Do not conclude that cheating occurred, and do not state a cause that the evidence does not support.",
  B_NO_VERIFIED_BASELINE:
    "No verified baseline reference is available for the inspected files, so the observed hashes cannot establish whether the files differ from a known-good build. State this limitation explicitly; an unverified comparison is not a clean result and not a mismatch.",
  C_UNSIGNED_FILE:
    "A file was collected without a valid Authenticode signature (or with a specific non-valid status). Explain what was actually collected. An unsigned file is not proof of maliciousness; many legitimate tools are unsigned.",
  D_DEFENDER_EXCLUSION:
    "A Microsoft Defender exclusion path was observed in the security configuration. Explain the observed exclusion and its limits. An exclusion is configuration, not intent, and it does not establish cheating or tampering.",
  E_STARTUP_ENTRY:
    "A startup or persistence entry was observed. Explain the observed configuration (source, name, command, parse state). Startup entries are normal on Windows systems and are not evidence of malicious behaviour by themselves.",
  F_HISTORICAL_CHANGE:
    "A difference was observed between two compatible scans. Identify the change and the uncertainties around it. Do not claim the file was maliciously modified and do not attribute the change to a person or a tool that the evidence does not identify.",
  G_INCOMPLETE_SCAN:
    "The scan was partial, incomplete or had unavailable sources. State explicitly which checks were incomplete or unavailable, and describe the result as partial. A partial scan never proves that the system is clean.",
  H_NO_FINDINGS:
    "The scan produced no deterministic findings. Explain the actual coverage of the scan and whether trusted baselines and applicable detection rules were available. Zero findings is not proof that no cheating occurred.",
  I_CONFLICTING_EVIDENCE:
    "Two observations conflict. Preserve the conflict and explain what cannot be determined from the available evidence. Do not choose a preferred result without a justified basis.",
};

/**
 * Detects the situations that the analysis must address. The detection is
 * deterministic and derived only from persisted scanner state.
 */
export async function detectAnalysisCases(
  persistence: ScanPersistencePort,
  scanId: string,
): Promise<AnalysisCase[]> {
  const cases: AnalysisCase[] = [];
  const findings = await persistence.listFindings(scanId);
  const modules = await persistence.listScanModuleStatuses(scanId);
  const baseline = await persistence.getBaselineState(scanId);
  const changes = await persistence.listHistoryChanges(scanId, { limit: 50, offset: 0 });
  const observations = await persistence.listSecurityObservations(scanId, {
    limit: 200,
    offset: 0,
  });
  const startupEntries = await persistence.listStartupEntries(scanId, {
    limit: 200,
    offset: 0,
  });
  const files = await persistence.listEmulatorFileEvidence(scanId, {
    limit: 200,
    offset: 0,
  });

  const mismatchFindings = findings.filter((finding) =>
    finding.ruleId.includes("mismatch"),
  );
  if (mismatchFindings.length > 0) {
    cases.push({
      id: "A_HASH_MISMATCH",
      title: "Hash mismatch against a verified baseline",
      guidance: CASE_GUIDANCE.A_HASH_MISMATCH,
      findingIds: mismatchFindings.map((finding) => finding.findingId),
      evidenceIds: mismatchFindings.flatMap((finding) =>
        finding.evidenceReferences.map((reference) => reference.refId),
      ),
    });
  }

  if (
    baseline === null ||
    baseline.status === "NO_VERIFIED_BASELINE_AVAILABLE" ||
    mismatchFindings.length === 0
  ) {
    cases.push({
      id: "B_NO_VERIFIED_BASELINE",
      title: "No verified baseline is available",
      guidance: CASE_GUIDANCE.B_NO_VERIFIED_BASELINE,
      findingIds: [],
      evidenceIds: [],
    });
  }

  const unsignedFindings = findings.filter((finding) =>
    finding.ruleId.includes("signature") || finding.ruleId.includes("unsigned"),
  );
  const unsignedFiles = files.filter(
    (file) => file.signature.status === "UNSIGNED" || file.signature.status === "INVALID",
  );
  if (unsignedFindings.length > 0 || unsignedFiles.length > 0) {
    cases.push({
      id: "C_UNSIGNED_FILE",
      title: "A file was collected without a valid signature",
      guidance: CASE_GUIDANCE.C_UNSIGNED_FILE,
      findingIds: unsignedFindings.map((finding) => finding.findingId),
      evidenceIds: unsignedFiles.map((file) => file.evidenceId),
    });
  }

  const exclusions = observations.filter(
    (observation) => observation.category === "DEFENDER_EXCLUSION",
  );
  if (exclusions.length > 0) {
    cases.push({
      id: "D_DEFENDER_EXCLUSION",
      title: "Defender exclusions were observed",
      guidance: CASE_GUIDANCE.D_DEFENDER_EXCLUSION,
      findingIds: [],
      evidenceIds: exclusions.map((observation) => observation.observationId),
    });
  }

  if (startupEntries.length > 0) {
    cases.push({
      id: "E_STARTUP_ENTRY",
      title: "Startup and persistence entries were observed",
      guidance: CASE_GUIDANCE.E_STARTUP_ENTRY,
      findingIds: [],
      evidenceIds: startupEntries.slice(0, 50).map((entry) => entry.entryId),
    });
  }

  if (changes.length > 0) {
    cases.push({
      id: "F_HISTORICAL_CHANGE",
      title: "Differences exist between two compatible scans",
      guidance: CASE_GUIDANCE.F_HISTORICAL_CHANGE,
      findingIds: [],
      evidenceIds: changes.map((change) => change.changeId),
    });
  }

  const incompleteModules = modules.filter(
    (module) =>
      module.status === "PARTIAL" ||
      module.status === "SKIPPED" ||
      module.status === "UNAVAILABLE" ||
      module.status === "FAILED",
  );
  if (incompleteModules.length > 0) {
    cases.push({
      id: "G_INCOMPLETE_SCAN",
      title: "The scan did not complete every check",
      guidance: CASE_GUIDANCE.G_INCOMPLETE_SCAN,
      findingIds: [],
      evidenceIds: incompleteModules.map((module) => `module:${module.module}`),
    });
  }

  if (findings.length === 0) {
    cases.push({
      id: "H_NO_FINDINGS",
      title: "The scan produced no deterministic findings",
      guidance: CASE_GUIDANCE.H_NO_FINDINGS,
      findingIds: [],
      evidenceIds: [],
    });
  }

  const conflictFindings = findings.filter((finding) =>
    finding.ruleId.includes("conflict"),
  );
  if (conflictFindings.length > 0) {
    cases.push({
      id: "I_CONFLICTING_EVIDENCE",
      title: "Observations conflict",
      guidance: CASE_GUIDANCE.I_CONFLICTING_EVIDENCE,
      findingIds: conflictFindings.map((finding) => finding.findingId),
      evidenceIds: conflictFindings.flatMap((finding) =>
        finding.evidenceReferences.map((reference) => reference.refId),
      ),
    });
  }

  return cases;
}

/**
 * Builds the trusted guidance block that is sent next to the evidence. It is
 * instruction, not observation, and it never contains collected strings.
 */
export function buildCaseGuidance(cases: readonly AnalysisCase[]): string[] {
  return cases.map(
    (analysisCase) => `[${analysisCase.id}] ${analysisCase.title}: ${analysisCase.guidance}`,
  );
}

export type FindingAnalysisContext = {
  cases: AnalysisCase[];
  guidance: string[];
  request: AiAnalysisRequest;
};
