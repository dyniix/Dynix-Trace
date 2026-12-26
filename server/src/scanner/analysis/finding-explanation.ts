import type { Finding } from "../contracts.ts";

/**
 * Phase 4B — the standardized, explainable finding model.
 *
 * The deterministic engine stays the source of truth. This module adds the
 * vocabulary the product needs to explain a finding without alarmism:
 * a classification, a confidence that describes the *evidence* (never the
 * probability of cheating), a structured explanation and the guidance that
 * is safe to show.
 */

export const FINDING_CLASSIFICATIONS = [
  "INFORMATIONAL_OBSERVATION",
  "CONFIGURATION_OR_INTEGRITY_ANOMALY",
  "SUSPICIOUS_EVIDENCE_REQUIRING_REVIEW",
  "STRONGLY_SUPPORTED_RULE_VIOLATION",
  "INCONCLUSIVE_OBSERVATION",
] as const;
export type FindingClassification = (typeof FINDING_CLASSIFICATIONS)[number];

export const FINDING_CONFIDENCE_LEVELS = ["LOW", "MODERATE", "HIGH"] as const;
export type FindingConfidence = (typeof FINDING_CONFIDENCE_LEVELS)[number];

export const RULE_EXECUTION_STATUSES = [
  "EVALUATED",
  "NOT_APPLICABLE",
  "SKIPPED_MISSING_EVIDENCE",
  "INCONCLUSIVE",
] as const;
export type RuleExecutionStatus = (typeof RULE_EXECUTION_STATUSES)[number];

export type FindingExplanation = {
  /** What was observed, in the words of the evidence. */
  observed: string;
  /** Which rule evaluated the observation. */
  rule: string;
  /** Why the rule produced this result. */
  rationale: string;
  /** The evidence identifiers that support it. */
  evidence: string[];
  /** What cannot be concluded from this result. */
  notConcluded: string[];
  /** A safe, read-only next step. */
  nextStep: string;
};

export type ExplainedFinding = {
  findingId: string;
  scanId: string;
  ruleId: string;
  ruleVersion: string | null;
  gameProfile: string | null;
  category: string;
  severity: string;
  classification: FindingClassification;
  confidence: FindingConfidence;
  confidenceBasis: string;
  ruleExecutionStatus: RuleExecutionStatus;
  title: string;
  explanation: FindingExplanation;
  evidenceReferences: string[];
  observedAt: string | null;
  limitations: string[];
  alternativeExplanations: string[];
  remediation: string[];
};

/**
 * The classification rules are conservative by construction: nothing but an
 * explicitly validated, evidence-backed rule may claim a strong conclusion.
 */
const CLASSIFICATION_BY_RULE: Record<string, FindingClassification> = {
  "masquerading-system-binary": "SUSPICIOUS_EVIDENCE_REQUIRING_REVIEW",
  "unsigned-executable-user-location": "CONFIGURATION_OR_INTEGRITY_ANOMALY",
  "executable-in-temp-location": "CONFIGURATION_OR_INTEGRITY_ANOMALY",
  "integrity-verified-mismatch": "CONFIGURATION_OR_INTEGRITY_ANOMALY",
};

const NOT_CONCLUDED_BY_RULE: Record<string, string[]> = {
  "masquerading-system-binary": [
    "A system binary name running from a user-writable path is suspicious, but it does not prove that the process is malicious.",
    "A renamed or repackaged legitimate tool can look identical.",
    "The intent of the process cannot be read from the file system alone.",
  ],
  "unsigned-executable-user-location": [
    "An unsigned executable in a user-writable location is not proof of cheating or malware.",
    "Many legitimate tools are unsigned.",
  ],
  "executable-in-temp-location": [
    "Running from a temporary directory is common for installers and updaters.",
    "The file's purpose cannot be determined from its location.",
  ],
  "integrity-verified-mismatch": [
    "A digest difference against a verified reference records an integrity difference, not a cause.",
    "A legitimate update, repair or reinstall produces the same observation.",
  ],
};

const NEXT_STEP_BY_RULE: Record<string, string> = {
  "masquerading-system-binary":
    "Identify the publisher of the file and compare it with the expected vendor signature (read-only).",
  "unsigned-executable-user-location":
    "Check the file's publisher and how it was obtained; do not execute or remove it.",
  "executable-in-temp-location":
    "Check whether the file belongs to an installer or updater that is currently running.",
  "integrity-verified-mismatch":
    "Compare the installed build with the vendor's published reference and the update history.",
};

const CONFIDENCE_BY_RULE: Record<string, { level: FindingConfidence; basis: string }> = {
  "masquerading-system-binary": {
    level: "MODERATE",
    basis:
      "The path and the process name are observed, but the publisher was not verified in this rule.",
  },
  "unsigned-executable-user-location": {
    level: "HIGH",
    basis:
      "The signature status and the executable location are both observed facts.",
  },
  "executable-in-temp-location": {
    level: "MODERATE",
    basis:
      "The executable location is observed, but the purpose of the file is not verified.",
  },
  "integrity-verified-mismatch": {
    level: "HIGH",
    basis:
      "Both digests were computed and compared against a verified reference; the cause is not established.",
  },
};

export function classifyFinding(finding: {
  ruleId: string;
  verificationStatus: string;
}): FindingClassification {
  const mapped = CLASSIFICATION_BY_RULE[finding.ruleId];
  if (mapped !== undefined) return mapped;
  if (finding.verificationStatus === "UNKNOWN" || finding.verificationStatus === "INFERRED") {
    return "INCONCLUSIVE_OBSERVATION";
  }
  return "INFORMATIONAL_OBSERVATION";
}

export function confidenceForFinding(finding: {
  ruleId: string;
  verificationStatus: string;
}): { level: FindingConfidence; basis: string } {
  // The confidence describes the evidence. When the evidence status is
  // unknown, no rule may claim a strong confidence.
  if (finding.verificationStatus === "UNKNOWN") {
    return {
      level: "LOW",
      basis: "The verification status of the evidence is unknown.",
    };
  }
  const mapped = CONFIDENCE_BY_RULE[finding.ruleId];
  if (mapped !== undefined) return mapped;
  return {
    level: "MODERATE",
    basis: "The evidence was collected and the rule was evaluated against it.",
  };
}

export function explainFinding(finding: Finding): ExplainedFinding {
  const classification = classifyFinding(finding);
  const confidence = confidenceForFinding(finding);
  const evidence = finding.evidenceReferences.map((reference) => reference.refId);
  const notConcluded = NOT_CONCLUDED_BY_RULE[finding.ruleId] ?? [
    "This observation does not establish that any rule was violated.",
  ];
  const nextStep =
    NEXT_STEP_BY_RULE[finding.ruleId] ??
    "Review the supporting evidence and confirm the observation in context.";

  return {
    findingId: finding.findingId,
    scanId: finding.scanId,
    ruleId: finding.ruleId,
    ruleVersion: finding.ruleSetVersion ?? null,
    gameProfile: finding.gameProfile ?? null,
    category: finding.category,
    severity: finding.severity,
    classification,
    confidence: confidence.level,
    confidenceBasis: confidence.basis,
    ruleExecutionStatus: "EVALUATED",
    title: finding.title,
    explanation: {
      observed: finding.description,
      rule: finding.ruleId,
      rationale: finding.description,
      evidence,
      notConcluded,
      nextStep,
    },
    evidenceReferences: evidence,
    observedAt: finding.createdAt,
    limitations: finding.limitations,
    alternativeExplanations: finding.alternativeExplanations,
    remediation: [nextStep],
  };
}

export function explainFindings(findings: readonly Finding[]): ExplainedFinding[] {
  return findings.map(explainFinding);
}
