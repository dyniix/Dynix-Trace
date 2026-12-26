import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileText,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type InvestigationReport,
  type ScannerClient,
} from "@/lib/scanner-api";
import { formatTimestamp } from "@/lib/scan-format";

function download(name: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function List({ title, items, testId }: { title: string; items: readonly string[]; testId?: string }) {
  if (items.length === 0) return null;
  return (
    <div data-testid={testId}>
      <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">{title}</p>
      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
        {items.map((item) => (
          <li key={item} className="text-[11px] leading-4 text-white/50">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Section({
  title,
  children,
  defaultOpen = false,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  testId?: string;
}) {
  return (
    <details
      className="group rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
      open={defaultOpen}
      data-testid={testId}
    >
      <summary className="cursor-pointer list-none font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/45 transition hover:text-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60">
        {title}
      </summary>
      <div className="mt-2.5 flex flex-col gap-2.5">{children}</div>
    </details>
  );
}

export default function InvestigationReportPanel({
  client,
  scanId,
}: {
  client: ScannerClient;
  scanId: string;
}) {
  const [report, setReport] = useState<InvestigationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await client.getInvestigationReport(scanId));
    } catch (caught: unknown) {
      setError(
        caught instanceof ScannerApiError || caught instanceof Error
          ? caught.message
          : EVIDENCE.reportLoadFailed,
      );
    } finally {
      setLoading(false);
    }
  }, [client, scanId]);

  useEffect(() => {
    void load();
  }, [load, reloadToken]);

  const exportMarkdown = useCallback(async () => {
    setExporting(true);
    setExportError(null);
    try {
      const markdown = await client.getInvestigationReportMarkdown(scanId);
      download(`dynix-trace-${scanId}-report.md`, markdown, "text/markdown;charset=utf-8");
    } catch (caught: unknown) {
      setExportError(
        caught instanceof ScannerApiError || caught instanceof Error
          ? caught.message
          : EVIDENCE.reportExportFailed,
      );
    } finally {
      setExporting(false);
    }
  }, [client, scanId]);

  const exportJson = useCallback(() => {
    if (report === null) return;
    download(
      `dynix-trace-${scanId}-report.json`,
      JSON.stringify(report, null, 2),
      "application/json",
    );
  }, [report, scanId]);

  return (
    <section
      id="investigation-report"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="investigation-report"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileText aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.reportLabel}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportJson}
            disabled={report === null}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[10px] uppercase tracking-[0.12em] text-white/70 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            <Download aria-hidden className="size-3" />
            {EVIDENCE.reportExportJson}
          </button>
          <button
            type="button"
            onClick={() => void exportMarkdown()}
            disabled={exporting}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[10px] uppercase tracking-[0.12em] text-white/70 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            {exporting ? (
              <LoaderCircle aria-hidden className="size-3 animate-spin" />
            ) : (
              <Download aria-hidden className="size-3" />
            )}
            {EVIDENCE.reportExportMarkdown}
          </button>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.reportLoading}
        </div>
      )}

      {error !== null && (
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
          <span>{EVIDENCE.reportLoadFailed}</span>
          <span className="text-white/45">{error}</span>
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            <RefreshCw aria-hidden className="size-3" />
            {EVIDENCE.retry}
          </button>
        </div>
      )}

      {exportError !== null && (
        <div
          className="mt-3 flex items-center gap-2.5 rounded-xl border border-orange-300/20 bg-orange-400/[0.05] px-3.5 py-2.5 text-[11.5px] text-orange-100/85"
          data-testid="report-export-error"
        >
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          {EVIDENCE.reportExportFailed} {exportError}
        </div>
      )}

      {report !== null && (
        <div className="flex flex-col gap-2.5" data-testid="report-body">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[9px] uppercase tracking-[0.12em] text-white/35">
              <span>
                {EVIDENCE.reportId} {report.reportId}
              </span>
              <span>
                {EVIDENCE.reportSchema} v{report.reportSchemaVersion}
              </span>
              <span>{formatTimestamp(report.createdAt)}</span>
              <span
                className={`rounded-full border px-2 py-0.5 ${
                  report.status === "COMPLETE"
                    ? "border-emerald-300/25 bg-emerald-400/[0.07] text-emerald-100/85"
                    : "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85"
                }`}
              >
                {report.status}
              </span>
            </div>
            <p className="mt-2 text-[11.5px] leading-5 text-white/65">
              {report.executiveSummary.summary}
            </p>
          </div>

          <Section title={EVIDENCE.reportSectionCoverage} defaultOpen testId="report-coverage">
            <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9.5px] text-white/40">
              <span>completed: {report.scanCoverage.modulesCompleted.join(", ") || "none"}</span>
              <span>partial: {report.scanCoverage.modulesPartiallyCompleted.join(", ") || "none"}</span>
              <span>skipped: {report.scanCoverage.modulesSkipped.join(", ") || "none"}</span>
              <span>unavailable: {report.scanCoverage.modulesUnavailable.join(", ") || "none"}</span>
              <span>failed: {report.scanCoverage.modulesFailed.join(", ") || "none"}</span>
            </div>
            <List
              title={EVIDENCE.reportUnavailableSources}
              items={report.scanCoverage.unavailableSources}
              testId="report-unavailable"
            />
          </Section>

          <Section title={EVIDENCE.reportSectionFindings} testId="report-findings">
            {report.deterministicFindings.length === 0 ? (
              <p className="text-[11px] leading-4 text-white/45">
                {EVIDENCE.reportNoFindingsNote}
              </p>
            ) : (
              report.deterministicFindings.map((finding) => (
                <div
                  key={finding.findingId}
                  className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
                >
                  <p className="text-[11.5px] text-white/80">{finding.title}</p>
                  <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-white/35">
                    {finding.severity} · {finding.classification} · {finding.category}
                  </p>
                  <p className="mt-1 break-all font-mono text-[9px] text-white/30">
                    {finding.evidenceReferences.join(" · ")}
                  </p>
                </div>
              ))
            )}
          </Section>

          <Section title={EVIDENCE.reportSectionIntegrity} testId="report-integrity">
            <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9.5px] text-white/40">
              <span>
                baseline: {report.integrityAnalysis.baselineStatus ?? "not available"}
              </span>
              <span>matches: {report.integrityAnalysis.verifiedMatches}</span>
              <span>mismatches: {report.integrityAnalysis.verifiedMismatches}</span>
              <span>unverified: {report.integrityAnalysis.unverifiedFiles}</span>
              <span>conflicts: {report.integrityAnalysis.conflictingReferences}</span>
            </div>
          </Section>

          <Section title={EVIDENCE.reportSectionHistory} testId="report-history">
            <p className="font-mono text-[9.5px] text-white/40">
              {EVIDENCE.reportPreviousScan} {report.historicalChanges.previousScanId ?? "none"} ·{" "}
              {report.historicalChanges.comparisonStatus}
            </p>
            {report.historicalChanges.changes.map((change) => (
              <p key={change.changeId} className="text-[11px] leading-4 text-white/50">
                {change.category} — {change.itemLabel}
              </p>
            ))}
          </Section>

          <Section title={EVIDENCE.reportSectionAi} testId="report-ai">
            {report.aiInterpretations.length === 0 ? (
              <p className="text-[11px] leading-4 text-white/45">{EVIDENCE.reportNoAi}</p>
            ) : (
              report.aiInterpretations.map((analysis) => (
                <div key={analysis.analysisId} className="rounded-lg border border-violet-300/15 bg-violet-400/[0.04] px-2.5 py-2">
                  <p className="text-[11.5px] leading-5 text-white/70">{analysis.summary}</p>
                  <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-white/35">
                    {analysis.provider} · {analysis.model} · {EVIDENCE.aiAnalysisAdvisory}
                  </p>
                </div>
              ))
            )}
          </Section>

          <Section title={EVIDENCE.reportSectionQuestions} testId="report-questions">
            <List
              title={EVIDENCE.reportUnresolved}
              items={report.unresolvedQuestions}
              testId="report-unresolved"
            />
          </Section>

          <Section title={EVIDENCE.reportSectionMethodology} testId="report-methodology">
            <List title={EVIDENCE.reportMethods} items={report.methodology.collectionMethods} />
            <List title={EVIDENCE.reportUnsupported} items={report.methodology.unsupportedChecks} />
            <List
              title={EVIDENCE.reportSelectionLimits}
              items={report.methodology.evidenceSelectionLimitations}
            />
          </Section>

          <Section title={EVIDENCE.reportSectionFinal} defaultOpen testId="report-final">
            <List title={EVIDENCE.reportEstablished} items={report.finalSummary.established} />
            <List title={EVIDENCE.reportUncertain} items={report.finalSummary.uncertain} />
            <List title={EVIDENCE.reportNext} items={report.finalSummary.investigateNext} />
          </Section>
        </div>
      )}
    </section>
  );
}
