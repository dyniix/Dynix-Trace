import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  LoaderCircle,
  MessageSquareWarning,
  RefreshCw,
  ShieldQuestion,
} from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type AiFindingAnalysisResult,
  type AiAnalysisStatement,
  type ScanAiAnalysis,
  type ScannerClient,
} from "@/lib/scanner-api";
import { formatTimestamp } from "@/lib/scan-format";

const KIND_TONES: Record<AiAnalysisStatement["kind"], string> = {
  FACT: "border-cyan-300/20 bg-cyan-400/[0.05] text-cyan-100/85",
  CLASSIFICATION: "border-emerald-300/20 bg-emerald-400/[0.05] text-emerald-100/85",
  INTERPRETATION: "border-violet-300/25 bg-violet-400/[0.06] text-violet-100/90",
  QUESTION: "border-white/12 bg-white/[0.03] text-white/60",
};

const KIND_LABELS: Record<AiAnalysisStatement["kind"], string> = {
  FACT: "Verified scanner fact",
  CLASSIFICATION: "Deterministic classification",
  INTERPRETATION: "AI interpretation",
  QUESTION: "Unresolved question",
};

const CERTAINTY_TONES: Record<string, string> = {
  LOW: "border-white/15 bg-white/[0.04] text-white/60",
  MODERATE: "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85",
  HIGH: "border-emerald-300/25 bg-emerald-400/[0.07] text-emerald-100/85",
  INSUFFICIENT_EVIDENCE: "border-orange-300/25 bg-orange-400/[0.07] text-orange-100/85",
};

function isFindingAnalysis(
  analysis: ScanAiAnalysis,
): analysis is ScanAiAnalysis & { result: AiFindingAnalysisResult } {
  return (
    analysis.result !== null &&
    "statements" in analysis.result &&
    "interpretationCertainty" in analysis.result
  );
}

function Section({
  title,
  items,
  testId,
}: {
  title: string;
  items: readonly string[];
  testId?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div data-testid={testId}>
      <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
        {title}
      </p>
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

export default function AiInterpretationPanel({
  client,
  scanId,
}: {
  client: ScannerClient;
  scanId: string;
}) {
  const [analyses, setAnalyses] = useState<ScanAiAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await client.getAnalyses(scanId);
      setAnalyses(page.analyses);
    } catch (caught: unknown) {
      setError(
        caught instanceof ScannerApiError || caught instanceof Error
          ? caught.message
          : EVIDENCE.aiAnalysisLoadFailed,
      );
    } finally {
      setLoading(false);
    }
  }, [client, scanId]);

  useEffect(() => {
    void load();
  }, [load, reloadToken]);

  const run = useCallback(async () => {
    setRunning(true);
    setRunError(null);
    try {
      const analysis = await client.runAnalysis(scanId, "finding-analysis");
      setAnalyses((previous) => [analysis, ...previous]);
    } catch (caught: unknown) {
      setRunError(
        caught instanceof ScannerApiError || caught instanceof Error
          ? caught.message
          : EVIDENCE.aiAnalysisFailed,
      );
    } finally {
      setRunning(false);
    }
  }, [client, scanId]);

  const completed = analyses.find((analysis) => analysis.status === "COMPLETED");
  const failed = analyses.find((analysis) => analysis.status === "FAILED");

  return (
    <section
      id="ai-interpretation"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="ai-interpretation"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BrainCircuit aria-hidden className="size-3.5 text-violet-200/80" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.aiInterpretationLabel}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={running}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-violet-300/25 bg-violet-400/[0.06] px-3 text-[10px] uppercase tracking-[0.12em] text-violet-100/85 transition hover:bg-violet-400/[0.12] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/60"
        >
          {running ? (
            <LoaderCircle aria-hidden className="size-3 animate-spin" />
          ) : (
            <RefreshCw aria-hidden className="size-3" />
          )}
          {running ? EVIDENCE.aiAnalysisRunning : EVIDENCE.aiAnalysisRun}
        </button>
      </div>

      <p className="mb-3.5 max-w-3xl text-[11px] leading-5 text-white/40">
        {EVIDENCE.aiInterpretationBasis}
      </p>

      {loading && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.aiAnalysisLoading}
        </div>
      )}

      {!loading && error !== null && (
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
          <span>{EVIDENCE.aiAnalysisLoadFailed}</span>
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

      {runError !== null && (
        <div
          className="mb-3 flex items-start gap-2.5 rounded-xl border border-orange-300/20 bg-orange-400/[0.05] px-3.5 py-3 text-[11.5px] leading-5 text-orange-100/85"
          data-testid="ai-analysis-error"
        >
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {EVIDENCE.aiAnalysisFailed} {runError}
          </span>
        </div>
      )}

      {!loading && error === null && analyses.length === 0 && runError === null && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/45">
          <ShieldQuestion aria-hidden className="size-4 text-white/30" />
          {EVIDENCE.aiAnalysisEmpty}
        </div>
      )}

      {failed !== undefined && failed !== null && (
        <div
          className="mb-3 flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-3 text-[11.5px] leading-5 text-white/50"
          data-testid="ai-analysis-failed"
        >
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-200/70" />
          <span>
            {EVIDENCE.aiAnalysisFailed} {failed.errorCode ?? "UNKNOWN"} — {failed.errorMessage}
          </span>
        </div>
      )}

      {completed !== undefined && completed !== null && completed.result !== null && (
        <div className="flex flex-col gap-3.5" data-testid="ai-analysis-result">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-violet-300/15 bg-violet-400/[0.04] px-3.5 py-2.5">
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-violet-100/60">
              {EVIDENCE.aiInterpretationLabel}
            </span>
            <span className="text-[11.5px] leading-5 text-white/65">
              {completed.result.summary}
            </span>
            {isFindingAnalysis(completed) && (
              <span
                className={`ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${
                  CERTAINTY_TONES[completed.result.interpretationCertainty] ??
                  CERTAINTY_TONES.LOW
                }`}
              >
                {completed.result.interpretationCertainty}
              </span>
            )}
          </div>

          {isFindingAnalysis(completed) && (
            <>
              <div className="grid gap-2 lg:grid-cols-2">
                {completed.result.statements.map((statement, index) => (
                  <div
                    key={`${statement.kind}-${index}`}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3"
                    data-testid="ai-statement"
                  >
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] ${KIND_TONES[statement.kind]}`}
                    >
                      {KIND_LABELS[statement.kind]}
                    </span>
                    <p className="mt-2 text-[11.5px] leading-5 text-white/70">
                      {statement.statement}
                    </p>
                    {statement.evidenceIds.length > 0 && (
                      <p className="mt-1.5 break-all font-mono text-[9px] leading-4 text-white/30">
                        {statement.evidenceIds.join(" · ")}
                      </p>
                    )}
                    {statement.generalAdvice === true && (
                      <p className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.12em] text-white/25">
                        {EVIDENCE.aiAnalysisGeneralAdvice}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <Section
                  title={EVIDENCE.aiAnalysisExplanations}
                  items={completed.result.possibleExplanations}
                  testId="ai-explanations"
                />
                <Section
                  title={EVIDENCE.aiAnalysisAlternatives}
                  items={completed.result.alternativeLegitimateExplanations}
                  testId="ai-alternatives"
                />
                <Section
                  title={EVIDENCE.aiAnalysisUncertainties}
                  items={[
                    ...completed.result.uncertainties,
                    ...completed.result.missingInformation,
                  ]}
                  testId="ai-uncertainties"
                />
                <Section
                  title={EVIDENCE.aiAnalysisCoverage}
                  items={completed.result.coverageLimitations}
                  testId="ai-coverage"
                />
              </div>

              {isFindingAnalysis(completed) &&
            (completed.result.potentialFalsePositives ?? []).length > 0 && (
              <div data-testid="ai-false-positives">
                <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
                  {EVIDENCE.aiFalsePositives}
                </p>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                  {(completed.result.potentialFalsePositives ?? []).map((value) => (
                    <li key={value} className="text-[11px] leading-4 text-white/50">
                      {value}
                    </li>
                  ))}
                </ul>
              </div>
            )}

          {completed.result.nextSteps.length > 0 && (
                <div data-testid="ai-next-steps">
                  <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
                    {EVIDENCE.aiAnalysisNextSteps}
                  </p>
                  <ul className="mt-1.5 flex flex-col gap-1.5">
                    {completed.result.nextSteps.map((step) => (
                      <li
                        key={step.action}
                        className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
                      >
                        <p className="text-[11px] leading-4 text-white/60">{step.action}</p>
                        <p className="mt-0.5 text-[10px] leading-4 text-white/30">
                          {step.resolves}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {completed.result.disagreements.length > 0 && (
                <div
                  className="rounded-xl border border-amber-300/20 bg-amber-400/[0.04] px-3.5 py-3"
                  data-testid="ai-disagreements"
                >
                  <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-amber-100/70">
                    <MessageSquareWarning aria-hidden className="size-3.5" />
                    {EVIDENCE.aiAnalysisDisagreement}
                  </p>
                  <ul className="mt-1.5 flex flex-col gap-1">
                    {completed.result.disagreements.map((disagreement) => (
                      <li key={disagreement.findingId} className="text-[11px] leading-4 text-white/55">
                        <span className="font-mono text-[9.5px] text-white/40">
                          {disagreement.findingId}
                        </span>{" "}
                        — {disagreement.aiStatement}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] pt-2 font-mono text-[9px] uppercase tracking-[0.12em] text-white/30">
            <span>
              {completed.provider} · {completed.model}
            </span>
            <span>
              {EVIDENCE.aiAnalysisPrompt} v{completed.promptVersion}
            </span>
            <span>{formatTimestamp(completed.createdAt)}</span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 aria-hidden className="size-3 text-emerald-200/70" />
              {EVIDENCE.aiAnalysisAdvisory}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
