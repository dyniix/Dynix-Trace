import { useEffect, useState } from "react";
import { LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { CONSOLE, EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type IntegrityClassification,
  type IntegrityOverview as IntegrityOverviewData,
  type ScannerClient,
} from "@/lib/scanner-api";
import { formatTimestamp } from "@/lib/scan-format";

const CLASSIFICATION_TONES: Record<IntegrityClassification, string> = {
  INTEGRITY_MATCH: "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90",
  INTEGRITY_MISMATCH: "border-red-400/35 bg-red-500/10 text-red-200/90",
  LEGITIMATE_UPDATE_MISMATCH: "border-amber-300/30 bg-amber-400/10 text-amber-100/90",
  UNVERIFIED_FILE: "border-white/15 bg-white/[0.04] text-white/60",
  SIGNATURE_ANOMALY: "border-orange-300/35 bg-orange-400/10 text-orange-100/90",
  MISSING_EXPECTED_FILE: "border-orange-300/35 bg-orange-400/10 text-orange-100/90",
  BASELINE_CONFLICT: "border-red-400/35 bg-red-500/10 text-red-200/90",
  INSUFFICIENT_EVIDENCE: "border-white/15 bg-white/[0.04] text-white/60",
  COLLECTION_WARNING: "border-white/15 bg-white/[0.04] text-white/60",
};

function label(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function errorText(error: unknown): string {
  if (error instanceof ScannerApiError) return error.message;
  if (error instanceof Error) return error.message;
  return EVIDENCE.integrityLoadFailed;
}

function SummaryCell({ labelText, value, tone }: { labelText: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2">
      <p className="truncate text-[10px] text-white/40">{labelText}</p>
      <p className={`mt-0.5 font-mono text-[15px] tabular-nums ${value === 0 ? "text-white/30" : tone}`}>
        {value}
      </p>
    </div>
  );
}

function FactList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">{title}</p>
      <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
        {items.map((item) => (
          <li key={item} className="text-[11px] leading-5 text-white/60">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function IntegrityOverview({
  client,
  scanId,
}: {
  client: ScannerClient;
  scanId: string;
}) {
  const [data, setData] = useState<IntegrityOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    client
      .getIntegrity(scanId)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setLoading(false);
      })
      .catch((caught) => {
        if (cancelled) return;
        setError(errorText(caught));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, scanId, reloadToken]);

  if (loading) {
    return (
      <div id="integrity-overview" className="reading-panel scroll-mt-4 p-4 sm:p-5" data-testid="integrity-overview">
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.integrityLoading}
        </div>
      </div>
    );
  }

  if (error !== null) {
    return (
      <div id="integrity-overview" className="reading-panel scroll-mt-4 p-4 sm:p-5" data-testid="integrity-overview">
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
          <span>{EVIDENCE.integrityLoadFailed}</span>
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
      </div>
    );
  }

  const baseline = data?.baseline ?? null;
  const summary = data?.summary;
  const assessments = data?.assessments ?? [];
  const status = baseline?.status ?? null;

  return (
    <section
      id="integrity-overview"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="integrity-overview"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.integrityLabel}
          </h2>
        </div>
        {status !== null && (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] ${
              status === "VERIFIED_AVAILABLE"
                ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90"
                : status === "UNAVAILABLE"
                  ? "border-red-400/30 bg-red-500/10 text-red-200/90"
                  : "border-amber-300/30 bg-amber-400/10 text-amber-100/90"
            }`}
          >
            {EVIDENCE.integrityStatuses[status]}
          </span>
        )}
      </div>

      {baseline === null ? (
        <p className="text-[12px] leading-5 text-white/55">{EVIDENCE.integrityNoComparison}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-[11px] leading-5 text-white/45">{EVIDENCE.integrityBasis}</p>

          {status !== "VERIFIED_AVAILABLE" && (
            <p className="rounded-lg border border-amber-300/25 bg-amber-400/[0.06] px-3 py-2 text-[11.5px] leading-5 text-amber-100/85">
              {status === "UNAVAILABLE" ? EVIDENCE.integrityUnavailable : EVIDENCE.integrityNoVerified}
            </p>
          )}

          {summary !== undefined && (
            <>
              <p className="text-[12px] text-white/60">
                {EVIDENCE.integrityCoverage(summary.filesAssessed)}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <SummaryCell labelText={EVIDENCE.integrityMatches} value={summary.matches} tone="text-emerald-300" />
                <SummaryCell labelText={EVIDENCE.integrityMismatches} value={summary.mismatches} tone="text-red-300" />
                <SummaryCell labelText={EVIDENCE.integrityUpdates} value={summary.updateMismatches} tone="text-amber-300" />
                <SummaryCell labelText={EVIDENCE.integrityUnverified} value={summary.unverified} tone="text-white/75" />
                <SummaryCell labelText={EVIDENCE.integrityAnomalies} value={summary.signatureAnomalies} tone="text-orange-300" />
                <SummaryCell labelText={EVIDENCE.integrityMissing} value={summary.missingExpected} tone="text-orange-300" />
                <SummaryCell labelText={EVIDENCE.integrityConflicts} value={summary.conflicts} tone="text-red-300" />
                <SummaryCell labelText={EVIDENCE.integrityInconclusive} value={summary.insufficientEvidence} tone="text-white/75" />
              </div>
            </>
          )}

          <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/35">
            <span>{baseline.catalogId}</span>
            <span>{baseline.provenance}</span>
            <span>{EVIDENCE.integrityEntries(baseline.verifiedEntries, baseline.totalEntries)}</span>
            <span>{formatTimestamp(baseline.loadedAt)}</span>
          </div>

          {baseline.limitations.length > 0 && (
            <ul className="flex list-disc flex-col gap-1 pl-4">
              {baseline.limitations.map((limitation) => (
                <li key={limitation} className="text-[11px] leading-5 text-white/45">
                  {limitation}
                </li>
              ))}
            </ul>
          )}

          {assessments.length > 0 && (
            <ul className="flex flex-col gap-2">
              {assessments.map((assessment) => (
                <li key={assessment.assessmentId} className="rounded-xl border border-white/10 bg-white/[0.025]">
                  <details open={assessment.classification === "INTEGRITY_MISMATCH"}>
                    <summary className="cursor-pointer list-none px-3.5 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.12em] ${CLASSIFICATION_TONES[assessment.classification]}`}
                        >
                          {label(assessment.classification)}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white/80">
                          {assessment.relativePath}
                        </span>
                        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/35">
                          {label(assessment.comparisonStatus)}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/30">
                        {assessment.family} · {EVIDENCE.integrityConfidence}: {assessment.confidence}
                        {assessment.updatePossible ? ` · ${EVIDENCE.integrityUpdatePossible}` : ""}
                      </p>
                    </summary>
                    <div className="flex flex-col gap-2.5 border-t border-white/[0.08] px-3.5 py-3">
                      <FactList title={EVIDENCE.integrityObserved} items={assessment.observedFacts} />
                      <FactList title={EVIDENCE.integrityReference} items={assessment.referenceFacts} />
                      <FactList title={EVIDENCE.integrityAlternatives} items={assessment.alternativeExplanations} />
                      <FactList title={CONSOLE.limitationsLabel} items={assessment.limitations} />
                      <div>
                        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
                          {EVIDENCE.integrityNextStep}
                        </p>
                        <p className="mt-1 text-[11.5px] leading-5 text-white/65">
                          {assessment.recommendedNextStep}
                        </p>
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}

          {data !== null && data.count > assessments.length && (
            <p className="text-[10.5px] text-white/35">
              {EVIDENCE.integrityMore(assessments.length, data.count)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
