import { useEffect, useState } from "react";
import { AlertTriangle, Check, LoaderCircle, Minus, RefreshCw, X } from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  type ScanModuleOverview,
  type ScanModuleStatus,
  type ScanModuleStatusRecord,
  type ScannerClient,
} from "@/lib/scanner-api";

const STATUS_TONES: Record<ScanModuleStatus, string> = {
  PENDING: "border-white/10 bg-white/[0.03] text-white/45",
  RUNNING: "border-cyan-300/25 bg-cyan-400/[0.06] text-cyan-100/85",
  COMPLETED: "border-emerald-300/25 bg-emerald-400/[0.07] text-emerald-100/85",
  PARTIAL: "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85",
  SKIPPED: "border-white/10 bg-white/[0.02] text-white/40",
  UNAVAILABLE: "border-white/15 bg-white/[0.04] text-white/60",
  FAILED: "border-red-400/30 bg-red-500/[0.08] text-red-100/90",
  CANCELLED: "border-orange-300/25 bg-orange-400/[0.07] text-orange-100/85",
};

const STATUS_DOTS: Record<ScanModuleStatus, string> = {
  PENDING: "bg-white/25",
  RUNNING: "bg-cyan-300/80",
  COMPLETED: "bg-emerald-400/85",
  PARTIAL: "bg-amber-300/85",
  SKIPPED: "bg-white/20",
  UNAVAILABLE: "bg-white/40",
  FAILED: "bg-red-400/90",
  CANCELLED: "bg-orange-300/85",
};

function formatMs(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0) return "—";
  if (value < 1000) return `${value} ms`;
  const seconds = value / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

function isUnavailable(module: ScanModuleStatusRecord): boolean {
  return (
    module.status === "SKIPPED" ||
    module.status === "UNAVAILABLE" ||
    module.status === "FAILED" ||
    module.status === "PARTIAL"
  );
}

function ModuleChip({ module }: { module: ScanModuleStatusRecord }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] ${STATUS_TONES[module.status]}`}
      title={module.skippedReason ?? module.detail ?? undefined}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${STATUS_DOTS[module.status]}`} />
      <span className="normal-case tracking-normal">
        {EVIDENCE.moduleNames[module.module]}
      </span>
      <span className="opacity-60">{EVIDENCE.moduleStatuses[module.status]}</span>
    </span>
  );
}

function ModuleCard({ module }: { module: ScanModuleStatusRecord }) {
  return (
    <article
      className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5"
      data-testid="module-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[12.5px] text-white/85">
            {EVIDENCE.moduleNames[module.module]}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${STATUS_TONES[module.status]}`}
          >
            <span aria-hidden className={`size-1.5 rounded-full ${STATUS_DOTS[module.status]}`} />
            {EVIDENCE.moduleStatuses[module.status]}
          </span>
        </div>
        {module.durationMs !== null && (
          <span className="font-mono text-[9px] tabular-nums text-white/35">
            {formatMs(module.durationMs)}
          </span>
        )}
      </div>

      {module.detail !== null && (
        <p className="mt-2 text-[11.5px] leading-5 text-white/55">{module.detail}</p>
      )}

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9px] tabular-nums text-white/30">
        <span>
          {module.observedCount} {EVIDENCE.moduleObserved}
        </span>
        <span>
          {module.checkedCount} {EVIDENCE.moduleChecked}
        </span>
      </div>

      {module.skippedReason !== null && (
        <p className="mt-2 border-l-2 border-white/10 pl-2 text-[10.5px] leading-4 text-white/40">
          {module.skippedReason}
        </p>
      )}

      {module.limitations.length > 0 && (
        <ul className="mt-2 flex list-disc flex-col gap-0.5 pl-4">
          {module.limitations.slice(0, 4).map((limitation) => (
            <li key={limitation} className="text-[10px] leading-4 text-white/35">
              {limitation}
            </li>
          ))}
        </ul>
      )}

      {module.warnings.length > 0 && (
        <ul className="mt-1.5 flex list-disc flex-col gap-0.5 pl-4">
          {module.warnings.slice(0, 4).map((warning) => (
            <li key={warning} className="text-[10px] leading-4 text-amber-100/50">
              {warning}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export default function ModuleStatusPanel({
  client,
  scanId,
  variant = "full",
}: {
  client: ScannerClient;
  scanId: string;
  variant?: "compact" | "full";
}) {
  const [data, setData] = useState<ScanModuleOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    client
      .getModules(scanId)
      .then((overview) => {
        if (!cancelled) {
          setData(overview);
          setLoading(false);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : EVIDENCE.moduleLoadFailed);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, scanId, reloadToken]);

  if (variant === "compact") {
    return (
      <div
        className="flex shrink-0 flex-col gap-1.5 border-t border-white/[0.06] pt-2.5"
        data-testid="module-status-compact"
      >
        {loading && (
          <span className="inline-flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/40">
            <LoaderCircle aria-hidden className="size-3 animate-spin" />
            {EVIDENCE.moduleLoading}
          </span>
        )}
        {!loading && error !== null && (
          <span className="inline-flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-red-200/80">
            <AlertTriangle aria-hidden className="size-3" />
            {EVIDENCE.moduleLoadFailed}
            <button
              type="button"
              onClick={() => setReloadToken((token) => token + 1)}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2 py-0.5 text-[9px] normal-case text-white/60 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
            >
              <RefreshCw aria-hidden className="size-2.5" />
              {EVIDENCE.moduleRetry}
            </button>
          </span>
        )}
        {!loading && error === null && data !== null && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {data.modules.map((module) => (
                <ModuleChip key={module.module} module={module} />
              ))}
            </div>
            {data.modules.some(isUnavailable) && (
              <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/30">
                {EVIDENCE.moduleUnavailableLabel}:{" "}
                {data.modules
                  .filter(isUnavailable)
                  .map(
                    (module) =>
                      `${EVIDENCE.moduleNames[module.module]} (${EVIDENCE.moduleStatuses[module.status]})`,
                  )
                  .join(" · ")}
              </span>
            )}
          </>
        )}
      </div>
    );
  }

  const unavailable = (data?.modules ?? []).filter(isUnavailable);

  return (
    <section
      id="module-status"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="module-status"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Check aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.moduleLabel}
          </h2>
        </div>
        {data !== null && (
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/35">
            {data.summary.completed}/{data.summary.total} {EVIDENCE.moduleStatuses.COMPLETED.toLowerCase()}
          </span>
        )}
      </div>

      <p className="mb-3.5 max-w-3xl text-[11px] leading-5 text-white/40">
        {EVIDENCE.moduleBasis}
      </p>

      {loading && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.moduleLoading}
        </div>
      )}

      {error !== null && (
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
          <span>{EVIDENCE.moduleLoadFailed}</span>
          <span className="text-white/45">{error}</span>
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            <RefreshCw aria-hidden className="size-3" />
            {EVIDENCE.moduleRetry}
          </button>
        </div>
      )}

      {!loading && error === null && data !== null && data.modules.length === 0 && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/45">
          <Minus aria-hidden className="size-4 text-white/30" />
          {EVIDENCE.moduleNoRecords}
        </div>
      )}

      {!loading && error === null && data !== null && data.modules.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="grid gap-2 lg:grid-cols-2">
            {data.modules.map((module) => (
              <ModuleCard key={module.module} module={module} />
            ))}
          </div>

          {unavailable.length > 0 ? (
            <div className="rounded-xl border border-amber-300/15 bg-amber-400/[0.03] px-3.5 py-3">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-amber-100/60">
                {EVIDENCE.moduleUnavailableLabel}
              </p>
              <ul className="mt-1.5 flex flex-col gap-1">
                {unavailable.map((module) => (
                  <li key={module.module} className="text-[11px] leading-4 text-white/50">
                    <span className="text-white/70">
                      {EVIDENCE.moduleNames[module.module]}
                    </span>{" "}
                    · {EVIDENCE.moduleStatuses[module.status]}
                    {module.skippedReason !== null ? ` — ${module.skippedReason}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 text-[11.5px] text-white/45">
              <Check aria-hidden className="size-3.5 text-emerald-200/70" />
              {EVIDENCE.moduleUnavailableEmpty}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function ModuleStatusIcon({ status }: { status: ScanModuleStatus }) {
  if (status === "FAILED") return <X aria-hidden className="size-3.5" />;
  if (status === "PARTIAL" || status === "UNAVAILABLE" || status === "SKIPPED") {
    return <AlertTriangle aria-hidden className="size-3.5" />;
  }
  return <Check aria-hidden className="size-3.5" />;
}
