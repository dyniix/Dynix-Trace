import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileWarning,
  History,
  Layers,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type BaselineComparison,
  type CoverageStatus,
  type CoverageSummary,
  type EvidenceCoverageRecord,
  type ScanJob,
  type ScannerOverview,
  type ScannerClient,
} from "@/lib/scanner-api";
import { formatDuration, formatTimestamp } from "@/lib/scan-format";

const COVERAGE_TONES: Record<CoverageStatus, string> = {
  COMPLETE: "border-emerald-300/25 bg-emerald-400/[0.07] text-emerald-100/85",
  PARTIAL: "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85",
  NOT_IMPLEMENTED: "border-white/12 bg-white/[0.03] text-white/55",
  UNSUPPORTED: "border-white/12 bg-white/[0.03] text-white/55",
  UNAVAILABLE: "border-white/12 bg-white/[0.03] text-white/55",
  PERMISSION_DENIED: "border-orange-300/25 bg-orange-400/[0.07] text-orange-100/85",
  FAILED: "border-red-400/30 bg-red-500/[0.08] text-red-100/90",
  SKIPPED: "border-white/12 bg-white/[0.03] text-white/50",
};

function Tile({
  label,
  value,
  tone = "text-white/70",
}: {
  label: string;
  value: string | number;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
      <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">{label}</p>
      <p className={`mt-0.5 font-mono text-[12px] ${tone}`}>{value}</p>
    </div>
  );
}

export function CoverageList({
  records,
}: {
  records: readonly EvidenceCoverageRecord[];
}) {
  if (records.length === 0) {
    return (
      <p className="text-[11px] text-white/45" data-testid="coverage-empty">
        {EVIDENCE.coverageEmpty}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5" data-testid="coverage-list">
      {records.map((record) => (
        <li
          key={record.sourceId}
          className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11.5px] text-white/80">{record.label}</span>
            <span
              className={`rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] ${COVERAGE_TONES[record.status]}`}
            >
              {record.status}
            </span>
            {record.required && (
              <span className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-amber-100/50">
                {EVIDENCE.coverageRequired}
              </span>
            )}
            <span className="ml-auto font-mono text-[9px] tabular-nums text-white/30">
              {record.evidenceCount} {EVIDENCE.coverageRecords}
            </span>
          </div>
          {record.failureReason !== null && (
            <p className="mt-1 text-[10.5px] leading-4 text-white/45">{record.failureReason}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

export function BaselineComparisonView({
  comparison,
}: {
  comparison: BaselineComparison | null;
}) {
  if (comparison === null) {
    return (
      <p className="text-[11px] text-white/45" data-testid="baseline-empty">
        {EVIDENCE.baselineEmpty}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid="baseline-comparison">
      <div className="flex flex-wrap items-center gap-2 font-mono text-[9.5px] text-white/45">
        <span>
          {EVIDENCE.baselineId} {comparison.baselineId}
        </span>
        <span
          className={`rounded-full border px-1.5 py-0.5 ${
            comparison.compatible
              ? "border-emerald-300/25 bg-emerald-400/[0.07] text-emerald-100/85"
              : "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85"
          }`}
        >
          {comparison.compatible ? EVIDENCE.baselineCompatible : EVIDENCE.baselineIncompatible}
        </span>
      </div>
      <p className="text-[10.5px] leading-4 text-white/45">{comparison.compatibilityReason}</p>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        <Tile label={EVIDENCE.baselineAdded} value={comparison.summary.added} />
        <Tile label={EVIDENCE.baselineModified} value={comparison.summary.modified} />
        <Tile label={EVIDENCE.baselineUnchanged} value={comparison.summary.unchanged} />
        <Tile label={EVIDENCE.baselineUnobservable} value={comparison.summary.unableToCompare} />
      </div>
      {comparison.changes.length > 0 && (
        <ul className="flex flex-col gap-1">
          {comparison.changes.slice(0, 20).map((change) => (
            <li key={change.changeId} className="text-[10.5px] leading-4 text-white/50">
              <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-white/40">
                {change.kind}
              </span>{" "}
              {change.label}
            </li>
          ))}
        </ul>
      )}
      {comparison.limitations.length > 0 && (
        <ul className="flex list-disc flex-col gap-0.5 pl-4">
          {comparison.limitations.map((limitation) => (
            <li key={limitation} className="text-[10px] leading-4 text-white/35">
              {limitation}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function InvestigationDashboard({
  client,
  scanId,
  job = null,
  findingsCount = null,
}: {
  client: ScannerClient;
  scanId: string;
  job?: ScanJob | null;
  findingsCount?: number | null;
}) {
  const [overview, setOverview] = useState<ScannerOverview | null>(null);
  const [coverage, setCoverage] = useState<EvidenceCoverageRecord[]>([]);
  const [coverageSummary, setCoverageSummary] = useState<CoverageSummary | null>(null);
  const [comparison, setComparison] = useState<BaselineComparison | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      client.getOverview(),
      client.getCoverage(scanId),
      // The baseline comparison of the selected scan, never the latest one.
      client.getBaselineComparison(scanId).catch(() => null),
    ])
      .then(([loadedOverview, loadedCoverage, loadedComparison]) => {
        if (cancelled) return;
        setOverview(loadedOverview);
        setCoverage(loadedCoverage.coverage);
        setCoverageSummary(loadedCoverage.summary ?? null);
        setComparison(loadedComparison);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof ScannerApiError || caught instanceof Error
            ? caught.message
            : EVIDENCE.dashboardLoadFailed,
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, scanId, reloadToken]);

  return (
    <section
      id="investigation-dashboard"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="investigation-dashboard"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Layers aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.dashboardLabel}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setReloadToken((token) => token + 1)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[10px] uppercase tracking-[0.12em] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
        >
          <RefreshCw aria-hidden className="size-3" />
          {EVIDENCE.dashboardRefresh}
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.dashboardLoading}
        </div>
      )}

      {error !== null && (
        <div
          className="flex items-center gap-2.5 text-[12px] text-red-200/90"
          data-testid="dashboard-error"
        >
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          {EVIDENCE.dashboardLoadFailed} {error}
        </div>
      )}

      {!loading && error === null && overview !== null && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Tile
              label={EVIDENCE.dashboardLatestStatus}
              value={job?.status ?? overview.latestScan?.status ?? "—"}
            />
            <Tile
              label={EVIDENCE.dashboardProfile}
              value={job?.gameProfile ?? overview.latestScan?.gameProfile ?? EVIDENCE.dashboardUnknownProfile}
            />
            <Tile
              label={EVIDENCE.dashboardDuration}
              value={formatDuration(
                job?.startedAt ?? overview.latestScan?.startedAt ?? null,
                job?.completedAt ?? overview.latestScan?.completedAt ?? null,
              )}
            />
            <Tile
              label={EVIDENCE.dashboardCoverage}
              value={
                coverageSummary === null
                  ? "—"
                  : `${coverageSummary.complete}/${coverageSummary.total}`
              }
            />
            <Tile
              label={EVIDENCE.dashboardIncomplete}
              value={
                coverageSummary === null
                  ? "—"
                  : coverageSummary.total - coverageSummary.complete
              }
              tone={
                coverageSummary !== null && coverageSummary.total - coverageSummary.complete > 0
                  ? "text-amber-100/80"
                  : "text-white/70"
              }
            />
            <Tile
              label={EVIDENCE.dashboardFindings}
              value={findingsCount ?? overview.findingsTotal}
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
                <ClipboardList aria-hidden className="size-3" />
                {EVIDENCE.dashboardCoverageDetail}
              </p>
              <CoverageList records={coverage} />
            </div>
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
                <History aria-hidden className="size-3" />
                {EVIDENCE.dashboardBaseline}
              </p>
                <BaselineComparisonView comparison={comparison} />
            </div>
          </div>

          {overview.recentScans.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
                <FileWarning aria-hidden className="size-3" />
                {EVIDENCE.dashboardRecent}
              </p>
              <ul className="flex flex-col gap-1">
                {overview.recentScans.map((scan) => (
                  <li
                    key={scan.scanId}
                    className="flex flex-wrap items-center gap-2 font-mono text-[9.5px] text-white/40"
                  >
                    <CheckCircle2 aria-hidden className="size-3 text-emerald-200/60" />
                    <span className="text-white/60">{scan.scanId}</span>
                    <span>{scan.status}</span>
                    <span>{scan.gameProfile ?? EVIDENCE.dashboardUnknownProfile}</span>
                    <span>
                      {scan.findingsCount} {EVIDENCE.dashboardFindings}
                    </span>
                    <span className="ml-auto">{formatTimestamp(scan.completedAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
