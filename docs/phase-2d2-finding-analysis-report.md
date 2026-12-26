# Phase 2D.2 — Intelligent Finding Analysis & Evidence Reasoning

Date: 2026-10-20
Status: **READY for Phase 2D.3**

---

## 1. Files inspected

- The Phase 2D.1 pipeline: `server/src/ai/analysis-pipeline.ts`, `evidence-context.ts`, `analysis-contract.ts`, `adapters.ts`, `prompts.ts`, `service.ts`, `rate-limit.ts`, `url-guard.ts`.
- The deterministic evidence stores and finding generation: `server/src/scanner/analysis/rules.ts`, `analysis/integrity.ts`, `analysis/history.ts`, `analysis/report.ts`, `persistence.ts`, `contracts.ts`, `orchestrator.ts`.
- The API conventions: `server/src/routes/scanner.ts`, `server/src/app.ts`, `server/src/errors.ts`.
- The frontend evidence and findings components: `src/components/evidence/*`, `src/components/console/findings-list.tsx`, `src/lib/scanner-api.ts`, `src/data.ts`.

Phase 2D.1 was verified to pass persisted scanner evidence into the provider —
the live run in §11 analysed the real persisted scan, not a fixture.

## 2. Files created or modified

**Created**
- `server/src/ai/case-guidance.ts` — deterministic situation detection (spec cases A–I) and the trusted guidance text.
- `server/prompts/finding-analysis.md` — versioned prompt (id `finding-analysis`, version 1).
- `server/tests/ai-finding-analysis.test.ts` — 21 tests, one per specification requirement.
- `src/components/evidence/ai-interpretation.tsx` — the AI interpretation panel.
- `src/components/evidence/ai-interpretation.test.tsx` — 8 component tests.

**Modified**
- `server/src/ai/analysis-contract.ts` — `aiFindingAnalysisResultSchema`, `aiAnalysisStatementSchema`, `aiNextStepSchema`, `aiDisagreementSchema`, `AI_INTERPRETATION_CERTAINTY`, `AI_ANALYSIS_STATEMENT_KINDS`, the `finding-analysis` analysis type and the optional `guidance` field on the request.
- `server/src/ai/evidence-context.ts` — `buildFindingAnalysisRequest` (reuses the 2D.1 selection layer and adds the trusted guidance).
- `server/src/ai/analysis-pipeline.ts` — the `finding-analysis` branch (its own prompt and contract) and `enforceFindingAnalysisReferences`.
- `server/src/routes/scanner.ts` — the `finding-analysis` analysis type is accepted by the request validator.
- `src/lib/scanner-api.ts` — analysis types, `getAnalyses`, `runAnalysis`.
- `src/data.ts` — AI interpretation copy.
- `src/components/evidence/evidence-view.tsx` — the AI panel is rendered above the history panel.
- `src/components/evidence/evidence-view.test.tsx`, `src/components/console/console-view.test.tsx` — client fixtures.

## 3. Evidence analysis pipeline reused

No second AI architecture was created. The 2D.1 selection layer produced the
evidence, the 2D.1 redactor and caps applied, the 2D.1 provider transport
(`sendProviderChat`), retry/rate-limit handling, URL guard, configuration
service and prompt loader were reused unchanged. The only additions are the
case-guidance block (trusted instruction, never evidence) and the richer
response contract.

## 4. Response schema and validation

`aiFindingAnalysisResultSchema` (runtime-validated with zod):

- `advisory: true` (literal) · `summary` · `interpretationCertainty`
  (`LOW|MODERATE|HIGH|INSUFFICIENT_EVIDENCE`)
- `statements[]`: `{ kind: FACT|CLASSIFICATION|INTERPRETATION|QUESTION, statement, evidenceIds[], findingId?, generalAdvice? }`
- `possibleExplanations[]` · `alternativeLegitimateExplanations[]` · `uncertainties[]` · `missingInformation[]`
- `evidenceIds[]` · `findingIds[]`
- `nextSteps[]`: `{ action, resolves }` — read-only advice that names the uncertainty it addresses
- `coverageLimitations[]` · `disagreements[]`: `{ findingId, aiStatement }`

Validation after the model replies:
- the reply must be JSON (fence/preamble tolerated; a truncated reply keeps only its complete prefix and says so);
- every evidence ID that was not supplied is removed and counted as an uncertainty;
- every finding ID that is not a persisted finding is removed;
- a disagreement about an unknown finding is dropped and reported;
- a malformed reply is rejected with `INVALID_AI_RESPONSE` and stored as a failed analysis.

## 5. Analysis rules implemented

`detectAnalysisCases` derives the situation from persisted state only, and the
matching trusted guidance is sent with the evidence:

| Case | Detection | Guidance |
|---|---|---|
| A hash mismatch vs verified baseline | a finding whose rule id contains `mismatch` | explain the difference and the plausible causes; never conclude cheating |
| B no verified baseline | no baseline state / no verified reference / no mismatch finding | the hashes cannot establish a difference from a known-good build |
| C unsigned file | an unsigned/invalid-signature finding or file evidence | explain what was collected; unsigned ≠ malicious |
| D Defender exclusion | a `DEFENDER_EXCLUSION` observation | explain the exclusion; it is configuration, not intent |
| E startup entry | collected startup entries | normal Windows configuration, not malicious by itself |
| F historical change | persisted history changes | identify the change; no attribution and no "maliciously modified" claim |
| G incomplete scan | a module that is PARTIAL / SKIPPED / UNAVAILABLE / FAILED | name the incomplete checks; a partial scan never proves a clean system |
| H no findings | zero persisted findings | explain the real coverage and the availability of baselines/rules; zero findings ≠ no cheating |
| I conflicting evidence | a conflict finding | preserve the conflict; do not pick a preferred result without justification |

## 6. API and database changes

- No new route and no new table: the 2D.1 endpoints and the `scan_ai_analyses`
  table are reused; the analysis type distinguishes the record.
- `POST /api/scanner/scans/:scanId/analysis` now also accepts
  `analysisType: "finding-analysis"`.
- Deterministic findings are never rewritten: the analysis is stored in its own
  table, and a test asserts that the finding rows and the job row are byte-for-byte
  unchanged after an analysis that reports a disagreement.

## 7. Frontend changes

`src/components/evidence/ai-interpretation.tsx` (rendered in the evidence
browser above the history panel):

- a header that labels the content as **AI interpretation** and a "Run AI
  analysis" button that calls the backend;
- statements grouped by kind with their own labels — *Verified scanner fact*,
  *Deterministic classification*, *AI interpretation*, *Unresolved question* —
  plus the cited evidence IDs and a "general advice" marker;
- separate sections for possible explanations, alternative legitimate
  explanations, uncertainties and missing information, and coverage
  limitations;
- recommended next checks with the uncertainty each one resolves;
- a "flagged for review" block for disagreements (the deterministic finding
  stays visible);
- a provider footer (provider, model, prompt version, timestamp) and an
  explicit **Advisory only** label;
- honest failure states: a failed analysis shows its error code and message
  and is never rendered as a result; an unavailable response is never shown as
  a successful analysis; nothing is hardcoded.

## 8. Exact automated test results

- `server/tests/ai-finding-analysis.test.ts`: **21 / 21 passed** — one test per
  requirement: valid analysis, hash-mismatch alternatives, missing baseline,
  unsigned file, Defender exclusion, startup entry, historical change,
  incomplete scan, zero findings with coverage, conflicting evidence, invalid
  evidence/finding ids, malformed response, prompt-injection text,
  excessive model output, HTTP 429 + Retry-After, provider timeout,
  model-not-found, persistence across restart, duplicate prevention and
  "deterministic findings remain unchanged".
- Full server suite: **436 / 436 passed** (415 after 2D.1 + 21 new).
- Frontend suite: **103 / 103 passed** (95 + 8 new panel tests).
- Server and frontend typechecks: clean.
- Production build: successful — JS 647.24 kB (193.67 kB gzip), CSS 104.99 kB
  (17.74 kB gzip); pre-existing chunk-size advisory only.

## 9. Regression test results

The 436-test server run contains every Phase 2A, 2B, 2C.1, 2C.2, 2C.3, 2C.4
and 2D.1 suite unchanged; no pre-existing test was weakened or skipped. The
frontend suite likewise keeps all previous console, evidence, docs and client
tests.

## 10. Typecheck and production build results

- `server`: `tsc --noEmit` → clean. Root: `tsc --noEmit` → clean.
- Root: `tsc --noEmit && vite build` → success (stats above).

## 11. Actual AI provider test results (real provider, real scan)

- Scan: **`scan-mvgj19j3-701b52`** (real Windows scan, 214 processes, 108
  startup entries, 26 security observations, 2 emulator installations, 0
  findings, PARTIAL modules) from the real local database.
- Provider: the configured provider/model (`custom` / `qwen/qwen3.8-27b`) with
  the stored key; the key was never displayed, logged or sent in the payload.
- Result: **COMPLETED** in 4.3 s, analysis id
  `analysis-scan-mvgj19j3-701b52-3458258ddd1e`, prompt version 1, **51
  evidence IDs**, interpretation certainty **INSUFFICIENT_EVIDENCE**.
- The answer kept the four categories apart: two *facts* (two emulator
  installations with version-mismatch classification; sixteen Defender
  exclusion paths), one *classification* restatement, one *interpretation*
  ("exclusions for game directories are common for performance but do not
  prove tampering") and one *question* (why the install paths were not
  confirmed), every one of them citing real evidence IDs.
- It reported the honest limits: no verified baseline, file integrity skipped
  for missing paths, 310 omitted records, unknown intent behind the
  exclusions, and next steps that are read-only advice only. It produced **no
  cheating verdict** and no attribution of the version mismatches.
- The 2D.1 live run earlier in the same session produced the equivalent
  advisory evidence summary; both used the same pipeline and the same real
  scan.

## 12. Known limitations

1. **Interpretation certainty is a judgement, not a measurement.** The scale is
   documented and separate from severity, but it is the model's own assessment
   within the guidance — it never changes a deterministic severity.
2. **The case engine is rule-based and conservative.** It detects the
   situations it can prove from persisted state; a situation it does not
   recognise simply produces no extra guidance (the model still receives the
   full evidence and the base prompt).
3. **Evidence budget.** The analysis sees at most 80 records / 9,000
   characters, and the omission is always reported — a large scan is analysed
   from a subset, never from everything.
4. **Provider limits still apply** (413 for oversized payloads, 429 with
   Retry-After). Both are handled and stored honestly.
5. **No investigation-report export yet** — that is Phase 2D.3.

## 13. Confirmation that deterministic findings remain unchanged

- The AI pipeline never writes to `scan_findings`, never edits a finding and
  never changes the job's finding count.
- The response contract has no field for a classification, a severity or a
  verdict.
- A disagreement is *reported*, not applied: the deterministic row and the AI
  statement are stored separately and shown side by side.
- The regression test compares the finding rows before and after an analysis
  that reports a disagreement and asserts they are identical.

## 14. Status

**READY for Phase 2D.3.** The analysis runs over real persisted scanner
evidence, every evidence-specific claim cites a valid evidence ID, the four
categories stay separate, uncertainty and alternative explanations are
represented, missing baselines and incomplete scans are stated honestly, the
AI cannot change a deterministic classification, provider failures never break
the scanner, and the live provider produced a correctly bounded advisory
analysis of this machine's real scan.
