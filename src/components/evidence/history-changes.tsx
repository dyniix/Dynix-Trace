import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  GitCompareArrows,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type HistoryChange,
  type HistoryComparisonStatus,
  type HistoryDomainComparison,
  type HistoryDomainStatus,
  type HistoryEvidenceKind,
  type HistoryOverview,
  type ScannerClient,
} from "@/lib/scanner-api";
import { formatTimestamp } from "@/lib/scan-format";

const PAGE_SIZE = 100;

type SectionState = {
  data: HistoryOverview | null;
  loading: boolean;
  error: string | null;
};

const STATUS_TONES: Record<HistoryComparisonStatus, string> = {
  NO_HISTORY: "border-white/15 bg-white/[0.04] text-white/60",
  COMPLETE: "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90",
  PARTIAL: "border-amber-300/30 bg-amber-400/10 text-amber-100/90",
  INCOMPLETE: "border-amber-300/20 bg-amber-400/[0.06] text-amber-100/75",
  INCOMPATIBLE: "border-orange-300/25 bg-orange-400/[0.07] text-orange-100/85",
};

const DOMAIN_TONES: Record<HistoryDomainStatus, string> = {
  COMPLETE: "border-emerald-300/25 bg-emerald-400/[0.07] text-emerald-100/85",
  PARTIAL: "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/80",
  AMBIGUOUS: "border-amber-300/20 bg-amber-400/[0.05] text-amber-100/70",
  INCOMPLETE: "border-white/15 bg-white/[0.03] text-white/55",
  NOT_COLLECTED: "border-white/10 bg-white/[0.02] text-white/40",
  INCOMPATIBLE: "border-orange-300/20 bg-orange-400/[0.05] text-orange-100/70",
};

const EVIDENCE_LINKS: Record<HistoryEvidenceKind, { href: string; label: string }> = {
  "emulator-installation": { href: "#emulator-evidence", label: "Emulator evidence" },
  "emulator-file": { href: "#emulator-evidence", label: "Emulator file evidence" },
  "startup-entry": { href: "#startup-persistence", label: "Startup evidence" },
  "security-observation": { href: "#security-posture", label: "Security evidence" },
};

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ScannerApiError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

function valueText(value: string | null): string {
  return value === null ? EVIDENCE.historyNoValue : value;
}

function DomainCard({ domain }: { domain: HistoryDomainComparison }) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-[10px] leading-4 text-white/50">
          {EVIDENCE.historyDomainLabels[domain.domain]}
        </span>
        <span
          className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] ${DOMAIN_TONES[domain.status]}`}
        >
          {EVIDENCE.historyDomainStatuses[domain.status]}
        </span>
      </div>
      <p className="mt-1 font-mono text-[9px] tabular-nums text-white/30">
        {domain.comparedItems} compared
        {domain.changeCount > 0 ? ` / ${domain.changeCount} changed` : ""}
      </p>
    </div>
  );
}

function ChangeCard({ change }: { change: HistoryChange }) {
  const link = EVIDENCE_LINKS[change.evidenceKind];
  const limitations = change.limitations;

  return (
    <article
      className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5"
      data-testid="history-change"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="rounded-full border border-cyan-300/20 bg-cyan-400/[0.06] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.13em] text-cyan-100/75">
            {EVIDENCE.historyCategories[change.category]}
          </span>
          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/30">
            {EVIDENCE.historyDomainLabels[change.domain]}
          </span>
        </div>
        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/30">
          {change.matchStatus}
        </span>
      </div>

      <p className="mt-2 break-words text-[12.5px] leading-5 text-white/80">
        {change.itemLabel}
      </p>
      <p className="mt-0.5 break-all font-mono text-[9.5px] leading-4 text-white/30">
        {change.source}
        {change.currentObservedAt !== null ? ` / ${formatTimestamp(change.currentObservedAt)}` : ""}
      </p>

      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-white/[0.06] bg-black/10 px-2.5 py-2">
          <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/30">
            {EVIDENCE.historyPreviousValue}
          </p>
          <p className="mt-1 break-words font-mono text-[10px] leading-5 text-white/60">
            {valueText(change.previousValue)}
          </p>
        </div>
        <div className="rounded-lg border border-cyan-300/10 bg-cyan-400/[0.035] px-2.5 py-2">
          <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-cyan-100/45">
            {EVIDENCE.historyCurrentValue}
          </p>
          <p className="mt-1 break-words font-mono text-[10px] leading-5 text-cyan-50/75">
            {valueText(change.currentValue)}
          </p>
        </div>
      </div>

      <p className="mt-2.5 text-[11.5px] leading-5 text-white/55">{change.explanation}</p>

      {(change.alternativeExplanations.length > 0 || limitations.length > 0) && (
        <details className="group mt-2 border-t border-white/[0.06] pt-2">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[10px] text-white/40 transition hover:text-white/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60">
            <ChevronDown
              aria-hidden
              className="size-3.5 transition-transform group-open:rotate-180"
            />
            {EVIDENCE.historyDetails}
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {change.alternativeExplanations.length > 0 && (
              <div>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/30">
                  {EVIDENCE.historyAlternatives}
                </p>
                <ul className="mt-0.5 flex list-disc flex-col gap-0.5 pl-4">
                  {change.alternativeExplanations.map((alternative) => (
                    <li key={alternative} className="text-[10.5px] leading-4 text-white/45">
                      {alternative}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {limitations.length > 0 && (
              <div>
                <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/30">
                  {EVIDENCE.historyLimitations}
                </p>
                <ul className="mt-0.5 flex list-disc flex-col gap-0.5 pl-4">
                  {limitations.map((limitation) => (
                    <li key={limitation} className="text-[10.5px] leading-4 text-white/45">
                      {limitation}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}

      {(change.previousEvidenceId !== null || change.currentEvidenceId !== null) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.06] pt-2">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/25">
            {EVIDENCE.historyEvidenceReferences}
          </span>
          {change.previousEvidenceId !== null && (
            <code className="break-all font-mono text-[9px] text-white/35">
              {change.previousEvidenceId}
            </code>
          )}
          {change.currentEvidenceId !== null && (
            <code className="break-all font-mono text-[9px] text-cyan-100/45">
              {change.currentEvidenceId}
            </code>
          )}
          <a
            href={link.href}
            className="ml-auto inline-flex items-center gap-1 font-mono text-[9px] text-cyan-100/60 transition hover:text-cyan-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            {EVIDENCE.historyRelatedEvidence}
            <ArrowRight aria-hidden className="size-3" />
          </a>
        </div>
      )}
    </article>
  );
}

export default function HistoryChangesPanel({
  client,
  scanId,
}: {
  client: ScannerClient;
  scanId: string;
}) {
  const [section, setSection] = useState<SectionState>({
    data: null,
    loading: true,
    error: null,
  });
  const [reloadToken, setReloadToken] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSection({ data: null, loading: true, error: null });
    client
      .getHistory(scanId, { limit: PAGE_SIZE, offset: 0 })
      .then((data) => {
        if (!cancelled) setSection({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSection({
            data: null,
            loading: false,
            error: errorText(error, EVIDENCE.historyLoadFailed),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, scanId, reloadToken]);

  const retry = useCallback(() => setReloadToken((token) => token + 1), []);

  const loadMore = useCallback(async () => {
    const current = section.data;
    if (current === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await client.getHistory(scanId, {
        limit: PAGE_SIZE,
        offset: current.changes.length,
      });
      setSection((previous) => {
        if (previous.data === null) return previous;
        const seen = new Set(previous.data.changes.map((change) => change.changeId));
        const merged = [
          ...previous.data.changes,
          ...next.changes.filter((change) => !seen.has(change.changeId)),
        ];
        return {
          data: {
            ...previous.data,
            comparison: next.comparison ?? previous.data.comparison,
            changes: merged,
            count: next.count,
          },
          loading: false,
          error: null,
        };
      });
    } catch (error) {
      setSection((previous) => ({
        ...previous,
        error: errorText(error, EVIDENCE.historyLoadFailed),
      }));
    } finally {
      setLoadingMore(false);
    }
  }, [client, loadingMore, scanId, section.data]);

  const comparison = section.data?.comparison ?? null;
  const changes = section.data?.changes ?? [];
  const count = section.data?.count ?? 0;
  const hasMore = changes.length < count;

  const summary = useMemo(() => {
    if (comparison === null) return null;
    if (comparison.status === "NO_HISTORY") {
      return (
        <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-3">
          <GitCompareArrows aria-hidden className="mt-0.5 size-4 shrink-0 text-white/35" />
          <div>
            <p className="text-[12px] text-white/70">{EVIDENCE.historyNoHistoryTitle}</p>
            <p className="mt-0.5 text-[11px] leading-5 text-white/40">
              {EVIDENCE.historyNoHistoryBody}
            </p>
            <p className="mt-1 text-[10px] leading-4 text-white/30">
              {EVIDENCE.historyFirstScanNoFindings}
            </p>
          </div>
        </div>
      );
    }
    if (comparison.status === "INCOMPATIBLE") {
      return (
        <div className="flex items-start gap-2.5 rounded-xl border border-orange-300/20 bg-orange-400/[0.05] px-3.5 py-3">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-orange-200/75" />
          <div>
            <p className="text-[12px] text-orange-100/85">{EVIDENCE.historyIncompatibleTitle}</p>
            <p className="mt-0.5 text-[11px] leading-5 text-white/45">
              {EVIDENCE.historyIncompatibleBody}
            </p>
          </div>
        </div>
      );
    }
    if (changes.length === 0) {
      const complete = comparison.status === "COMPLETE";
      return (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 ${
            complete
              ? "border-emerald-300/20 bg-emerald-400/[0.04]"
              : "border-amber-300/20 bg-amber-400/[0.04]"
          }`}
        >
          {complete ? (
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-200/75" />
          ) : (
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-200/75" />
          )}
          <div>
            <p className={`text-[12px] ${complete ? "text-emerald-100/85" : "text-amber-100/85"}`}>
              {complete ? EVIDENCE.historyNoChangesTitle : EVIDENCE.historyIncompleteNoChangesTitle}
            </p>
            <p className="mt-0.5 text-[11px] leading-5 text-white/45">
              {complete ? EVIDENCE.historyNoChangesBody : EVIDENCE.historyIncompleteNoChangesBody}
            </p>
          </div>
        </div>
      );
    }
    return null;
  }, [changes.length, comparison]);

  return (
    <section
      id="historical-changes"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="history-changes"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <GitCompareArrows aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.historyLabel}
          </h2>
        </div>
        {comparison !== null && (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] ${STATUS_TONES[comparison.status]}`}
          >
            {EVIDENCE.historyStatuses[comparison.status]}
          </span>
        )}
      </div>

      <p className="mb-3.5 max-w-3xl text-[11px] leading-5 text-white/40">
        {EVIDENCE.historyBasis}
      </p>

      {section.loading && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.historyLoading}
        </div>
      )}

      {section.error !== null && (
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
          <span>{EVIDENCE.historyLoadFailed}</span>
          <span className="text-white/45">{section.error}</span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            <RefreshCw aria-hidden className="size-3" />
            {EVIDENCE.retry}
          </button>
        </div>
      )}

      {!section.loading && section.error === null && comparison === null && (
        <div className="flex items-start gap-2.5 text-[12px] leading-5 text-white/50">
          <GitCompareArrows aria-hidden className="mt-0.5 size-4 shrink-0 text-white/30" />
          {EVIDENCE.historyNoComparison}
        </div>
      )}

      {comparison !== null && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/30">
                {EVIDENCE.historyPreviousScan}
              </span>
              <code className="break-all font-mono text-[10px] text-white/55">
                {comparison.previousScanId ?? EVIDENCE.historyNoValue}
              </code>
            </div>
            {comparison.previousCompletedAt !== null && (
              <span className="font-mono text-[9px] text-white/30">
                {EVIDENCE.historyPreviousCompletedAt}{" "}
                {formatTimestamp(comparison.previousCompletedAt)}
              </span>
            )}
            <span className="ml-auto font-mono text-[9px] text-white/30">
              {EVIDENCE.historyComparedAt} {formatTimestamp(comparison.comparedAt)}
            </span>
          </div>

          {comparison.domains.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {comparison.domains.map((domain) => (
                <DomainCard key={domain.domain} domain={domain} />
              ))}
            </div>
          )}

          {summary}

          {changes.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/35">
                {EVIDENCE.historyChangeCount(count)}
              </h3>
              {comparison.changesTruncated && (
                <span className="font-mono text-[9px] text-amber-100/45">
                  {EVIDENCE.historyTruncated}
                </span>
              )}
            </div>
          )}

          {changes.length > 0 && (
            <div className="grid gap-2 lg:grid-cols-2">
              {changes.map((change) => (
                <ChangeCard key={change.changeId} change={change} />
              ))}
            </div>
          )}

          {changes.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-[9px] tabular-nums text-white/30">
                {EVIDENCE.historyShowing(changes.length, count)}
              </span>
              {hasMore && (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loadingMore ? (
                    <LoaderCircle aria-hidden className="size-3 animate-spin" />
                  ) : (
                    <ArrowRight aria-hidden className="size-3" />
                  )}
                  {EVIDENCE.historyLoadMore}
                </button>
              )}
            </div>
          )}

          {comparison.limitations.length > 0 && (
            <details className="border-t border-white/[0.06] pt-2">
              <summary className="cursor-pointer list-none font-mono text-[9px] uppercase tracking-[0.16em] text-white/30 transition hover:text-white/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60">
                {EVIDENCE.historyLimitations}
              </summary>
              <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">
                {comparison.limitations.map((limitation) => (
                  <li key={limitation} className="text-[10.5px] leading-4 text-white/40">
                    {limitation}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
