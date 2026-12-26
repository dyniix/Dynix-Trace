import { useEffect, useState } from "react";
import { List, LoaderCircle, RefreshCw } from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type ScannerClient,
  type StartupEntry,
  type StartupInspectionStatus,
  type StartupOverview,
} from "@/lib/scanner-api";
import { formatTimestamp } from "@/lib/scan-format";

type Section<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
};

const STATUS_TONES: Record<StartupInspectionStatus, string> = {
  COMPLETED: "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90",
  PARTIAL: "border-amber-300/30 bg-amber-400/10 text-amber-100/90",
  UNAVAILABLE: "border-amber-300/20 bg-amber-400/[0.06] text-amber-100/70",
  FAILED: "border-red-400/35 bg-red-500/10 text-red-200/90",
  CANCELLED: "border-white/15 bg-white/[0.04] text-white/60",
};

const SOURCE_TONES: Record<string, string> = {
  AVAILABLE: "border-emerald-300/25 bg-emerald-400/[0.08] text-emerald-100/85",
  ACCESS_DENIED: "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85",
  NOT_SUPPORTED: "border-white/15 bg-white/[0.04] text-white/55",
  NOT_CHECKED: "border-white/15 bg-white/[0.04] text-white/55",
  UNAVAILABLE: "border-white/15 bg-white/[0.04] text-white/55",
  FAILED: "border-red-400/30 bg-red-500/[0.08] text-red-200/85",
};

const COLLECTION_TONES: Record<StartupEntry["collectionStatus"], string> = {
  COLLECTED: "text-white/55",
  PARTIAL: "text-amber-100/70",
  BROKEN: "text-amber-100/70",
  UNREADABLE: "text-white/45",
  CANCELLED: "text-white/45",
};

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ScannerApiError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

function EntryRow({ entry }: { entry: StartupEntry }) {
  const unresolved =
    entry.parseStatus === "UNRESOLVED" ||
    entry.parseStatus === "UNSAFE" ||
    entry.collectionStatus === "BROKEN" ||
    entry.collectionStatus === "UNREADABLE";
  return (
    <div
      className="border-b border-white/[0.05] py-3 last:border-0"
      data-testid="startup-entry"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="break-all text-[12px] text-white/80">{entry.name}</span>
          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/30">
            {EVIDENCE.startupSourceLabels[entry.source]}
          </span>
        </div>
        <span
          className={`shrink-0 font-mono text-[9px] uppercase tracking-[0.12em] ${COLLECTION_TONES[entry.collectionStatus]}`}
        >
          {EVIDENCE.startupCollectionStatuses[entry.collectionStatus]}
        </span>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px] text-white/30">
        <span className="break-all">{entry.location}</span>
        {entry.enabled !== null && (
          <>
            <span aria-hidden>·</span>
            <span>{entry.enabled ? EVIDENCE.startupTaskEnabled : EVIDENCE.startupTaskDisabled}</span>
          </>
        )}
        {entry.triggerSummary !== null && (
          <>
            <span aria-hidden>·</span>
            <span>Triggers: {entry.triggerSummary}</span>
          </>
        )}
        {entry.modifiedAt !== null && (
          <>
            <span aria-hidden>·</span>
            <span>Modified {formatTimestamp(entry.modifiedAt)}</span>
          </>
        )}
      </div>

      {entry.executablePath !== null && (
        <p className="mt-1.5 break-all font-mono text-[10.5px] leading-5 text-cyan-100/65">
          {entry.executablePath}
        </p>
      )}
      {entry.command !== null && entry.command !== entry.executablePath && (
        <p className="mt-0.5 break-all font-mono text-[10px] leading-5 text-white/40">
          {entry.command}
          {entry.arguments !== null && entry.command !== `${entry.executablePath ?? ""} ${entry.arguments}` && (
            <span className="text-white/25"> · {entry.arguments}</span>
          )}
        </p>
      )}
      {entry.command === null && (
        <p className="mt-1 text-[10px] leading-4 text-white/30">
          No readable command text was returned for this entry.
        </p>
      )}

      {(unresolved || entry.targetScope === "OUTSIDE_SCOPE") && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] leading-4 text-amber-100/55">
          <span>{EVIDENCE.startupParseStatuses[entry.parseStatus]}</span>
          {entry.targetScope === "OUTSIDE_SCOPE" && (
            <span>{EVIDENCE.startupTargetNotFollowed}</span>
          )}
        </div>
      )}

      {entry.limitations.map((limitation) => (
        <p key={limitation} className="mt-1 text-[10px] leading-4 text-white/30">
          {limitation}
        </p>
      ))}
    </div>
  );
}

export default function StartupPersistencePanel({
  client,
  scanId,
}: {
  client: ScannerClient;
  scanId: string;
}) {
  const [section, setSection] = useState<Section<StartupOverview>>({
    data: null,
    loading: true,
    error: null,
  });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSection({ data: null, loading: true, error: null });
    client
      .getStartup(scanId, { limit: 200, offset: 0 })
      .then((data) => {
        if (!cancelled) setSection({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSection({
            data: null,
            loading: false,
            error: errorText(error, EVIDENCE.startupLoadFailed),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, scanId, reloadToken]);

  const retry = () => setReloadToken((token) => token + 1);
  const inspection = section.data?.inspection ?? null;
  const entries = section.data?.entries ?? [];
  const shown = entries.slice(0, 60);

  return (
    <section
      id="startup-persistence"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="startup-persistence"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <List aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.startupLabel}
          </h2>
        </div>
        {inspection !== null && (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] ${STATUS_TONES[inspection.status]}`}
          >
            {EVIDENCE.startupStatuses[inspection.status]}
          </span>
        )}
      </div>

      <p className="mb-3.5 max-w-3xl text-[11px] leading-5 text-white/40">
        {EVIDENCE.startupBasis}
      </p>

      {section.loading && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.startupLoading}
        </div>
      )}

      {section.error !== null && (
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
          <span>{EVIDENCE.startupLoadFailed}</span>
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

      {!section.loading && section.error === null && inspection === null && (
        <div className="flex items-start gap-2.5 text-[12px] leading-5 text-white/50">
          <List aria-hidden className="mt-0.5 size-4 shrink-0 text-white/30" />
          {EVIDENCE.startupNoInspection}
        </div>
      )}

      {inspection !== null && (
        <div className="flex flex-col gap-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {inspection.sources.map((source) => (
              <div
                key={source.source}
                className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[10px] text-white/40">
                    {EVIDENCE.startupSourceLabels[source.source]}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] ${
                      SOURCE_TONES[source.status] ?? "border-white/15 text-white/50"
                    }`}
                  >
                    {EVIDENCE.startupSourceStatuses[source.status]}
                  </span>
                </div>
                {source.detail !== null && (
                  <p className="mt-1 break-all text-[9.5px] leading-4 text-white/30">
                    {source.detail}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <h3 className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/35">
                {EVIDENCE.startupEntries}
              </h3>
              <span className="font-mono text-[9.5px] tabular-nums text-white/35">
                {EVIDENCE.startupEntryCount(inspection.entryCount)}
              </span>
            </div>
            {entries.length === 0 ? (
              <p className="text-[11px] leading-5 text-white/45">
                {EVIDENCE.startupNoEntries}
              </p>
            ) : (
              <div>
                {shown.map((entry) => (
                  <EntryRow key={entry.entryId} entry={entry} />
                ))}
                {entries.length > shown.length && (
                  <p className="pt-2 text-[10px] text-white/35">
                    {EVIDENCE.startupMore(shown.length, entries.length)}
                  </p>
                )}
              </div>
            )}
          </div>

          {inspection.warnings.length > 0 && (
            <div>
              <h3 className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/35">
                {EVIDENCE.startupWarnings}
              </h3>
              <ul className="space-y-1">
                {inspection.warnings.map((warning) => (
                  <li
                    key={`${warning.code}-${warning.message}`}
                    className="text-[10.5px] leading-4 text-amber-100/55"
                  >
                    <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-amber-100/35">
                      {warning.code}
                    </span>{" "}
                    {warning.message}
                    {warning.occurrences > 1 ? ` (${warning.occurrences}×)` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {inspection.limitations.length > 0 && (
            <div>
              <h3 className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/35">
                {EVIDENCE.startupLimitations}
              </h3>
              <ul className="space-y-1">
                {inspection.limitations.map((limitation) => (
                  <li key={limitation} className="text-[10.5px] leading-4 text-white/35">
                    {limitation}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-3 border-t border-white/[0.05] pt-3 font-mono text-[9px] uppercase tracking-[0.12em] text-white/25">
            <span>{EVIDENCE.startupNoConclusion}</span>
            <span className="max-w-full break-all text-right">
              {EVIDENCE.startupObservedAt} {formatTimestamp(inspection.inspectedAt)} ·{" "}
              {EVIDENCE.startupProvenance}{" "}
              {inspection.source === "mocked" ? EVIDENCE.startupMocked : inspection.source}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
