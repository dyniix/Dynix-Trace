import { useEffect, useState } from "react";
import { FileSearch, FolderTree, LoaderCircle, RefreshCw } from "lucide-react";
import { CONSOLE, EVIDENCE } from "@/data";
import {
  ScannerApiError,
  type EmulatorDiscovery,
  type EmulatorFamily,
  type EmulatorFileEvidence,
  type EmulatorFilePage,
  type EmulatorOverview,
  type ScannerClient,
} from "@/lib/scanner-api";
import { formatTimestamp } from "@/lib/scan-format";

type Section<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
};

function label(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ScannerApiError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

const DISCOVERY_TONES: Record<string, string> = {
  COMPLETED: "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90",
  PARTIAL: "border-amber-300/30 bg-amber-400/10 text-amber-100/90",
  FAILED: "border-red-400/35 bg-red-500/10 text-red-200/90",
};

const FAMILY_LABELS: Record<EmulatorFamily, string> = {
  "bluestacks-5": "BlueStacks 5",
  "bluestacks-4": "BlueStacks 4",
  "msi-app-player": "MSI App Player",
};

function targetVersionText(value: string): string {
  if (value === "any") return EVIDENCE.emulatorAnyVersion;
  return /^\d+$/.test(value) ? `${value}.x` : value;
}

function chipTone(value: string): string {
  return DISCOVERY_TONES[value] ?? "border-white/15 bg-white/[0.04] text-white/60";
}

function signatureTone(status: string): string {
  if (status === "VALID") return "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90";
  if (status === "INVALID") return "border-orange-300/35 bg-orange-400/10 text-orange-100/90";
  if (status === "UNSIGNED") return "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85";
  return "border-white/15 bg-white/[0.04] text-white/60";
}

function hashTone(state: string): string {
  if (state === "COMPUTED") return "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90";
  if (state === "CHANGED_DURING_COLLECTION" || state === "TIMED_OUT") {
    return "border-amber-300/25 bg-amber-400/[0.07] text-amber-100/85";
  }
  return "border-white/15 bg-white/[0.04] text-white/60";
}

function CoverageCell({
  labelText,
  value,
  detail,
  tone = "text-white/75",
}: {
  labelText: string;
  value: string;
  detail: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-2">
      <p className="truncate text-[10px] text-white/40">{labelText}</p>
      <p className={`mt-0.5 truncate font-mono text-[12px] ${tone}`}>{value}</p>
      <p className="mt-0.5 truncate text-[10px] text-white/30">{detail}</p>
    </div>
  );
}

function DiscoverySection({
  section,
  onRetry,
}: {
  section: Section<EmulatorOverview>;
  onRetry: () => void;
}) {
  if (section.loading) {
    return (
      <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
        <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
        {EVIDENCE.emulatorLoading}
      </div>
    );
  }
  if (section.error !== null) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
        <span>{EVIDENCE.emulatorDiscoveryFailed}</span>
        <span className="text-white/45">{section.error}</span>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
        >
          <RefreshCw aria-hidden className="size-3" />
          {EVIDENCE.retry}
        </button>
      </div>
    );
  }

  const overview = section.data;
  const discovery: EmulatorDiscovery | null = overview?.discovery ?? null;
  if (discovery === null) {
    return <p className="text-[12px] leading-5 text-white/55">{EVIDENCE.emulatorNoDiscovery}</p>;
  }

  const installations = overview?.installations ?? [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] ${chipTone(discovery.status)}`}
        >
          {label(discovery.status)}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/40">
          {EVIDENCE.emulatorCoverageInstallations(discovery.installationsFound)}
          {" · "}
          {EVIDENCE.emulatorTargets}: {discovery.targets.length}
        </span>
        {discovery.provenance === "mocked" && (
          <span className="inline-flex rounded-full border border-amber-300/30 bg-amber-400/[0.07] px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-amber-100/85">
            {EVIDENCE.emulatorProvenanceMocked}
          </span>
        )}
      </div>

      {discovery.targets.length > 0 && (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {discovery.targets.map((target) => (
            <li
              key={target.family}
              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5"
            >
              <span className="min-w-0 truncate text-[11px] text-white/65">
                {target.displayName}
                <span className="ml-1.5 whitespace-nowrap font-mono text-[9.5px] text-white/30">
                  {targetVersionText(target.targetVersion)}
                </span>
              </span>
              <span
                className={`shrink-0 font-mono text-[9px] uppercase tracking-[0.12em] ${
                  target.outcome === "CONFIRMED"
                    ? "text-emerald-200/85"
                    : target.outcome === "NOT_DETECTED"
                      ? "text-white/35"
                      : "text-amber-100/80"
                }`}
              >
                {label(target.outcome)} · {target.installationCount}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/35">
        <span>
          {EVIDENCE.emulatorSourcesChecked}: {discovery.sourcesChecked.length}
        </span>
        {discovery.sourcesUnavailable.length > 0 && (
          <span className="text-amber-100/70">
            {EVIDENCE.emulatorSourcesUnavailable}: {discovery.sourcesUnavailable.length}
          </span>
        )}
        <span>{formatTimestamp(discovery.completedAt)}</span>
      </div>

      {discovery.sourcesUnavailable.length > 0 && (
        <ul className="flex list-disc flex-col gap-0.5 pl-4">
          {discovery.sourcesUnavailable.map((source) => (
            <li key={source.source} className="text-[11px] leading-5 text-white/50">
              <span className="font-mono text-[10px] text-amber-100/70">{source.source}</span>
              {" · "}
              {source.reason}
            </li>
          ))}
        </ul>
      )}

      {installations.length === 0 && discovery.status === "COMPLETED" && (
        <p className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-[11.5px] leading-5 text-white/50">
          {EVIDENCE.emulatorNotDetected}
        </p>
      )}

      {installations.length > 0 && (
        <div>
          <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
            {EVIDENCE.emulatorInstallations}
          </p>
          <ul className="flex flex-col gap-1.5">
            {installations.map((installation) => (
              <li
                key={installation.evidenceId}
                className="rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/75">
                    {installation.productName}
                  </span>
                  <span
                    className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.12em] ${chipTone(installation.category)}`}
                  >
                    {label(installation.category)}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/35">
                  <span>
                    {EVIDENCE.emulatorObserved}:{" "}
                    <span className="normal-case text-white/60">
                      {installation.observedVersion ?? CONSOLE.noneNote}
                    </span>
                  </span>
                  <span>
                    {EVIDENCE.emulatorTarget}: {targetVersionText(installation.targetVersion)}
                  </span>
                  <span>
                    {EVIDENCE.emulatorEvidenceSource}: {installation.source}
                  </span>
                  <span>{installation.confidence}</span>
                </div>
                <p
                  className="mt-1 truncate font-mono text-[10.5px] text-white/45"
                  title={installation.installPath ?? undefined}
                >
                  {installation.installPath ?? CONSOLE.noneNote}
                </p>
                {installation.conflicts.length > 0 && (
                  <p className="mt-1 text-[10.5px] leading-5 text-amber-100/75">
                    {EVIDENCE.emulatorConflicts}:{" "}
                    {installation.conflicts
                      .map((conflict) => `${conflict.source} → ${conflict.observedVersion}`)
                      .join(", ")}
                  </p>
                )}
                {installation.limitations.length > 0 && (
                  <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
                    {installation.limitations.map((limitation) => (
                      <li key={limitation} className="text-[10.5px] leading-5 text-white/45">
                        {limitation}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {discovery.warnings.length > 0 && (
        <ul className="flex list-disc flex-col gap-0.5 pl-4">
          {discovery.warnings.map((warning) => (
            <li key={warning.code} className="text-[11px] leading-5 text-amber-100/70">
              <span className="font-mono text-[10px]">{warning.code}</span>
              {" · "}
              {warning.message}
              {warning.occurrences > 1 ? ` (×${warning.occurrences})` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatSize(bytes: number | null): string {
  if (bytes === null) return CONSOLE.noneNote;
  return `${bytes.toLocaleString("en-US")} B`;
}

function FileRow({ file }: { file: EmulatorFileEvidence }) {
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.025]">
      <details>
        <summary className="cursor-pointer list-none px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white/80">
              {file.relativePath}
            </span>
            <span
              className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${hashTone(file.hash.state)}`}
            >
              {label(file.hash.state)}
            </span>
            <span
              className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${signatureTone(file.signature.status)}`}
            >
              {file.signature.status}
            </span>
          </div>
          <p className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/30">
            {FAMILY_LABELS[file.family]} A� {file.versionInfo.fileVersion ?? EVIDENCE.emulatorNotInspected}
          </p>
        </summary>
        <div className="flex flex-col gap-1 border-t border-white/[0.08] px-3 py-2.5 font-mono text-[10.5px] leading-5 text-white/50">
          <p className="break-all">
            <span className="text-white/35">{EVIDENCE.emulatorHash}: </span>
            {file.hash.value ?? label(file.hash.state)}
            {file.hash.note !== undefined ? ` · ${file.hash.note}` : ""}
          </p>
          <p className="break-all">
            <span className="text-white/35">{EVIDENCE.emulatorPath}: </span>
            {file.path ?? CONSOLE.noneNote}
          </p>
          <p>
            <span className="text-white/35">{EVIDENCE.emulatorSignature}: </span>
            {file.signature.status}
            {file.signature.subject !== null ? ` · ${file.signature.subject}` : ""}
            {file.signature.rawStatus !== null ? ` · ${file.signature.rawStatus}` : ""}
          </p>
          <p>
            <span className="text-white/35">{EVIDENCE.emulatorVersion}: </span>
            {file.versionInfo.fileVersion ?? CONSOLE.noneNote}
            {file.versionInfo.productName !== null ? ` · ${file.versionInfo.productName}` : ""}
          </p>
          <p>
            <span className="text-white/35">{EVIDENCE.emulatorSize}: </span>
            {formatSize(file.fileSizeBytes)}
            <span className="ml-3 text-white/35">{EVIDENCE.emulatorModified}: </span>
            {file.modifiedAt !== null ? formatTimestamp(file.modifiedAt) : CONSOLE.noneNote}
          </p>
          <p>
            <span className="text-white/35">{EVIDENCE.emulatorPathChecks}: </span>
            {label(file.pathValidation)}
            <span className="ml-3 text-white/35">{EVIDENCE.emulatorExists}: </span>
            {file.exists === null ? CONSOLE.noneNote : file.exists ? "Yes" : "No"}
          </p>
          {file.limitations.length > 0 && (
            <ul className="flex list-disc flex-col gap-0.5 pl-4">
              {file.limitations.map((limitation) => (
                <li key={limitation} className="font-sans text-[10.5px] text-white/45">
                  {limitation}
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}

function FilesSection({
  section,
  onRetry,
}: {
  section: Section<EmulatorFilePage>;
  onRetry: () => void;
}) {
  if (section.loading) {
    return (
      <div className="flex items-center gap-2.5 text-[12px] text-white/50" role="status">
        <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
        {EVIDENCE.emulatorLoading}
      </div>
    );
  }
  if (section.error !== null) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-[12px] text-red-200/90">
        <span>{EVIDENCE.emulatorFilesFailed}</span>
        <span className="text-white/45">{section.error}</span>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
        >
          <RefreshCw aria-hidden className="size-3" />
          {EVIDENCE.retry}
        </button>
      </div>
    );
  }

  const page = section.data;
  if (page === null || page.files.length === 0) {
    return <p className="text-[12px] leading-5 text-white/55">{EVIDENCE.emulatorNoFiles}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1.5">
        {page.files.map((file) => (
          <FileRow key={file.evidenceId} file={file} />
        ))}
      </ul>
      {page.count > page.files.length && (
        <p className="text-[10.5px] text-white/35">
          {EVIDENCE.emulatorFileMore(page.files.length, page.count)}
        </p>
      )}
    </div>
  );
}

export default function EmulatorEvidence({
  client,
  scanId,
  processCount,
  partial,
}: {
  client: ScannerClient;
  scanId: string;
  processCount: number;
  partial: boolean;
}) {
  const [overview, setOverview] = useState<Section<EmulatorOverview>>({
    data: null,
    loading: true,
    error: null,
  });
  const [files, setFiles] = useState<Section<EmulatorFilePage>>({
    data: null,
    loading: true,
    error: null,
  });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setOverview({ data: null, loading: true, error: null });
    setFiles({ data: null, loading: true, error: null });
    Promise.allSettled([
      client.getEmulators(scanId),
      client.getEmulatorFiles(scanId, { limit: 200, offset: 0 }),
    ]).then(([overviewResult, filesResult]) => {
      if (cancelled) return;
      setOverview(
        overviewResult.status === "fulfilled"
          ? { data: overviewResult.value, loading: false, error: null }
          : {
              data: null,
              loading: false,
              error: errorText(overviewResult.reason, EVIDENCE.emulatorDiscoveryFailed),
            },
      );
      setFiles(
        filesResult.status === "fulfilled"
          ? { data: filesResult.value, loading: false, error: null }
          : {
              data: null,
              loading: false,
              error: errorText(filesResult.reason, EVIDENCE.emulatorFilesFailed),
            },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [client, scanId, reloadToken]);

  const retry = () => setReloadToken((token) => token + 1);
  const discovery = overview.data?.discovery ?? null;
  const filePage = files.data;
  const hashed =
    filePage?.files.filter((file) => file.hash.state === "COMPUTED").length ?? 0;

  return (
    <section
      id="emulator-evidence"
      className="reading-panel scroll-mt-4 p-4 sm:p-5"
      data-testid="emulator-evidence"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FolderTree aria-hidden className="size-3.5 text-cyan-100/70" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {EVIDENCE.emulatorLabel}
          </h2>
        </div>
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] ${
            partial
              ? "border-amber-300/30 bg-amber-400/10 text-amber-100/90"
              : "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90"
          }`}
        >
          {partial ? EVIDENCE.emulatorCoveragePartial : EVIDENCE.emulatorCoverageComplete}
        </span>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <CoverageCell
          labelText={EVIDENCE.emulatorCoverageProcess}
          value={EVIDENCE.emulatorCoverageProcesses(processCount)}
          detail={processCount > 0 ? EVIDENCE.emulatorCoverageComplete : EVIDENCE.emulatorCoverageNotRun}
          tone={processCount > 0 ? "text-emerald-200/85" : "text-white/45"}
        />
        <CoverageCell
          labelText={EVIDENCE.emulatorCoverageDiscovery}
          value={
            overview.loading
              ? "…"
              : overview.error !== null
                ? EVIDENCE.emulatorNotInspected
                : discovery === null
                  ? EVIDENCE.emulatorCoverageNotRun
                  : label(discovery.status)
          }
          detail={
            discovery === null
              ? EVIDENCE.emulatorCoverageNotRun
              : EVIDENCE.emulatorCoverageInstallations(discovery.installationsFound)
          }
          tone={
            discovery?.status === "FAILED" ? "text-red-200/85" : "text-white/75"
          }
        />
        <CoverageCell
          labelText={EVIDENCE.emulatorCoverageFiles}
          value={
            files.loading
              ? "…"
              : files.error !== null
                ? EVIDENCE.emulatorNotInspected
                : EVIDENCE.emulatorCoverageFilesValue(filePage?.count ?? 0, hashed)
          }
          detail={
            files.error !== null
              ? EVIDENCE.emulatorNotInspected
              : EVIDENCE.emulatorCoverageComplete
          }
          tone={filePage !== null && filePage.count > 0 ? "text-white/75" : "text-white/45"}
        />
      </div>

      <div className="flex flex-col gap-4">
        <div data-testid="emulator-discovery">
          <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
            {EVIDENCE.emulatorCoverageDiscovery}
          </p>
          <DiscoverySection section={overview} onRetry={retry} />
        </div>

        <div data-testid="emulator-files">
          <p className="mb-2 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">
            <FileSearch aria-hidden className="size-3" />
            {EVIDENCE.emulatorFiles}
            {filePage !== null && (
              <span className="ml-auto font-mono text-[10px] normal-case tracking-normal text-white/30">
                {filePage.count}
              </span>
            )}
          </p>
          <FilesSection section={files} onRetry={retry} />
        </div>
      </div>

    </section>
  );
}
