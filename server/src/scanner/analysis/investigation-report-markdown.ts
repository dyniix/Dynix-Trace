import type { InvestigationReport } from "./investigation-report.ts";

/**
 * Phase 2D.3 — deterministic Markdown renderer.
 *
 * The renderer only formats the validated report. Every collected string is
 * escaped so that metadata can never become active markup, and the same
 * validated data is used for the JSON and the Markdown export.
 */

function escapeMarkdown(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/([`*_[\]<>|])/g, "\\$1")
    .replace(/\r?\n/g, " ")
    .trim();
}

function bullet(values: readonly string[], empty: string): string {
  if (values.length === 0) return `- ${escapeMarkdown(empty)}\n`;
  return values.map((value) => `- ${escapeMarkdown(value)}\n`).join("");
}

function heading(level: number, title: string): string {
  return `${"#".repeat(level)} ${escapeMarkdown(title)}\n\n`;
}

/**
 * Renders the validated report as Markdown. The output contains no secret,
 * no API key and no unescaped collected string.
 */
export function renderInvestigationReportMarkdown(report: InvestigationReport): string {
  const parts: string[] = [];

  parts.push(heading(1, "DYNIX TRACE — Investigation Report"));
  parts.push(
    `- Report id: ${escapeMarkdown(report.reportId)}\n` +
      `- Scan id: ${escapeMarkdown(report.scanId)}\n` +
      `- Report schema version: ${report.reportSchemaVersion}\n` +
      `- Created at: ${escapeMarkdown(report.createdAt)}\n` +
      `- Scan status: ${escapeMarkdown(report.scanStatus)}\n` +
      `- Report status: ${escapeMarkdown(report.status)}\n` +
      `- Scan started: ${escapeMarkdown(report.scanStartedAt ?? "unknown")}\n` +
      `- Scan completed: ${escapeMarkdown(report.scanCompletedAt ?? "unknown")}\n\n`,
  );

  parts.push(heading(2, "Executive summary"));
  parts.push(`${escapeMarkdown(report.executiveSummary.summary)}\n\n`);
  parts.push(
    `- Completeness: ${escapeMarkdown(report.executiveSummary.completeness)}\n` +
      `- Deterministic findings: ${report.executiveSummary.deterministicFindingCount}\n` +
      `- AI analysis available: ${report.executiveSummary.aiAnalysisAvailable ? "yes" : "no"}\n` +
      `- Major limitations: ${report.executiveSummary.majorLimitations.length}\n\n`,
  );
  parts.push(bullet(report.executiveSummary.majorLimitations, "No limitation was recorded."));

  parts.push(heading(2, "Scan coverage"));
  parts.push(
    `- Modules completed: ${escapeMarkdown(report.scanCoverage.modulesCompleted.join(", ") || "none")}\n` +
      `- Modules partially completed: ${escapeMarkdown(report.scanCoverage.modulesPartiallyCompleted.join(", ") || "none")}\n` +
      `- Modules skipped: ${escapeMarkdown(report.scanCoverage.modulesSkipped.join(", ") || "none")}\n` +
      `- Modules unavailable: ${escapeMarkdown(report.scanCoverage.modulesUnavailable.join(", ") || "none")}\n` +
      `- Modules failed: ${escapeMarkdown(report.scanCoverage.modulesFailed.join(", ") || "none")}\n` +
      `- Modules cancelled: ${escapeMarkdown(report.scanCoverage.modulesCancelled.join(", ") || "none")}\n` +
      `- Evidence omitted from the AI analysis: ${report.scanCoverage.aiOmittedEvidenceCount}\n\n`,
  );
  parts.push(bullet(report.scanCoverage.unavailableSources, "Every source was available."));

  parts.push(heading(2, "Deterministic findings"));
  if (report.deterministicFindings.length === 0) {
    parts.push("No deterministic finding was recorded. This is not proof that the system is clean.\n\n");
  } else {
    for (const finding of report.deterministicFindings) {
      parts.push(
        `### ${escapeMarkdown(finding.title)}\n\n` +
          `- Finding id: ${escapeMarkdown(finding.findingId)}\n` +
          `- Category: ${escapeMarkdown(finding.category)}\n` +
          `- Rule: ${escapeMarkdown(finding.ruleId)}\n` +
          `- Severity: ${escapeMarkdown(finding.severity)}\n` +
          `- Classification: ${escapeMarkdown(finding.classification)}\n` +
          `- Evidence: ${escapeMarkdown(finding.evidenceReferences.join(", ") || "none")}\n\n` +
          `${escapeMarkdown(finding.summary)}\n\n`,
      );
      parts.push(bullet(finding.alternativeExplanations, "No alternative explanation was recorded."));
      parts.push(bullet(finding.limitations, "No limitation was recorded."));
    }
  }

  parts.push(heading(2, "Integrity analysis"));
  parts.push(
    `- Baseline available: ${report.integrityAnalysis.baselineAvailable ? "yes" : "no"}\n` +
      `- Baseline status: ${escapeMarkdown(report.integrityAnalysis.baselineStatus ?? "not available")}\n` +
      `- Verified matches: ${report.integrityAnalysis.verifiedMatches}\n` +
      `- Verified mismatches: ${report.integrityAnalysis.verifiedMismatches}\n` +
      `- Unverified files: ${report.integrityAnalysis.unverifiedFiles}\n` +
      `- Inconclusive comparisons: ${report.integrityAnalysis.inconclusiveComparisons}\n` +
      `- Conflicting references: ${report.integrityAnalysis.conflictingReferences}\n\n`,
  );

  parts.push(heading(2, "Historical changes"));
  parts.push(
    `- Previous scan: ${escapeMarkdown(report.historicalChanges.previousScanId ?? "none")}\n` +
      `- Previous scan completed: ${escapeMarkdown(report.historicalChanges.previousCompletedAt ?? "unknown")}\n` +
      `- Comparison status: ${escapeMarkdown(report.historicalChanges.comparisonStatus)}\n\n`,
  );
  if (report.historicalChanges.changes.length === 0) {
    parts.push("No historical change was recorded for this scan.\n\n");
  } else {
    for (const change of report.historicalChanges.changes) {
      parts.push(
        `- ${escapeMarkdown(`${change.category} — ${change.itemLabel}`)} ` +
          `(previous evidence: ${escapeMarkdown(change.previousEvidenceId ?? "none")}, ` +
          `current evidence: ${escapeMarkdown(change.currentEvidenceId ?? "none")})\n`,
      );
    }
    parts.push("\n");
  }
  parts.push(bullet(report.historicalChanges.changesNotEvaluated, "Every change could be evaluated."));
  parts.push(bullet(report.historicalChanges.scopeDifferences, "No scope difference was recorded."));
  parts.push(bullet(report.historicalChanges.missingHistoricalEvidence, "No historical evidence was missing."));

  parts.push(heading(2, "AI interpretations (advisory)"));
  if (report.aiInterpretations.length === 0) {
    parts.push("No AI analysis is available for this scan. The report contains deterministic data only.\n\n");
  } else {
    for (const analysis of report.aiInterpretations) {
      parts.push(
        `### ${escapeMarkdown(analysis.analysisId)}\n\n` +
          `- Provider: ${escapeMarkdown(analysis.provider)} · model: ${escapeMarkdown(analysis.model)} · prompt v${analysis.promptVersion}\n` +
          `- Advisory only: the AI cannot change a deterministic finding.\n\n` +
          `${escapeMarkdown(analysis.summary)}\n\n`,
      );
      parts.push(bullet(analysis.observations, "No observation was recorded."));
      parts.push(bullet(analysis.alternativeExplanations, "No alternative explanation was recorded."));
      parts.push(bullet(analysis.uncertainties, "No uncertainty was recorded."));
      parts.push(bullet(analysis.nextSteps, "No next step was suggested."));
    }
  }

  parts.push(heading(2, "Unresolved questions"));
  parts.push(bullet(report.unresolvedQuestions, "Nothing is known to be unresolved."));

  parts.push(heading(2, "Methodology and limitations"));
  parts.push(bullet(report.methodology.collectionMethods, "No collection method was recorded."));
  parts.push(bullet(report.methodology.detectionCoverage, "No detection rule was triggered."));
  parts.push(bullet(report.methodology.unsupportedChecks, "No check was unsupported."));
  parts.push(
    bullet(report.methodology.evidenceSelectionLimitations, "No evidence-selection limitation applied."),
  );
  parts.push(
    `- AI provider: ${escapeMarkdown(report.methodology.aiProvider ?? "none")}\n` +
      `- AI model: ${escapeMarkdown(report.methodology.aiModel ?? "none")}\n` +
      `- AI prompt version: ${report.methodology.aiPromptVersion ?? "none"}\n\n`,
  );

  parts.push(heading(2, "Final summary"));
  parts.push("**Established**\n\n");
  parts.push(bullet(report.finalSummary.established, "Nothing was established."));
  parts.push("**Uncertain**\n\n");
  parts.push(bullet(report.finalSummary.uncertain, "Nothing is recorded as uncertain."));
  parts.push("**Investigate next**\n\n");
  parts.push(bullet(report.finalSummary.investigateNext, "No further check is suggested."));

  return parts.join("");
}
