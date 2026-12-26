import { useEffect, useState } from "react";
import { LoaderCircle, RefreshCw, ShieldCheck, ShieldQuestion } from "lucide-react";
import { EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type ScannerClient,
  type SecurityObservation,
  type SecurityOverview,
  type SecurityPostureStatus,
} from "@/lib/scanner-api";
import { formatTimestamp } from "@/lib/scan-format";

type Section<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
};

const STATUS_TONES: Record<SecurityPostureStatus, string> = {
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
  UNAVAILABLE: "border-white/15 bg-white/[0.04] text-white/55",
  FAILED: "border-red-400/30 bg-red-500/[0.08] text-red-200/85",
};

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ScannerApiError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

function valueStatusLabel(observation: SecurityObservation): string {
  if (observation.valueStatus === "OBSERVED" || observation.valueStatus === "VERIFIED") {
    return observation.completeness === "PARTIAL" ? "Observed · partial" : "Observed";
  }
  if (observation.valueStatus === "INFERRED") return "Inferred";
  if (observation.valueStatus === "ACCESS_DENIED") return "Access denied";
  if (observation.valueStatus === "UNAVAILABLE") return "Unavailable";
  if (observation.valueStatus === "NOT_APPLICABLE") return "Not applicable";
  return "Not reported";
}

function displayValue(observation: SecurityObservation): string {
  if (observation.value === null) return EVIDENCE.securityUnavailableValue;
  if (observation.category.startsWith("DEFENDER_") && observation.category !== "DEFENDER_EXCLUSION") {
    if (observation.value === "true") return EVIDENCE.securityValueTrue;
    if (observation.value === "false") return EVIDENCE.securityValueFalse;
  }
  if (observation.label.toLowerCase().includes("updated")) {
    return formatTimestamp(observation.value);
  }
  return observation.value;
}

function ObservationRow({ observation }: { observation: SecurityObservation }) {
  const unavailable = observation.value === null;
  return (
    <div className="flex flex-col gap-1 border-b border-white/[0.05] py-2 last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-[11.5px] text-white/60">{observation.label}</span>
        <span
          className={`font-mono text-[11.5px] tabular-nums ${
            unavailable ? "text-white/35" : "text-white/85"
          }`}
        >
          {displayValue(observation)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[9.5px] text-white/30">
        <span>{valueStatusLabel(observation)}</span>
        {observation.detail !== null && (
          <>
            <span aria-hidden>·</span>
            <span className="min-w-0 break-all">{observation.detail}</span>
          </>
        )}
      </div>
      {observation.limitations.map((limitation) => (
        <p key={limitation} className="text-[10px] leading-4 text-amber-100/45">
          {limitation}
        </p>
      ))}
    </div>
  );
}

export default function SecurityPosturePanel({
  client,
  scanId,
}: {
  client: ScannerClient;
  scanId: string;
}) {
  const [section, setSection] = useState<Section<SecurityOverview>>({
    data: null,
    loading: true,
    error: null,
  });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSection({ data: null, loading: true, error: null });
    client
      .getSecurity(scanId, { limit: 200, offset: 0 })
      .then((data) => {
        if (!cancelled) setSection({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSection({
            data: null,
            loading: false,
            error: errorText(error, EVIDENCE.securityLoadFailed),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, scanId, reloadToken]);

  const retry = () => setReloadToken((token) => token + 1);
  const posture = section.data?.posture ?? null;
  const observations = section.data?.observations ?? [];
  const exclusions = observations.filter(
    (observation) => observation.category === "DEFENDER_EXCLUSION",
  );
  const protection = observations.filter(
    (observation) => observation.category !== "DEFENDER_EXCLUSION",
  );

  return (
    <section
      id="security-posture"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="security-posture"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.securityLabel}
          </h2>
        </div>
        {posture !== null && (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] ${STATUS_TONES[posture.status]}`}
          >
            {EVIDENCE.securityStatuses[posture.status]}
          </span>
        )}
      </div>

      <p className="mb-3.5 max-w-3xl text-[11px] leading-5 text-white/40">
        {EVIDENCE.securityBasis}
      </p>

      {section.loading && (
        <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
          {EVIDENCE.securityLoading}
        </div>
      )}

      {section.error !== null && (
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
          <span>{EVIDENCE.securityLoadFailed}</span>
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

      {!section.loading && section.error === null && posture === null && (
        <div className="flex items-start gap-2.5 text-[12px] leading-5 text-white/50">
          <ShieldQuestion aria-hidden className="mt-0.5 size-4 shrink-0 text-white/30" />
          {EVIDENCE.securityNoInspection}
        </div>
      )}

      {posture !== null && (
        <div className="flex flex-col gap-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {posture.sources.map((source) => (
              <div
                key={source.source}
                className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[10px] text-white/40">
                    {EVIDENCE.securitySourceLabels[source.source]}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] ${
                      SOURCE_TONES[source.status] ?? "border-white/15 text-white/50"
                    }`}
                  >
                    {EVIDENCE.securitySourceStatuses[source.status]}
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

          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/35">
                {EVIDENCE.securityProtection}
              </h3>
              {protection.length === 0 ? (
                <p className="text-[11px] leading-5 text-white/45">
                  {EVIDENCE.securityNoObservations}
                </p>
              ) : (
                <div>
                  {protection.slice(0, 80).map((observation) => (
                    <ObservationRow key={observation.observationId} observation={observation} />
                  ))}
                  {protection.length > 80 && (
                    <p className="pt-2 text-[10px] text-white/35">
                      {EVIDENCE.securityMore(80, protection.length)}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/35">
                {EVIDENCE.securityExclusions}{" "}
                <span className="text-white/25">
                  {EVIDENCE.securityExclusionCount(posture.exclusionCount)}
                </span>
              </h3>
              {exclusions.length === 0 ? (
                <p className="text-[11px] leading-5 text-white/45">
                  {EVIDENCE.securityNoExclusions}
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto pr-1">
                  {exclusions.slice(0, 120).map((observation) => (
                    <ObservationRow key={observation.observationId} observation={observation} />
                  ))}
                  {exclusions.length > 120 && (
                    <p className="pt-2 text-[10px] text-white/35">
                      {EVIDENCE.securityMore(120, exclusions.length)}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {posture.warnings.length > 0 && (
            <div>
              <h3 className="mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-amber-100/45">
                {EVIDENCE.securityWarnings}
              </h3>
              <ul className="flex flex-col gap-1">
                {posture.warnings.map((warning) => (
                  <li
                    key={`${warning.code}-${warning.message}`}
                    className="text-[10.5px] leading-4 text-amber-100/60"
                  >
                    {warning.message}{" "}
                    {warning.occurrences > 1 && (
                      <span className="text-white/30">×{warning.occurrences}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/35">
              {EVIDENCE.securityLimitations}
            </h3>
            <ul className="flex flex-col gap-1">
              {posture.limitations.map((limitation) => (
                <li
                  key={limitation}
                  className="flex gap-2 text-[10.5px] leading-4 text-white/40"
                >
                  <span aria-hidden className="text-cyan-200/35">›</span>
                  <span className="min-w-0">{limitation}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[9.5px] text-white/30">
            <span>
              {EVIDENCE.securityObservedAt} {formatTimestamp(posture.inspectedAt)} ·{" "}
              {EVIDENCE.securityProvenance}{" "}
              {posture.source === "mocked" ? EVIDENCE.securityMocked : posture.source}
            </span>
            <span className="max-w-full break-all text-right">{EVIDENCE.securityNoConclusion}</span>
          </div>
        </div>
      )}
    </section>
  );
}
