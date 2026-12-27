import { useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowUpRight, BookOpenText, ShieldCheck } from "lucide-react";
import { BRAND, BRAND_SUB, DOCS, VERSION } from "@/data";
import { Monogram, MonogramDefs } from "@/components/ui/monogram";
import { useSectionNav } from "@/lib/use-section-nav";

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const BAND_BARS: Record<string, string> = {
  Low: "bg-emerald-400/70",
  Moderate: "bg-amber-400/70",
  Elevated: "bg-orange-400/70",
  High: "bg-red-400/70",
};

const SEVERITY_CHIPS: Record<string, string> = {
  High: "border-red-400/35 bg-red-500/10 text-red-200/90",
  Medium: "border-amber-300/30 bg-amber-400/10 text-amber-100/90",
};

function Section({
  id,
  label,
  aside,
  children,
}: {
  id: string;
  label: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      data-docs-section={id}
      className="scroll-mt-2 border-t border-white/[0.07] pt-7 first:border-t-0 first:pt-0"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="h-px w-4 bg-cyan-200/40" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-cyan-100/65">
            {label}
          </h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export default function DocsView() {
  const reduced = useReducedMotion() ?? false;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { activeId, scrollToSection } = useSectionNav(scrollRef, DOCS.contents, {
    reducedMotion: reduced,
  });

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
          {DOCS.back}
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
          {DOCS.openConsole}
          <ArrowUpRight aria-hidden className="size-3.5" />
        </a>
      </motion.header>

      <motion.main
        initial={{ opacity: 0, y: reduced ? 0 : 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.8, delay: reduced ? 0 : 0.1, ease: EASE }}
        className="relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-6 pb-8 lg:px-10"
      >
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-8 gap-y-3 pb-5">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.3em] text-cyan-100/60">
              {DOCS.kicker}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{DOCS.title}</h1>
          </div>
          <p className="max-w-md text-[12.5px] leading-6 text-white/50 md:border-l md:border-white/10 md:pl-5">
            {DOCS.subtitle}
          </p>
        </div>

        <div
          data-testid="docs-window"
          className="reading-surface relative flex min-h-[240px] w-full min-w-0 flex-1 flex-col overflow-hidden rounded-[22px]"
        >
          <header className="reading-toolbar relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <BookOpenText aria-hidden className="size-4 text-cyan-200/75" />
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">
                {DOCS.readmeLabel}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
              {VERSION}
            </span>
          </header>

          <div className="relative z-10 flex min-h-0 flex-1">
            <aside className="hidden w-52 shrink-0 border-r border-white/[0.06] lg:block">
              <nav aria-label={DOCS.contentsLabel} className="flex flex-col gap-0.5 px-3 py-5">
                <p className="px-3 pb-2.5 font-mono text-[9px] uppercase tracking-[0.22em] text-white/30">
                  {DOCS.contentsLabel}
                </p>
                {DOCS.contents.map((entry, index) => {
                  const active = activeId === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => scrollToSection(entry.id)}
                      aria-current={active ? "location" : undefined}
                      className={`group flex items-center gap-2 rounded-lg px-3 py-2 text-left text-[11.5px] transition ${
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

            <div
              ref={scrollRef}
              className="reading-scroll relative min-h-0 flex-1 overflow-y-auto px-6 py-7 sm:px-9"
            >
              <article className="mx-auto flex w-full max-w-3xl flex-col gap-9 pb-3">
                <Section id="docs-overview" label={DOCS.overviewLabel}>
                  <div className="flex flex-col gap-3">
                    {DOCS.overview.map((paragraph, index) => (
                      <p
                        key={paragraph.slice(0, 24)}
                        className={
                          index === 0
                            ? "text-[14px] leading-7 text-white/80"
                            : "text-[12.5px] leading-6 text-white/50"
                        }
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                </Section>

                <Section
                  id="docs-flow"
                  label={DOCS.flowLabel}
                  aside={
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">
                      {DOCS.flowNote}
                    </span>
                  }
                >
                  <ol className="grid gap-x-7 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
                    {DOCS.flow.map((step, index) => (
                      <li
                        key={step.title}
                        className="group border-t border-white/[0.08] pt-3 transition-colors hover:border-cyan-300/35"
                      >
                        <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-cyan-200/70">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <p className="mt-1.5 text-[12.5px] font-semibold text-white/90">
                          {step.title}
                        </p>
                        <p className="mt-1.5 text-[11.5px] leading-5 text-white/50">{step.body}</p>
                      </li>
                    ))}
                  </ol>
                </Section>

                <Section id="docs-rules" label={DOCS.rulesLabel}>
                  <ul className="flex flex-col">
                    {DOCS.rules.map((rule) => (
                      <li
                        key={rule.id}
                        className="grid gap-2 border-t border-white/[0.07] py-4 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[2.75rem_minmax(0,1fr)] sm:gap-3"
                      >
                        <span className="font-mono text-[12px] font-semibold tracking-[0.08em] text-cyan-200/85">
                          {rule.id}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <p className="text-[13px] font-semibold text-white/90">{rule.name}</p>
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] ${SEVERITY_CHIPS[rule.severity] ?? "border-white/15 bg-white/[0.04] text-white/60"}`}
                            >
                              {rule.severity}
                            </span>
                            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/35 sm:ml-auto">
                              {rule.points}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[11.5px] leading-5 text-white/50">{rule.body}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section id="docs-bands" label={DOCS.bandsLabel}>
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
                    {DOCS.bands.map((band) => (
                      <li key={band.label}>
                        <span
                          aria-hidden
                          className={`block h-1 w-full rounded-full ${BAND_BARS[band.label] ?? "bg-white/30"}`}
                        />
                        <span className="mt-2 block text-[11.5px] text-white/70">
                          {band.label}
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-white/40">
                          {band.range}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section id="docs-stack" label={DOCS.stackLabel}>
                  <p className="max-w-3xl text-[12px] leading-6 text-white/60">{DOCS.stack}</p>
                </Section>

                <Section id="docs-api" label={DOCS.apiLabel}>
                  <ul className="flex flex-col">
                    {DOCS.api.map((entry) => (
                      <li
                        key={entry.path}
                        className="flex flex-col gap-1 border-t border-white/[0.07] py-2.5 first:border-t-0 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-3"
                      >
                        <span className="inline-flex w-10 shrink-0 font-mono text-[10px] font-semibold text-emerald-300/90">
                          {entry.method}
                        </span>
                        <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-white/75">
                          {entry.path}
                        </code>
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/35">
                          {entry.note}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section id="docs-limits" label={DOCS.limitsLabel}>
                  <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                    {DOCS.limits.map((limit) => (
                      <li
                        key={limit}
                        className="flex items-start gap-2.5 text-[12px] leading-5 text-white/60"
                      >
                        <span
                          aria-hidden
                          className="mt-[7px] size-1 shrink-0 rounded-full bg-white/30"
                        />
                        {limit}
                      </li>
                    ))}
                  </ul>
                </Section>

                <p className="flex items-center gap-2 border-t border-white/[0.07] pt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/35">
                  <ShieldCheck aria-hidden className="size-3.5" />
                  {DOCS.footer}
                </p>
              </article>
            </div>
          </div>
        </div>
      </motion.main>
    </section>
  );
}
