# Phase 2D.3 — Intelligent Investigation Reports & Historical Summaries

Date: 2026-10-20
Status: **READY for Phase 2D.4**

---

## 1. Files inspected

- The deterministic evidence stores and their contracts (`server/src/scanner/contracts.ts`,
  `persistence.ts`, `ports.ts`), the orchestrator and the module-status model (2C.4).
- The historical comparison engine (`server/src/scanner/analysis/history.ts`).
- The Phase 2D.1 pipeline (`server/src/ai/analysis-pipeline.ts`, `evidence-context.ts`,
  `adapters.ts`, `prompts.ts`, `service.ts`) and the Phase 2D.2 situation engine
  (`server/src/ai/case-guidance.ts`).
- The API conventions (`server/src/routes/scanner.ts`, `server/src/app.ts`,
  `server/src/errors.ts`) and the existing risk report (`analysis/report.ts`).
- The frontend evidence components and the typed client (`src/lib/scanner-api.ts`).

## 2. Files created or modified

**Created**
- `server/src/scanner/analysis/investigation-report.ts` — the versioned,
  runtime-validated report schema and the deterministic report builder.
- `server/src/scanner/analysis/investigation-report-markdown.ts` — the
  deterministic Markdown renderer with escaping.
- `server/tests/investigation-report.test.ts` — 22 tests mapped to the
  specification's testing requirements.
- `src/components/evidence/investigation-report.tsx` — the report panel.
- `src/components/evidence/investigation-report.test.tsx` — 6 component tests.
- `docs/phase-2d3-investigation-report-report.md` (this file).

**Modified**
- `server/src/scanner/contracts.ts` — unchanged; the report keeps its own schema
  so the scanner contracts are not widened.
- `server/src/scanner/persistence.ts` / `ports.ts` — additive
  `scan_investigation_reports` table (+ index) and `saveInvestigationReport` /
  `getInvestigationReport`.
- `server/src/routes/scanner.ts` — `GET /api/scanner/scans/:scanId/investigation?format=json|markdown`.
- `src/lib/scanner-api.ts` — `InvestigationReport` type, `getInvestigationReport`,
  `getInvestigationReportMarkdown`.
- `src/data.ts` — report copy.
- `src/components/evidence/evidence-view.tsx` — the report panel is rendered
  above the history panel.
- Test fixtures in `src/components/evidence/evidence-view.test.tsx` and
  `src/components/console/console-view.test.tsx`.

## 3. Report schema and version

`investigationReportSchema` (zod, `reportSchemaVersion = 1`) with the ten
required sections:

| Section | Content |
|---|---|
| A metadata | report id, scan id, schema version, created at, scan start/complete, report status, scan status |
| B executive summary | deterministic summary sentence, completeness (`COMPLETE/PARTIAL/INCOMPLETE/UNAVAILABLE`), major limitations, AI availability, finding count |
| C scan coverage | modules attempted/completed/partial/skipped/unavailable/failed/cancelled, unavailable sources, AI-omitted categories and count |
| D deterministic findings | id, category, rule, severity, classification, title, summary, evidence references, alternatives, limitations |
| E integrity analysis | baseline availability/status/reference count, matches, mismatches, unverified, inconclusive, conflicts, limitations |
| F historical changes | previous scan id and timestamp, comparison status, changes with previous/current evidence ids, changes not evaluated, scope differences, missing historical evidence |
| G AI interpretations | analysis id, type, status, provider, model, prompt version, summary, evidence ids, observations, alternatives, uncertainties, next steps, `advisory: true` |
| H unresolved questions | missing evidence, inaccessible sources, incomplete collection, unavailable references, conflicts |
| I methodology | collection methods, detection coverage, unsupported checks, evidence-selection limits, AI provider/model/prompt version (no secrets) |
| J final summary | what is established, what remains uncertain, what to investigate next |

## 4. Evidence-traceability approach

- The builder is **read-only**: it reads persisted evidence, module status,
  findings, baseline state, assessments, the history comparison and the stored
  AI analyses. It never writes to the scanner tables.
- Every finding in the report carries the real evidence references from the
  persisted finding; every historical change carries the real previous/current
  evidence IDs; every AI section carries the evidence IDs that were actually
  sent to the model.
- No identifier is invented: identifiers come from the database.
- A statement that cannot be supported is omitted or marked unknown — the
  report says "no previous completed scan is available" rather than implying
  an unchanged system.

## 5. AI reporting behaviour

- The report is **deterministic first**: sections A–F, H, I and J are computed
  from persisted state only.
- The AI contribution is section G, which is composed from the *already
  validated* Phase 2D.1/2D.2 analyses stored for the scan. Those analyses were
  contract-validated, their invented references were removed and they are
  explicitly `advisory: true`.
- **Report generation never calls the provider.** A missing, failed or absent
  AI analysis simply leaves section G empty and the report says
  "No AI analysis is available for this scan" — the deterministic report is
  never destroyed by a provider problem.
- The AI cannot overwrite the scan status, the module status, the evidence, the
  findings, the baseline trust status or the historical comparison: none of
  those are writable through the report path.

## 6. Historical comparison integration

The report reuses the 2C.3 comparison record as-is: previous scan id and
completion time, the comparison status (`NO_HISTORY`, `COMPLETE`, `PARTIAL`,
`INCOMPLETE`, `INCOMPATIBLE`), the individual changes with their previous and
current evidence IDs and their alternative explanations, plus the limitations
that say which changes could **not** be evaluated (for example the startup
task cap) and which historical evidence is missing. Incompatible scans are
reported as `INCOMPATIBLE` and produce no changes; a first scan is reported as
`NO_HISTORY` and is never presented as a suspicious change event.

## 7. Export formats implemented

- **JSON** — the validated report object itself (`?format=json`), which
  round-trips through the schema.
- **Markdown** — a deterministic renderer (`?format=markdown`) with
  `text/markdown; charset=utf-8` and a download disposition.
- **PDF** — deliberately **not** implemented: it would add a dependency and
  the specification only asks for it when it can be done reliably. The
  endpoint answers `400 VALIDATION_ERROR` for an unsupported format.
- The renderer escapes `\`, `` ` ``, `*`, `_`, `[`, `]`, `<`, `>`, `|` and
  newlines, so collected metadata can never become active markup. No API key,
  provider secret or unrelated personal data is included.

## 8. API and database changes

- `GET /api/scanner/scans/:scanId/investigation?format=json|markdown`
  → the report, generated from persisted state and stored in the same call.
  Unknown scan → `404 SCAN_NOT_FOUND`; unsupported format → `400`.
- New additive table `scan_investigation_reports` (`report_id` primary key,
  `scan_id` FK, schema version, status, payload, created at) plus
  `idx_scan_investigation_reports_scan`. The report id is
  `report:<scanId>:v<schema>`, so a repeated generation request updates the
  same row instead of creating a duplicate; previous report versions of other
  schema versions are preserved.
- The stored payload is the validated report; raw evidence is not copied into
  the report record.

## 9. Frontend changes

`src/components/evidence/investigation-report.tsx` (rendered in the evidence
browser): the report id, schema version, timestamp and status, the executive
summary, and collapsible sections for coverage, deterministic findings,
integrity, history, AI interpretations (advisory), unresolved questions,
methodology and the final summary. Two export buttons download the JSON and
the Markdown from the backend. Loading, failure and retry states are explicit
and no report is shown before the backend returns real data.

## 10. Exact automated test results

- `server/tests/investigation-report.test.ts`: **22 / 22 passed** — report from
  a completed scan, partial scan, failed scan, cancelled scan, no emulator, no
  verified baseline, trusted-baseline mismatch, incomplete evidence, no
  history, compatible comparison with both evidence ids, incompatible scope,
  AI unavailable, stored AI analysis, deterministic facts unchanged, schema
  validation, JSON round-trip, Markdown escaping, no secret material,
  persistence across restart, duplicate prevention, API errors and unsupported
  format.
- Full server suite: **458 / 458 passed** (436 after 2D.2 + 22 new).
- Frontend suite: **109 / 109 passed** (103 + 6 new panel tests).
- Server and frontend typechecks: clean.
- Production build: successful — JS 659.14 kB (195.52 kB gzip), CSS 105.18 kB
  (17.76 kB gzip); pre-existing chunk-size advisory only.

## 11. Regression test results

The 458-test server run contains every Phase 2A, 2B, 2C.1–2C.4, 2D.1 and 2D.2
suite unchanged; no pre-existing test was weakened or skipped. The frontend
suite keeps all previous console, evidence, docs and client tests.

## 12. Typecheck and production build results

- `server`: `tsc --noEmit` → clean. Root: `tsc --noEmit` → clean.
- Root: `tsc --noEmit && vite build` → success (stats above).

## 13. Actual AI provider test results

No new provider request was made for this phase **by design** — report
generation is deterministic and reuses the validated analyses that were
already produced by the live provider in Phase 2D.1/2D.2 (analyses
`analysis-scan-mvgj19j3-701b52-06de8a8b58e4` and
`analysis-scan-mvgj19j3-701b52-3458258ddd1e`). The real report of the real
scan was generated against the live backend and contains both of them in
section G, marked advisory.

Real run (backend on the local database, scan `scan-mvgj19j3-701b52`):

- `GET /api/scanner/scans/scan-mvgj19j3-701b52/investigation?format=json`
  → 759 ms, report `report:scan-mvgj19j3-701b52:v1`, status `PARTIAL`,
  scan status `COMPLETED_WITH_WARNINGS`.
- Summary: "The scan completed with no deterministic findings. 4 of 7 recorded
  modules completed successfully. This is not proof that the system is clean:
  18 limitation(s) were recorded."
- Coverage: completed `process-inventory`, `emulator-discovery`,
  `emulator-file-integrity`, `security-posture`; partial `startup-persistence`,
  `historical-comparison`; skipped `baseline-comparison`.
- Integrity: no baseline, 0 matches, 0 mismatches.
- History: previous scan `scan-mvgh8te4-b51963`, status `PARTIAL`, 3 changes.
- AI: 2 advisory interpretations from the live provider; 13 unresolved
  questions; 2 established statements; 6 next steps.
- Markdown export: 9,998 characters, correctly escaped, and a scan for
  `sk-…`, `api key` and `Bearer` found nothing.

## 14. Known limitations

1. The report is a snapshot of the persisted state at request time; it does not
   re-run anything.
2. The report contains no free-form narrative from the provider — the AI
   contribution is the validated analysis content of Phase 2D.1/2D.2. This
   keeps report generation independent of the provider; a dedicated narrative
   generation would be additional scope.
3. Markdown and JSON are implemented; PDF is not.
4. The report size is bounded by the number of findings, changes and analyses
   (500 changes, 20 analyses) rather than by a separate byte cap.
5. The evidence-selection limits of the AI analysis apply to section G only;
   the deterministic sections always cover the full persisted state.

## 15. Confirmation that deterministic facts cannot be overwritten

- The builder only reads; it has no write path to `scan_findings`,
  `scan_process_evidence`, the module status, the baseline state or the history
  comparison.
- The only write is the report's own row, keyed by report id.
- A regression test compares the finding rows before and after report
  generation and asserts they are identical.

## 16. Status

**READY for Phase 2D.4.** The report is generated from actual persisted scan
data, facts and AI interpretations stay separate, claims carry real evidence
references, incomplete coverage is represented honestly, historical
comparisons respect scope compatibility, an AI failure cannot prevent the
deterministic report, and both export formats are safe and correctly escaped.
