import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileSearch,
  Fingerprint,
  FolderTree,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { BRAND, BRAND_SUB, CONSOLE, EVIDENCE, GAME_PROFILE_LABELS } from "@/data";
import {
  createScannerClient,
  isTerminalStatus,
  ScannerApiError,
  type RiskBand,
  type ScanJob,
  type ScanReport,
  type ScannerClient,
} from "@/lib/scanner-api";
import { useScanPolling } from "@/lib/use-scan-polling";
import { useSectionNav } from "@/lib/use-section-nav";
import {
  formatDuration,
  formatTimestamp,
  scanStagePosition,
  scanStageTotal,
} from "@/lib/scan-format";
import { Monogram, MonogramDefs } from "@/components/ui/monogram";
import ScanDropdown from "@/components/ui/scan-dropdown";
import EvidenceTable from "@/components/console/evidence-table";
import FindingsList from "@/components/console/findings-list";
import EmulatorEvidence from "@/components/evidence/emulator-evidence";
import AiInterpretationPanel from "@/components/evidence/ai-interpretation";
import HistoryChangesPanel from "@/components/evidence/history-changes";
import InvestigationReportPanel from "@/components/evidence/investigation-report";
import ModuleStatusPanel from "@/components/ui/module-status";
import InvestigationDashboard from "@/components/evidence/investigation-dashboard";
import ScanHistoryPanel from "@/components/evidence/scan-history";
import IntegrityOverview from "@/components/evidence/integrity-overview";
import SecurityPosturePanel from "@/components/evidence/security-posture";
import StartupPersistencePanel from "@/components/evidence/startup-persistence";
import { ScanStatusBadge } from "@/components/console/scan-status";

const defaultClient = createScannerClient();
const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const RING_RADIUS = 66;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const BAND_STYLES: Record<RiskBand, { text: string; chip: string; bar: string; ring: string }> = {
  LOW: {
    text: "text-emerald-300",
    chip: "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90",
    bar: "bg-emerald-400/70",
    ring: "#34d399",
  },
  MODERATE: {
    text: "text-amber-300",
    chip: "border-amber-300/30 bg-amber-400/10 text-amber-100/90",
    bar: "bg-amber-400/70",
    ring: "#fbbf24",
  },
  ELEVATED: {
    text: "text-orange-300",
    chip: "border-orange-300/35 bg-orange-400/10 text-orange-100/90",
    bar: "bg-orange-400/70",
    ring: "#fb923c",
  },
  HIGH: {
    text: "text-red-300",
    chip: "border-red-400/35 bg-red-500/10 text-red-200/90",
    bar: "bg-red-400/70",
    ring: "#f87171",
  },
};

function bandLabel(band: RiskBand): string {
  return band.charAt(0) + band.slice(1).toLowerCase();
}

function messageOf(error: unknown): string {
  if (error instanceof ScannerApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Unexpected error.";
}

function isNotFound(error: unknown): boolean {
  return error instanceof ScannerApiError && (error.code === "SCAN_NOT_FOUND" || error.status === 404);
}

function Panel({
  children,
  className = "",
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`reading-panel scroll-mt-4 ${className}`}>
      {children}
    </section>
  );
}

function PanelHeading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
        {children}
      </h2>
      {aside}
    </div>
  );
}

function StatRow({ label, value, tone = "text-white/80" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="truncate text-[10.5px] text-white/45">{label}</span>
      <span className={`font-mono text-[11px] tabular-nums ${value === 0 ? "text-white/30" : tone}`}>
        {value}
      </span>
    </div>
  );
}

function Tile({
  icon,
  label,
  children,
  className = "",
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex h-full flex-col bg-[rgba(7,16,19,0.72)] p-4 ${className}`}>
      <div className="flex items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-md border border-cyan-300/15 bg-cyan-400/[0.05] text-cyan-100/75">
          {icon}
        </span>
        <p className="truncate font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/45">
          {label}
        </p>
      </div>
      <div className="mt-2.5 min-w-0 flex-1">{children}</div>
    </div>
  );
}

function MiniBar({
  segments,
  className = "",
}: {
  segments: { value: number; className: string }[];
  className?: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  return (
    <div aria-hidden className={`flex h-1.5 overflow-hidden rounded-full bg-white/[0.05] ${className}`}>
      {total > 0 &&
        segments
          .filter((segment) => segment.value > 0)
          .map((segment, index) => (
            <span
              key={index}
              className={`h-full ${segment.className}`}
              style={{ width: `${(segment.value / total) * 100}%` }}
            />
          ))}
    </div>
  );
}

function JobNotices({ job }: { job: ScanJob }) {
  if (job.error === null && job.warnings.length === 0 && job.limitations.length === 0) return null;
  return (
    <div className="flex flex-col gap-2.5">
      {job.error !== null && (
        <div className="rounded-lg border border-red-400/30 bg-red-500/[0.08] px-3.5 py-2.5 text-[12px] leading-5 text-red-200/90">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em]">
            {CONSOLE.failureLabel}: {job.error.code}
          </span>
          <p className="mt-1 text-white/70">{job.error.message}</p>
        </div>
      )}
      {job.warnings.length > 0 && (
        <div className="rounded-lg border border-orange-300/25 bg-orange-400/[0.06] px-3.5 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-100/85">
            {CONSOLE.warningsLabel}
          </p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {job.warnings.map((warning) => (
              <li key={warning.code} className="text-[12px] leading-5 text-white/70">
                <span className="font-mono text-[10.5px] text-orange-100/75">{warning.code}</span>
                {" · "}
                {warning.message}
                {warning.occurrences > 1 ? ` (×${warning.occurrences})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {job.limitations.length > 0 && (
        <div className="rounded-lg border border-white/10 bg-white/[0.02] px-3.5 py-2.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
            {CONSOLE.limitationsLabel}
          </p>
          <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">
            {job.limitations.map((limitation) => (
              <li key={limitation} className="text-[12px] leading-5 text-white/60">
                {limitation}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RiskCard({ report }: { report: ScanReport }) {
  const style = BAND_STYLES[report.risk.band];
  const maxPoints = Math.max(1, ...report.risk.factors.map((factor) => factor.points));
  const dash = (Math.min(100, Math.max(0, report.risk.score)) / 100) * RING_CIRCUMFERENCE;

  return (
    <Panel className="flex flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
          {EVIDENCE.riskLabel}
        </h2>
        <span className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] ${style.chip}`}>
          {bandLabel(report.risk.band)}
        </span>
      </div>

      <div className="relative mx-auto my-2.5 grid place-items-center">
        <svg aria-hidden viewBox="0 0 160 160" className="size-[9.5rem] -rotate-90">
          <circle cx="80" cy="80" r={RING_RADIUS} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="11" />
          {report.risk.score > 0 && (
            <circle
              cx="80"
              cy="80"
              r={RING_RADIUS}
              fill="none"
              stroke={style.ring}
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={`${dash} ${RING_CIRCUMFERENCE}`}
              className="transition-[stroke-dasharray] duration-700 ease-out"
              style={{ filter: `drop-shadow(0 0 10px ${style.ring}66)` }}
            />
          )}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <p
            data-testid="evidence-risk-score"
            className={`font-mono text-[2.6rem] leading-none font-semibold tabular-nums ${style.text}`}
          >
            {report.risk.score}
            <span className="ml-1 text-sm font-medium text-white/45">/100</span>
          </p>
        </div>
      </div>

      <p className="text-[11px] leading-5 text-white/45">{EVIDENCE.riskBasis}</p>

      <div className="flex flex-col gap-3 pt-4">
        {report.risk.factors.length === 0 ? (
          <p className="text-[11.5px] text-white/40">{EVIDENCE.noFactors}</p>
        ) : (
          report.risk.factors.map((factor) => (
            <div key={factor.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span className="text-[11.5px] leading-4 text-white/70">{factor.label}</span>
                <span className="font-mono text-[10px] tabular-nums text-white/35">
                  {EVIDENCE.factorOccurrences(factor.occurrences)}
                  <span className="ml-1.5 text-white/65">{EVIDENCE.factorPoints(factor.points)}</span>
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  aria-hidden
                  className={`h-full rounded-full ${style.bar}`}
                  style={{ width: `${Math.round((factor.points / maxPoints) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>

      <div className="mt-auto pt-5">
        <div className="relative">
          <div className="flex h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <span aria-hidden className="h-full flex-[15] bg-emerald-400/55" />
            <span aria-hidden className="h-full flex-[25] bg-amber-400/55" />
            <span aria-hidden className="h-full flex-[30] bg-orange-400/55" />
            <span aria-hidden className="h-full flex-[30] bg-red-400/55" />
          </div>
          <span
            aria-hidden
            className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.75)]"
            style={{ left: `${Math.min(100, Math.max(0, report.risk.score))}%` }}
          />
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[8.5px] uppercase tracking-[0.1em] text-white/30">
          <span>{bandLabel("LOW")}</span>
          <span>{bandLabel("MODERATE")}</span>
          <span>{bandLabel("ELEVATED")}</span>
          <span>{bandLabel("HIGH")}</span>
        </div>
      </div>
    </Panel>
  );
}

type VerdictTone = "clean" | "suspicious" | "danger" | "running";

const VERDICT_STYLES: Record<
  VerdictTone,
  { text: string; chip: string; iconBox: string; wash: string; icon: ReactNode }
> = {
  clean: {
    text: "text-emerald-200",
    chip: "border-emerald-300/30 bg-emerald-400/10 text-emerald-100/90",
    iconBox: "border-emerald-300/25 bg-emerald-400/10 text-emerald-200",
    wash: "bg-[radial-gradient(70%_120%_at_0%_0%,rgba(52,211,153,0.12),transparent_65%)]",
    icon: <ShieldCheck aria-hidden className="size-6" />,
  },
  suspicious: {
    text: "text-amber-200",
    chip: "border-amber-300/30 bg-amber-400/10 text-amber-100/90",
    iconBox: "border-amber-300/25 bg-amber-400/10 text-amber-200",
    wash: "bg-[radial-gradient(70%_120%_at_0%_0%,rgba(251,191,36,0.12),transparent_65%)]",
    icon: <AlertTriangle aria-hidden className="size-6" />,
  },
  danger: {
    text: "text-red-200",
    chip: "border-red-400/35 bg-red-500/10 text-red-200/90",
    iconBox: "border-red-400/30 bg-red-500/10 text-red-200",
    wash: "bg-[radial-gradient(70%_120%_at_0%_0%,rgba(248,113,113,0.14),transparent_65%)]",
    icon: <ShieldAlert aria-hidden className="size-6" />,
  },
  running: {
    text: "text-cyan-100",
    chip: "border-cyan-300/30 bg-cyan-400/10 text-cyan-100/90",
    iconBox: "border-cyan-300/25 bg-cyan-400/10 text-cyan-100",
    wash: "bg-[radial-gradient(70%_120%_at_0%_0%,rgba(34,211,238,0.12),transparent_65%)]",
    icon: <LoaderCircle aria-hidden className="size-6 animate-spin" />,
  },
};

// Only a finding that directly describes a hacking-style pattern (a Windows
// system binary masquerading from another directory, or a file that differs
// from a verified vendor baseline) justifies the strong "Hacker signs found"
// wording. An unsigned executable in a user-writable folder is common for
// development tools and portable apps, so it stays in the review tier.
const HACK_LIKE_RULE_IDS = new Set([
  "masquerading-system-binary",
  "integrity-verified-mismatch",
]);
const NON_ACTIONABLE_SEVERITIES = new Set(["info", "informational"]);

function severityOf(finding: ScanReport["findings"][number]): string {
  return String(finding.severity).toLowerCase();
}

function isActionableFinding(finding: ScanReport["findings"][number]): boolean {
  return !NON_ACTIONABLE_SEVERITIES.has(severityOf(finding));
}

function isHackLikeFinding(finding: ScanReport["findings"][number]): boolean {
  const severity = severityOf(finding);
  if (severity === "info" || severity === "informational" || severity === "low") {
    return false;
  }
  return (
    HACK_LIKE_RULE_IDS.has(finding.ruleId) ||
    String(finding.category).toLowerCase() === "masquerading"
  );
}

function buildVerdict(report: ScanReport, job: ScanJob | null, running: boolean) {
  const hasHackLikeFinding = report.findings.some(isHackLikeFinding);
  const actionableFindings = report.findings.filter(isActionableFinding).length;
  const incomplete =
    !running &&
    job !== null &&
    (job.status === "COMPLETED_WITH_WARNINGS" ||
      job.warnings.length > 0 ||
      job.limitations.length > 0);

  let tone: VerdictTone;
  if (running) {
    tone = "running";
  } else if (hasHackLikeFinding) {
    tone = "danger";
  } else if (actionableFindings > 0 || report.risk.band !== "LOW") {
    tone = "suspicious";
  } else {
    tone = "clean";
  }

  const title =
    tone === "running"
      ? EVIDENCE.verdictRunningTitle
      : tone === "danger"
        ? EVIDENCE.verdictDangerTitle
        : tone === "suspicious"
          ? EVIDENCE.verdictSuspiciousTitle
          : EVIDENCE.verdictCleanTitle;

  const body =
    tone === "running"
      ? EVIDENCE.verdictRunningBody
      : tone === "clean"
        ? incomplete
          ? EVIDENCE.verdictCleanPartialBody
          : EVIDENCE.verdictCleanBody
        : tone === "danger"
          ? EVIDENCE.verdictDangerBody
          : EVIDENCE.verdictSuspiciousBody;

  return { tone, title, body, incomplete };
}

function VerdictCard({
  report,
  job,
  running,
}: {
  report: ScanReport;
  job: ScanJob | null;
  running: boolean;
}) {
  const { tone, title, body, incomplete } = buildVerdict(report, job, running);
  const style = VERDICT_STYLES[tone];
  const factors = report.risk.factors.slice(0, 3);
  const findings = report.findings.slice(0, 3);
  const moreCount = report.findings.length > findings.length ? report.findings.length - findings.length : 0;
  const processCount = job?.processCount ?? report.job.processCount;

  return (
    <section
      id="evidence-verdict"
      className="reading-panel relative scroll-mt-4 overflow-hidden p-5 sm:p-6"
    >
      <div aria-hidden className={`pointer-events-none absolute inset-0 ${style.wash}`} />
      <div className="relative flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-4">
            <span
              className={`grid size-12 shrink-0 place-items-center rounded-2xl border ${style.iconBox}`}
            >
              {style.icon}
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-white/45">
                {EVIDENCE.verdictLabel}
              </p>
              <h2
                data-testid="evidence-verdict-title"
                className={`mt-1 text-2xl font-semibold tracking-tight sm:text-3xl ${style.text}`}
              >
                {title}
              </h2>
              <p className="mt-1.5 max-w-xl text-[13px] leading-6 text-white/60">{body}</p>
            </div>
          </div>
          <span
            className={`inline-flex shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.18em] ${BAND_STYLES[report.risk.band].chip}`}
          >
            {bandLabel(report.risk.band)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.06] sm:grid-cols-4">
          <div className="bg-[rgba(7,16,19,0.72)] px-4 py-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
              {EVIDENCE.verdictStatFindings}
            </p>
            <p className="mt-1 font-mono text-xl leading-none tabular-nums text-white/85">
              {report.findings.length}
            </p>
          </div>
          <div className="bg-[rgba(7,16,19,0.72)] px-4 py-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
              {EVIDENCE.riskLabel}
            </p>
            <p
              data-testid="evidence-risk-score"
              className={`mt-1 font-mono text-xl leading-none tabular-nums ${BAND_STYLES[report.risk.band].text}`}
            >
              {report.risk.score}
              <span className="ml-0.5 text-xs font-medium text-white/45">/100</span>
            </p>
          </div>
          <div className="bg-[rgba(7,16,19,0.72)] px-4 py-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
              {EVIDENCE.verdictStatProcesses}
            </p>
            <p className="mt-1 font-mono text-xl leading-none tabular-nums text-white/85">
              {processCount}
            </p>
          </div>
          <div className="bg-[rgba(7,16,19,0.72)] px-4 py-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/40">
              {EVIDENCE.verdictStatEvidence}
            </p>
            <p className="mt-1 font-mono text-xl leading-none tabular-nums text-white/85">
              {report.stats.evidenceRecords}
            </p>
          </div>
        </div>

        {tone !== "running" && (
          <div>
            <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.2em] text-white/40">
              {EVIDENCE.verdictSignalsLabel}
            </p>
            {findings.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1.5">
                {findings.map((finding) => (
                  <li
                    key={finding.findingId}
                    className="flex items-start gap-2.5 text-[12.5px] leading-5 text-white/75"
                  >
                    <span
                      aria-hidden
                      className={`mt-1.5 size-1.5 shrink-0 rounded-full ${
                        tone === "danger" ? "bg-red-300" : "bg-amber-300"
                      }`}
                    />
                    <span className="min-w-0">
                      {finding.title}
                      <span className="ml-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/35">
                        {finding.severity}
                      </span>
                    </span>
                  </li>
                ))}
                {moreCount > 0 && (
                  <li className="pl-4 text-[11px] leading-5 text-white/40">
                    {EVIDENCE.verdictMoreSignals(moreCount)}
                  </li>
                )}
              </ul>
            ) : factors.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1.5">
                {factors.map((factor) => (
                  <li
                    key={factor.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 text-[12.5px] leading-5 text-white/70"
                  >
                    <span>{factor.label}</span>
                    <span className="font-mono text-[10px] tabular-nums text-white/35">
                      {EVIDENCE.factorOccurrences(factor.occurrences)}
                      <span className="ml-1.5 text-white/60">
                        {EVIDENCE.factorPoints(factor.points)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[12.5px] leading-5 text-white/45">
                {EVIDENCE.verdictNoSignals}
              </p>
            )}
          </div>
        )}

        {tone === "clean" && !incomplete && (
          <p className="text-[11.5px] leading-5 text-white/45">{EVIDENCE.verdictCleanNote}</p>
        )}
        <p className="text-[11px] leading-5 text-white/35">{EVIDENCE.verdictCaveat}</p>
      </div>
    </section>
  );
}

function StatsCard({ report }: { report: ScanReport }) {
  const stats = report.stats;
  const totalRecords = Math.max(stats.evidenceRecords, 1);
  // Only a determinate result (signed, unsigned, invalid) is a signature
  // status that was actually established. An unknown or unavailable status
  // means the check could not be completed, and it must not be presented as
  // a completed check.
  const signaturesDetermined =
    stats.signatures.valid + stats.signatures.unsigned + stats.signatures.invalid;
  // Clamp: signature counts are per-record observations and can outrun the
  // evidence-record tally when the evidence set was truncated.
  const signatureCoverage = Math.min(
    100,
    Math.max(0, Math.round((signaturesDetermined / totalRecords) * 100)),
  );
  const hashesTotal = stats.hashes.present + stats.hashes.missing;
  const hashCoverage = hashesTotal > 0 ? Math.round((stats.hashes.present / hashesTotal) * 100) : 0;

  return (
    <section className="reading-panel p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
          {EVIDENCE.statsLabel}
        </h2>
        <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/30">
          {report.risk.basis}
        </span>
      </div>

      <div className="grid auto-rows-fr gap-px overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.06] sm:grid-cols-2">
        <Tile icon={<FileSearch aria-hidden className="size-3.5" />} label={EVIDENCE.statEvidence}>
          <p className="font-mono text-2xl leading-none tabular-nums text-white/85">
            {stats.evidenceRecords}
          </p>
          <MiniBar
            className="mt-2.5"
            segments={[
              { value: stats.evidenceRecords, className: "bg-cyan-400/60" },
              { value: Math.max(0, report.job.processCount - stats.evidenceRecords), className: "bg-white/[0.08]" },
            ]}
          />
          <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/30">
            {report.job.processCount} {EVIDENCE.metaProcesses.toLowerCase()}
          </p>
          {stats.evidenceTruncated && (
            <p className="mt-1 text-[10.5px] leading-4 text-amber-100/75">{EVIDENCE.evidenceTruncated}</p>
          )}
        </Tile>

        <Tile icon={<ShieldCheck aria-hidden className="size-3.5" />} label={EVIDENCE.statSignatures}>
          <MiniBar
            segments={[
              { value: stats.signatures.valid, className: "bg-emerald-400/70" },
              { value: stats.signatures.unsigned, className: "bg-sky-400/60" },
              { value: stats.signatures.invalid, className: "bg-red-400/70" },
              { value: stats.signatures.unknown, className: "bg-amber-300/60" },
              { value: stats.signatures.unavailable, className: "bg-white/20" },
              { value: stats.signatures.notChecked, className: "bg-white/[0.08]" },
            ]}
          />
          <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1">
            <StatRow label={EVIDENCE.sigValid} value={stats.signatures.valid} tone="text-emerald-300" />
            <StatRow label={EVIDENCE.sigUnsigned} value={stats.signatures.unsigned} tone="text-white/75" />
            <StatRow label={EVIDENCE.sigInvalid} value={stats.signatures.invalid} tone="text-red-300" />
            <StatRow label={EVIDENCE.sigUnknown} value={stats.signatures.unknown} />
            <StatRow label={EVIDENCE.sigUnavailable} value={stats.signatures.unavailable} />
            <StatRow label={EVIDENCE.sigNotChecked} value={stats.signatures.notChecked} />
          </div>
          <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/30">
            {signatureCoverage}% signature status determined
          </p>
        </Tile>

        <Tile icon={<Fingerprint aria-hidden className="size-3.5" />} label={EVIDENCE.statHashes}>
          <MiniBar
            segments={[
              { value: stats.hashes.present, className: "bg-emerald-400/70" },
              { value: stats.hashes.missing, className: "bg-amber-400/60" },
            ]}
          />
          <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1">
            <StatRow label={EVIDENCE.hashPresent} value={stats.hashes.present} tone="text-emerald-300" />
            <StatRow label={EVIDENCE.hashMissing} value={stats.hashes.missing} tone="text-amber-300" />
          </div>
          <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/30">
            {hashCoverage}% hashed
          </p>
        </Tile>

        <Tile icon={<FolderTree aria-hidden className="size-3.5" />} label={EVIDENCE.statPaths}>
          <MiniBar
            segments={[
              { value: stats.paths.system, className: "bg-cyan-400/60" },
              { value: stats.paths.userWritable, className: "bg-amber-400/60" },
              { value: stats.paths.temp, className: "bg-orange-400/60" },
              { value: stats.paths.other, className: "bg-white/25" },
              { value: stats.paths.withoutPath, className: "bg-white/[0.08]" },
            ]}
          />
          <div className="mt-2.5 flex flex-col gap-y-1">
            <StatRow label={EVIDENCE.pathSystem} value={stats.paths.system} />
            <StatRow label={EVIDENCE.pathUser} value={stats.paths.userWritable} />
            <StatRow label={EVIDENCE.pathTemp} value={stats.paths.temp} />
            <StatRow label={EVIDENCE.pathOther} value={stats.paths.other} />
            {stats.paths.withoutPath > 0 && (
              <StatRow label={EVIDENCE.pathUnknown} value={stats.paths.withoutPath} />
            )}
          </div>
        </Tile>
      </div>
    </section>
  );
}

function MetaCard({ job, generatedAt }: { job: ScanJob; generatedAt: string }) {
  const entries = [
    {
      label: EVIDENCE.metaGameProfile,
      value:
        job.gameProfile === null
          ? EVIDENCE.metaGameProfileUnknown
          : (GAME_PROFILE_LABELS[job.gameProfile] ?? job.gameProfile),
    },
    { label: EVIDENCE.metaStarted, value: formatTimestamp(job.startedAt) },
    { label: EVIDENCE.metaDuration, value: formatDuration(job.startedAt, job.completedAt) },
    { label: EVIDENCE.metaProcesses, value: String(job.processCount) },
    { label: EVIDENCE.metaFindings, value: String(job.findingsCount) },
    { label: EVIDENCE.generatedLabel, value: formatTimestamp(generatedAt) },
  ];

  return (
    <section className="reading-panel px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
          {EVIDENCE.metaLabel}
        </h2>
        <span
          className="max-w-[55%] truncate font-mono text-[10.5px] text-cyan-100/60"
          title={job.scanId}
        >
          {job.scanId}
        </span>
      </div>
      <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2.5">
        {entries.map((entry) => (
          <div key={entry.label} className="min-w-0">
            <dt className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-white/30">
              {entry.label}
            </dt>
            <dd className="mt-0.5 truncate font-mono text-[10.5px] text-white/65" title={entry.value}>
              {entry.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ExportButtons({ report, scanId }: { report: ScanReport | null; scanId: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const resetRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    };
  }, []);

  const payload = useMemo(() => (report === null ? null : JSON.stringify(report, null, 2)), [report]);

  const download = useCallback(() => {
    if (payload === null) return;
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `dynix-trace-report-${scanId}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, [payload, scanId]);

  const copy = useCallback(async () => {
    if (payload === null) return;
    try {
      if (typeof navigator === "undefined" || navigator.clipboard === undefined) {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(payload);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(() => setCopied("idle"), 2200);
  }, [payload]);

  const itemClass =
    "inline-flex h-7.5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 text-[10.5px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60";

  return (
    <div className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-0.5">
      <button
        type="button"
        data-testid="evidence-export-json"
        onClick={download}
        disabled={report === null}
        className={`${itemClass} text-white/70 hover:bg-white/[0.08] hover:text-white`}
      >
        <Download aria-hidden className="size-3.5" />
        {EVIDENCE.exportJson}
      </button>
      <span aria-hidden className="h-4 w-px bg-white/10" />
      <button
        type="button"
        data-testid="evidence-copy-json"
        onClick={() => void copy()}
        disabled={report === null}
        className={`${itemClass} ${
          copied === "copied"
            ? "bg-emerald-400/10 text-emerald-200"
            : copied === "failed"
              ? "text-red-200/85 hover:bg-white/[0.08]"
              : "text-white/70 hover:bg-white/[0.08] hover:text-white"
        }`}
      >
        {copied === "copied" ? (
          <Check aria-hidden className="size-3.5 text-emerald-300" />
        ) : (
          <Copy aria-hidden className="size-3.5" />
        )}
        {copied === "copied" ? EVIDENCE.copied : copied === "failed" ? EVIDENCE.copyFailed : EVIDENCE.exportCopy}
      </button>
    </div>
  );
}

export type EvidenceViewProps = {
  scanId: string | null;
  client?: ScannerClient;
  pollIntervalMs?: number;
};

export default function EvidenceView({ scanId, client = defaultClient, pollIntervalMs }: EvidenceViewProps) {
  const [history, setHistory] = useState<ScanJob[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyToken, setHistoryToken] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(scanId);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [reportLoading, setReportLoading] = useState(scanId !== null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  // The detailed evidence panels fetch on mount, so they stay unmounted
  // until the reader opens Technical details. Collapse again on scan switch.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const refreshedForRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion() ?? false;

  const activeScanId = selectedId;
  const reportReady =
    activeScanId !== null && !reportLoading && !notFound && reportError === null && report !== null;
  const railRef = useRef<HTMLElement | null>(null);
  const { activeId, scrollToSection } = useSectionNav(scrollRef, EVIDENCE.reportIndex, {
    enabled: reportReady,
    reducedMotion: reduced,
  });

  // Keep the active report-index row visible when the rail itself has to
  // scroll on a short window.
  useEffect(() => {
    const rail = railRef.current;
    if (!reportReady || !rail || rail.clientHeight === 0) return;
    const activeButton = rail.querySelector<HTMLElement>('button[aria-current="location"]');
    if (!activeButton) return;
    const railRect = rail.getBoundingClientRect();
    const buttonRect = activeButton.getBoundingClientRect();
    const padding = 8;
    if (buttonRect.top < railRect.top + padding) {
      rail.scrollTop -= railRect.top + padding - buttonRect.top;
    } else if (buttonRect.bottom > railRect.bottom - padding) {
      rail.scrollTop += buttonRect.bottom - (railRect.bottom - padding);
    }
  }, [activeId, reportReady]);

  useEffect(() => {
    setSelectedId(scanId);
  }, [scanId]);

  useEffect(() => {
    setDetailsOpen(false);
  }, [activeScanId]);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    client
      .listScans(50)
      .then((result) => {
        if (cancelled) return;
        setHistory(result);
        setHistoryLoading(false);
      })
      .catch((caught) => {
        if (cancelled) return;
        setHistoryError(messageOf(caught));
        setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, historyToken]);

  // Landing on #evidence opens the newest recorded trace instead of an empty
  // index — the browser should always have evidence in view.
  useEffect(() => {
    if (scanId !== null || selectedId !== null) return;
    const latest = history[0];
    if (latest === undefined) return;
    setSelectedId(latest.scanId);
    window.history.replaceState(null, "", `#evidence/${encodeURIComponent(latest.scanId)}`);
  }, [scanId, selectedId, history]);

  const selectScan = useCallback((nextId: string) => {
    setSelectedId(nextId);
    const nextHash = `#evidence/${encodeURIComponent(nextId)}`;
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
  }, []);

  const polling = useScanPolling(
    client,
    activeScanId,
    pollIntervalMs !== undefined ? { pollIntervalMs } : {},
  );

  useEffect(() => {
    if (activeScanId === null) {
      setReport(null);
      setReportLoading(false);
      setReportError(null);
      setNotFound(false);
      return;
    }
    let cancelled = false;
    setReportLoading(true);
    setReportError(null);
    setNotFound(false);
    client
      .getScanReport(activeScanId)
      .then((result) => {
        if (cancelled) return;
        setReport(result);
        setReportLoading(false);
      })
      .catch((caught) => {
        if (cancelled) return;
        setReport(null);
        if (isNotFound(caught)) {
          setNotFound(true);
        } else {
          setReportError(messageOf(caught));
        }
        setReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, activeScanId, reloadToken]);

  // While the scan runs, the report is a partial snapshot: refetch once the
  // job reaches a terminal state so the numbers settle.
  const reportStatus = report?.job.status ?? null;
  useEffect(() => {
    if (activeScanId === null) {
      refreshedForRef.current = null;
      return;
    }
    const job = polling.job;
    if (job === null || !isTerminalStatus(job.status)) return;
    if (reportStatus !== null && isTerminalStatus(reportStatus)) return;
    if (refreshedForRef.current === activeScanId) return;
    refreshedForRef.current = activeScanId;
    setReloadToken((token) => token + 1);
  }, [polling.job, activeScanId, reportStatus]);

  const displayJob = report?.job ?? polling.job;
  const running = displayJob !== null && !isTerminalStatus(displayJob.status);

  const retryReport = useCallback(() => {
    setReloadToken((token) => token + 1);
    polling.refresh();
  }, [polling]);

  const retryHistory = useCallback(() => setHistoryToken((token) => token + 1), []);

  const loadingBlock = (
    <div
      data-testid="evidence-loading"
      className="flex items-center gap-2.5 px-1 py-16 text-[12px] text-white/50"
      role="status"
    >
      <LoaderCircle aria-hidden className="size-4 animate-spin text-cyan-200/80" />
      {EVIDENCE.loading}
    </div>
  );

  const retryButton = (onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-4 text-[11px] text-white/75 transition hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
    >
      <RefreshCw aria-hidden className="size-3.5" />
      {EVIDENCE.retry}
    </button>
  );

  let content: ReactNode;

  if (activeScanId === null) {
    if (historyError !== null) {
      content = (
        <div className="flex flex-col items-start gap-3 px-1 py-16">
          <p className="text-[12px] text-red-200/90" role="alert">
            {EVIDENCE.listLoadFailed} <span className="text-white/45">{historyError}</span>
          </p>
          {retryButton(retryHistory)}
        </div>
      );
    } else if (historyLoading || history.length > 0) {
      content = loadingBlock;
    } else {
      content = (
        <div className="flex flex-col items-center gap-4 px-1 py-20 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.03]">
            <FileSearch aria-hidden className="size-5 text-white/40" />
          </span>
          <p className="max-w-xs text-[12.5px] leading-5 text-white/50">{EVIDENCE.listEmpty}</p>
          <a
            href="#"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[11.5px] font-bold uppercase tracking-[0.14em] text-black transition hover:bg-cyan-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
          >
            {EVIDENCE.newScan}
            <ArrowUpRight aria-hidden className="size-3.5" />
          </a>
        </div>
      );
    }
  } else if (reportLoading) {
    content = loadingBlock;
  } else if (notFound) {
    content = (
      <div className="flex flex-col items-center gap-4 px-1 py-20 text-center">
        <span className="grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.03]">
          <AlertTriangle aria-hidden className="size-5 text-amber-300/80" />
        </span>
        <h2 className="text-lg font-semibold">{EVIDENCE.notFoundTitle}</h2>
        <p className="max-w-sm text-[12.5px] leading-5 text-white/50">{EVIDENCE.notFoundBody}</p>
        <a
          href="#evidence"
          className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-4 text-[11px] text-white/75 transition hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
        >
          {EVIDENCE.listLabel}
        </a>
      </div>
    );
  } else if (reportError !== null) {
    content = (
      <div data-testid="evidence-error" className="flex flex-col items-start gap-3 px-1 py-16">
        <p className="text-[12px] text-red-200/90" role="alert">
          {EVIDENCE.loadFailed} <span className="text-white/45">{reportError}</span>
        </p>
        {retryButton(retryReport)}
      </div>
    );
  } else if (report === null) {
    content = loadingBlock;
  } else {
    content = (
      <div className="flex flex-col gap-4">
        {running && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-cyan-300/25 bg-cyan-400/[0.06] px-3.5 py-2.5 text-[12px] leading-5 text-cyan-100/90">
            <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />
            <span className="min-w-0 flex-1">{EVIDENCE.runningNote}</span>
            <a
              href="#console"
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 text-[11px] text-white/75 transition hover:bg-white/[0.1] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
            >
              {EVIDENCE.runningCta}
            </a>
          </div>
        )}

        <VerdictCard report={report} job={displayJob} running={running} />

        {displayJob !== null && <JobNotices job={displayJob} />}

        <section id="evidence-details" className="reading-panel scroll-mt-4 overflow-hidden">
          <button
            type="button"
            data-testid="evidence-details-toggle"
            aria-expanded={detailsOpen}
            aria-controls="evidence-details-body"
            onClick={() => setDetailsOpen((open) => !open)}
            className="flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-white/[0.025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/50 sm:px-5"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-white/60">
              <ChevronDown
                aria-hidden
                className={`size-4 transition-transform duration-200 ${detailsOpen ? "rotate-180" : ""}`}
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-white/85">
                {EVIDENCE.detailsToggle}
              </span>
              <span className="mt-0.5 block text-[11px] leading-5 text-white/40">
                {EVIDENCE.detailsHint}
              </span>
            </span>
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">
              {detailsOpen ? EVIDENCE.detailsHide : EVIDENCE.detailsShow}
            </span>
          </button>

          {detailsOpen && (
            <div
              id="evidence-details-body"
              data-testid="evidence-details-body"
              className="flex flex-col gap-4 border-t border-white/[0.07] p-4 sm:p-5"
            >
              <section className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,288px)_minmax(0,1fr)]">
                <RiskCard report={report} />
                <div className="flex min-w-0 flex-col gap-3.5">
                  <StatsCard report={report} />
                  {displayJob !== null && (
                    <MetaCard job={displayJob} generatedAt={report.generatedAt} />
                  )}
                </div>
              </section>

              <ModuleStatusPanel client={client} scanId={activeScanId} />

              <InvestigationDashboard
                client={client}
                scanId={activeScanId}
                job={report.job}
                findingsCount={report.findings.length}
              />

              <ScanHistoryPanel client={client} />

              <AiInterpretationPanel client={client} scanId={activeScanId} />

              <InvestigationReportPanel client={client} scanId={activeScanId} />

              <HistoryChangesPanel client={client} scanId={activeScanId} />

              <EmulatorEvidence
                client={client}
                scanId={activeScanId}
                processCount={displayJob?.processCount ?? report.job.processCount}
                partial={
                  running ||
                  (displayJob !== null &&
                    (displayJob.status === "COMPLETED_WITH_WARNINGS" ||
                      displayJob.warnings.length > 0 ||
                      displayJob.limitations.length > 0))
                }
              />

              <StartupPersistencePanel client={client} scanId={activeScanId} />

              <SecurityPosturePanel client={client} scanId={activeScanId} />

              <IntegrityOverview client={client} scanId={activeScanId} />

              <Panel id="evidence-findings" className="p-4 sm:p-5">
                <PanelHeading
                  aside={
                    <span className="font-mono text-[10px] tabular-nums text-white/45">
                      {report.findings.length}
                    </span>
                  }
                >
                  {CONSOLE.findingsLabel}
                </PanelHeading>
                <FindingsList client={client} scanId={activeScanId} />
              </Panel>

              <Panel id="evidence-inventory" className="p-4 sm:p-5">
                <PanelHeading
                  aside={
                    <span className="font-mono text-[10px] tabular-nums text-white/45">
                      {report.stats.evidenceRecords}
                    </span>
                  }
                >
                  {CONSOLE.inventoryLabel}
                </PanelHeading>
                <EvidenceTable
                  client={client}
                  scanId={activeScanId}
                  totalProcesses={displayJob?.processCount ?? report.job.processCount}
                />
              </Panel>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <section className="relative flex h-svh w-full flex-col overflow-hidden text-white">
      <MonogramDefs />

      <motion.header
        initial={{ opacity: 0, y: reduced ? 0 : -14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.7, ease: EASE }}
        className="relative z-20 flex shrink-0 items-center justify-between gap-4 px-6 py-5 lg:px-10"
      >
        <a
          href="#"
          className="inline-flex items-center gap-2.5 rounded-xl text-[13px] font-medium text-white/55 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {CONSOLE.back}
        </a>
        <div className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-3 md:flex">
          <span className="grid size-8 place-items-center rounded-xl border border-cyan-300/25 bg-cyan-400/5">
            <Monogram className="size-4.5" />
          </span>
          <span className="text-sm font-semibold tracking-[0.35em]">
            {BRAND} <span className="font-light text-white/55">{BRAND_SUB}</span>
          </span>
        </div>
        <a
          href="#console"
          className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1.5 pr-3 pl-3 font-mono text-[10px] uppercase tracking-[0.2em] text-white/60 transition hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
        >
          {EVIDENCE.back}
          <ArrowUpRight aria-hidden className="size-3.5" />
        </a>
      </motion.header>

      <motion.main
        initial={{ opacity: 0, y: reduced ? 0 : 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.8, delay: reduced ? 0 : 0.1, ease: EASE }}
        className="relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-6 pb-10 lg:px-10"
      >
        <div className="shrink-0 pb-4">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.3em] text-cyan-100/60">
            {EVIDENCE.kicker}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{EVIDENCE.title}</h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-6 text-white/55">{EVIDENCE.subtitle}</p>
        </div>

        <div
          data-testid="evidence-window"
          className="reading-surface relative flex min-h-[240px] w-full min-w-0 flex-1 flex-col overflow-hidden rounded-[22px]"
        >
          <header className="reading-toolbar relative z-20 flex shrink-0 flex-col gap-3 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-1 items-center gap-x-3">
              <div className="flex shrink-0 items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg border border-cyan-300/25 bg-cyan-400/[0.07]">
                  <FileSearch aria-hidden className="size-3.5 text-cyan-100/80" />
                </span>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">
                  {EVIDENCE.browserLabel}
                </p>
              </div>
              <div className="min-w-0">
                <ScanDropdown
                  scans={history}
                  selectedScanId={activeScanId}
                  onSelect={selectScan}
                  loading={historyLoading}
                  error={historyError}
                  onRetry={retryHistory}
                  label={EVIDENCE.pickerLabel}
                  placeholder={EVIDENCE.pickerPlaceholder}
                  emptyLabel={EVIDENCE.pickerEmpty}
                  loadingLabel={EVIDENCE.pickerLoading}
                  errorLabel={EVIDENCE.pickerUnavailable}
                  refreshLabel={CONSOLE.refresh}
                  testId="evidence-scan-picker"
                />
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              {activeScanId !== null && <ExportButtons report={report} scanId={activeScanId} />}
            </div>
          </header>

          <div className="relative z-10 flex min-h-0 flex-1">
            {reportReady && (
              <aside ref={railRef} className="reading-scroll hidden w-44 shrink-0 overflow-y-auto border-r border-white/[0.06] lg:block">
                <nav aria-label={EVIDENCE.reportIndexLabel} className="flex flex-col gap-0.5 px-3 py-4">
                  <p className="px-3 pb-2.5 font-mono text-[9px] uppercase tracking-[0.22em] text-white/30">
                    {EVIDENCE.reportIndexLabel}
                  </p>
                  {EVIDENCE.reportIndex.map((entry, index) => {
                    const active = activeId === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => scrollToSection(entry.id)}
                        aria-current={active ? "location" : undefined}
                        className={`group flex items-center gap-2 rounded-lg px-3 py-1 text-left text-[11px] transition ${
                          active
                            ? "bg-white/[0.07] font-medium text-white"
                            : "text-white/45 hover:bg-white/[0.035] hover:text-white/80"
                        }`}
                      >
                        <span
                          aria-hidden
                          className={`h-3.5 w-px shrink-0 rounded-full transition ${
                            active ? "bg-cyan-300" : "bg-white/10 group-hover:bg-white/25"
                          }`}
                        />
                        <span className="truncate">
                          {String(index + 1).padStart(2, "0")} · {entry.label}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              </aside>
            )}

            <div
              ref={scrollRef}
              className="reading-scroll relative z-10 min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5"
            >
              {content}
            </div>
          </div>

          <footer className="reading-footer relative z-20 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
              {CONSOLE.scanIdLabel}:{" "}
              <span className="normal-case text-white/70" title={activeScanId ?? undefined}>
                {activeScanId ?? CONSOLE.noneNote}
              </span>
            </span>
            {displayJob !== null && <ScanStatusBadge status={displayJob.status} />}
            {displayJob !== null && isTerminalStatus(displayJob.status) && (
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
                {displayJob.processCount} {CONSOLE.processCountLabel} · {displayJob.findingsCount}{" "}
                {CONSOLE.findingsCountLabel}
              </span>
            )}
            {displayJob !== null && displayJob.status === "RUNNING" && displayJob.progress !== null && (
              <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-cyan-100/70">
                <LoaderCircle aria-hidden className="size-3 animate-spin" />
                {CONSOLE.stageLabel} {scanStagePosition(displayJob.progress.stage)}/{scanStageTotal()}
              </span>
            )}
          </footer>
        </div>
      </motion.main>
    </section>
  );
}
