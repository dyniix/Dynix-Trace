import { useEffect, useState } from "react";
import { AlertTriangle, LoaderCircle, RefreshCw } from "lucide-react";
import { CONSOLE, EVIDENCE } from "@/data";
import { ScannerApiError, type Finding, type ScannerClient } from "@/lib/scanner-api";

const SEVERITY_TONES: Record<string, string> = {
  critical: "border-red-400/40 bg-red-500/12 text-red-200/95",
  high: "border-red-400/35 bg-red-500/10 text-red-200/90",
  medium: "border-orange-300/35 bg-orange-400/10 text-orange-100/90",
  low: "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85",
  info: "border-white/15 bg-white/[0.04] text-white/60",
};

function errorText(error: unknown): string {
  if (error instanceof ScannerApiError) return error.message;
  if (error instanceof Error) return error.message;
  return CONSOLE.findingsLoadFailed;
}

export default function FindingsList({
  client,
  scanId,
}: {
  client: ScannerClient;
  scanId: string;
}) {
  const [findings, setFindings] = useState<Finding[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    client
      .getFindings(scanId)
      .then((result) => {
        if (cancelled) return;
        setFindings(result);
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
      <div className="flex items-center gap-2.5 px-1 py-4 text-[12px] text-white/50" role="status">
        <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
        {CONSOLE.findingsLabel}…
      </div>
    );
  }

  if (error !== null) {
    return (
      <div className="flex flex-wrap items-center gap-3 px-1 py-4 text-[12px] text-red-200/90">
        <span>{CONSOLE.findingsLoadFailed}</span>
        <span className="text-white/45">{error}</span>
        <button
          type="button"
          onClick={() => setReloadToken((token) => token + 1)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
        >
          <RefreshCw aria-hidden className="size-3" />
          {CONSOLE.reload}
        </button>
      </div>
    );
  }

  if (findings.length === 0) {
    return <p className="px-1 pb-2 text-[12px] text-white/50">{CONSOLE.findingsEmpty}</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {findings.map((finding) => (
        <li key={finding.findingId} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                SEVERITY_TONES[finding.severity] ?? SEVERITY_TONES.info
              }`}
            >
              <AlertTriangle aria-hidden className="size-3" />
              {finding.severity}
            </span>
            <span className="text-[13px] font-semibold text-white/90">{finding.title}</span>
          </div>
          <p className="mt-2 text-[12px] leading-5 text-white/65">{finding.description}</p>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/40">
            <span>Category: {finding.category}</span>
            <span>Rule: {finding.ruleId}</span>
            <span>Verification: {finding.verificationStatus}</span>
            <span>Evidence refs: {finding.evidenceReferences.length}</span>
          </div>

          <details className="mt-3 border-t border-white/[0.08] pt-2.5">
            <summary className="cursor-pointer font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60">
              {EVIDENCE.integrityDetails}
            </summary>
            <div className="mt-2 flex flex-col gap-2.5">
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
                  {EVIDENCE.integrityReferences}
                </p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {finding.evidenceReferences.map((reference) => (
                    <li key={`${reference.kind}:${reference.refId}`} className="font-mono text-[10.5px] text-white/55">
                      {reference.label}
                      <span className="ml-2 text-white/30">
                        {reference.kind} · {reference.refId}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {finding.integrity !== undefined && (
                <>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-white/45">
                    <span>
                      {EVIDENCE.integrityClassification}: {finding.integrity.classification}
                    </span>
                    <span>
                      {EVIDENCE.integrityConfidence}: {finding.integrity.confidence}
                    </span>
                    {finding.integrity.baselineReferenceId !== null && (
                      <span>Reference: {finding.integrity.baselineReferenceId}</span>
                    )}
                  </div>
                  <ul className="flex list-disc flex-col gap-0.5 pl-4">
                    {finding.integrity.observedFacts.map((fact) => (
                      <li key={fact} className="text-[11px] leading-5 text-white/60">
                        {fact}
                      </li>
                    ))}
                    {finding.integrity.referenceFacts.map((fact) => (
                      <li key={fact} className="text-[11px] leading-5 text-white/45">
                        {fact}
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11.5px] leading-5 text-white/65">
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
                      {EVIDENCE.integrityNextStep}:
                    </span>{" "}
                    {finding.integrity.recommendedNextStep}
                  </p>
                </>
              )}

              {finding.alternativeExplanations.length > 0 && (
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
                    {EVIDENCE.integrityAlternatives}
                  </p>
                  <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
                    {finding.alternativeExplanations.map((alternative) => (
                      <li key={alternative} className="text-[11px] leading-5 text-white/60">
                        {alternative}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {finding.limitations.length > 0 && (
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
                    {CONSOLE.limitationsLabel}
                  </p>
                  <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
                    {finding.limitations.map((limitation) => (
                      <li key={limitation} className="text-[11px] leading-5 text-white/50">
                        {limitation}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
