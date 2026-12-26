import { useEffect, useState } from "react";
import { AlertTriangle, Filter, LoaderCircle, Search } from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type ScanGameProfile,
  type ScanJob,
  type ScanLifecycleStatus,
  type ScanListFilters,
  type ScannerClient,
} from "@/lib/scanner-api";

const PROFILES: ScanGameProfile[] = [
  "minecraft_java",
  "call_of_duty_mobile",
  "free_fire",
  "bgmi",
  "valorant",
];

const STATUSES: ScanLifecycleStatus[] = [
  "COMPLETED",
  "COMPLETED_WITH_WARNINGS",
  "RUNNING",
  "QUEUED",
  "FAILED",
  "CANCELLED",
];

export default function ScanHistoryPanel({
  client,
  onSelect,
}: {
  client: ScannerClient;
  onSelect?: (scanId: string) => void;
}) {
  const [scans, setScans] = useState<ScanJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ScanGameProfile | "">("");
  const [status, setStatus] = useState<ScanLifecycleStatus | "">("");
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState<ScanListFilters>({ limit: 50 });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    client
      .listScansFiltered(applied)
      .then((loaded) => {
        if (cancelled) return;
        setScans(loaded);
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
  }, [client, applied]);

  return (
    <section
      id="scan-history"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="scan-history"
    >
      <div className="mb-3.5 flex items-center gap-2">
        <Filter aria-hidden className="size-3.5 text-cyan-100/70" />
        <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
          {EVIDENCE.historyPanelLabel}
        </h2>
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
            {EVIDENCE.historyProfileFilter}
          </span>
          <select
            value={profile}
            onChange={(event) => setProfile(event.target.value as ScanGameProfile | "")}
            aria-label={EVIDENCE.historyProfileFilter}
            className="h-8 rounded-lg border border-white/12 bg-white/[0.04] px-2 text-[11px] text-white/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            <option value="">{EVIDENCE.historyAllProfiles}</option>
            {PROFILES.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
            {EVIDENCE.historyStatusFilter}
          </span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as ScanLifecycleStatus | "")}
            aria-label={EVIDENCE.historyStatusFilter}
            className="h-8 rounded-lg border border-white/12 bg-white/[0.04] px-2 text-[11px] text-white/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            <option value="">{EVIDENCE.historyAllStatuses}</option>
            {STATUSES.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/30">
            {EVIDENCE.historySearch}
          </span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={EVIDENCE.historySearch}
            className="h-8 w-40 rounded-lg border border-white/12 bg-white/[0.04] px-2 text-[11px] text-white/75 placeholder:text-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
            placeholder={EVIDENCE.historySearch}
          />
        </label>
        <button
          type="button"
          onClick={() =>
            setApplied({
              limit: 50,
              ...(profile === "" ? {} : { profile }),
              ...(status === "" ? {} : { status }),
              ...(search.trim() === "" ? {} : { search: search.trim() }),
            })
          }
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[10px] uppercase tracking-[0.12em] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
        >
          <Search aria-hidden className="size-3" />
          {EVIDENCE.historySearchButton}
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
          data-testid="history-error"
        >
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          {error}
        </div>
      )}

      {!loading && error === null && scans.length === 0 && (
        <p className="text-[11px] text-white/45" data-testid="history-empty">
          {EVIDENCE.historyEmpty}
        </p>
      )}

      {!loading && error === null && scans.length > 0 && (
        <ul className="flex flex-col gap-1" data-testid="history-list">
          {scans.map((scan) => (
            <li key={scan.scanId} className="flex flex-wrap items-center gap-2 text-[11px] text-white/50">
              <button
                type="button"
                onClick={() => onSelect?.(scan.scanId)}
                className="font-mono text-[10px] text-cyan-100/70 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
              >
                {scan.scanId}
              </button>
              <span>{scan.status}</span>
              <span>{scan.gameProfile ?? EVIDENCE.dashboardUnknownProfile}</span>
              <span>
                {scan.findingsCount} {EVIDENCE.dashboardFindings}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
