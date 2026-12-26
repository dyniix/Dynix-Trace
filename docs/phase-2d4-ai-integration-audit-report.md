# Phase 2D.4 — Complete AI Integration, Security & Regression Audit

Date: 2026-10-20
Branch: `main` · Commit: `87c441d` (working tree has the uncommitted 2A→2D.4 work)
Status: **READY**

---

## A. Overall status

**READY.** The full chain — Windows scanner → collected evidence → validated
normalization → deterministic findings → bounded evidence selection → AI
analysis → validated interpretation → investigation report → SQLite → frontend —
runs end to end, every stage has explicit contracts, and the AI is never a
prerequisite for deterministic work. Five real defects were found during this
audit and fixed (section D). No critical security issue remains.

## B. Repository state

- Repository root: `dynix-trace`
- Branch: `main`, commit `87c441d`; all Phase 2A→2D.4 work is **uncommitted**
  and preserved (93 changed/untracked paths, no reset, no force operation).
- Backend entry: `server/src/index.ts`; frontend entry: `src/App.tsx`.
- Database: `server/.data/dynix-trace.sqlite` (preserved, never reset).
- Configuration: `server/.data/ai-config.json` — provider `custom`, base URL
  `https://api.groq.com/openai/v1`, model `qwen/qwen3.8-27b`. **Unchanged**
  (SHA-256 `6AC685A5…305B` before and after this phase).
- Dev ports: backend `3001` (default `127.0.0.1`), verification instance
  `3002`; frontend dev server `5175`.

## C. Integration map

| Stage | Implementation | Status |
|---|---|---|
| Windows process inventory | `server/src/scanner/windows/collector.ts`, `executable.ts` | IMPLEMENTED + INTEGRATED + VERIFIED (real) |
| Emulator discovery | `server/src/scanner/windows/emulator-discovery.ts` | IMPLEMENTED + INTEGRATED + VERIFIED (real) |
| Emulator file integrity | `server/src/scanner/windows/emulator-files.ts` | IMPLEMENTED + INTEGRATED (no confirmed path on this machine → PARTIAL) |
| Trusted baseline comparison | `server/src/scanner/baseline.ts`, `analysis/integrity.ts` | IMPLEMENTED + INTEGRATED (no verified vendor baseline exists → SKIPPED) |
| Windows security posture | `server/src/scanner/windows/security-posture.ts` | IMPLEMENTED + INTEGRATED + VERIFIED (real) |
| Startup / persistence | `server/src/scanner/windows/startup.ts` | IMPLEMENTED + INTEGRATED + VERIFIED (real) |
| Historical comparison | `server/src/scanner/analysis/history.ts` | IMPLEMENTED + INTEGRATED + VERIFIED (real) |
| Module status / coverage | `server/src/scanner/analysis/../contracts.ts` (2C.4) | IMPLEMENTED + INTEGRATED + VERIFIED |
| Deterministic findings / risk | `analysis/rules.ts`, `analysis/risk.ts` | IMPLEMENTED + INTEGRATED + VERIFIED |
| Provider configuration | `server/src/ai/service.ts` | IMPLEMENTED + VERIFIED (live) |
| Groq-compatible adapter | `server/src/ai/adapters.ts` | IMPLEMENTED + VERIFIED (live) |
| Prompt loading / versioning | `server/src/ai/prompts.ts` + `prompts/*.md` | IMPLEMENTED + VERIFIED (3 versioned prompts) |
| Evidence selection / privacy | `server/src/ai/evidence-context.ts` | IMPLEMENTED + VERIFIED |
| AI finding analysis | `server/src/ai/analysis-pipeline.ts`, `case-guidance.ts` | IMPLEMENTED + VERIFIED (live) |
| Investigation report | `server/src/scanner/analysis/investigation-report.ts` | IMPLEMENTED + VERIFIED (live) |
| Frontend AI + report views | `src/components/evidence/ai-interpretation.tsx`, `investigation-report.tsx` | IMPLEMENTED + VERIFIED (component tests) |
| SQLite persistence / migrations | `server/src/scanner/persistence.ts` | IMPLEMENTED + VERIFIED (restart) |
| Placeholders / mocks in production paths | — | **NONE** (all mocked collectors are test-only) |

## D. Bugs discovered and fixed in this phase

1. **A malformed model reply was not recorded.** The analysis failed with
   `INVALID_AI_RESPONSE` but no analysis row was written, so the history hid
   the attempt. Fixed: the failure is now persisted as a `FAILED` analysis with
   `errorCode` before the error is re-thrown.
2. **The report could reference evidence that does not exist.** A stale AI
   analysis could keep an evidence id that is no longer in the scan. Fixed:
   the report filters AI and current-change evidence ids against the ids that
   actually exist in the persisted stores.
3. **Exported reports kept personal path segments and credential-shaped
   arguments.** Fixed: `redactReportText` now replaces `C:\Users\<name>` with
   `%USERPROFILE%\...` and redacts `--token=`-style arguments before the
   report is stored, rendered or exported.
4. **A running AI analysis could not be cancelled.** Fixed: the provider
   transport accepts an `AbortSignal`, the retry wait is cancellable, the
   pipeline stores an `AbortController` per in-flight analysis and a new route
   `POST /api/scanner/scans/:scanId/analysis/cancel` cancels it; the
   cancellation is stored as a `FAILED` analysis with `ANALYSIS_CANCELLED`.
5. **A locked database could fail a write immediately.** Fixed: write
   transactions now use `BEGIN IMMEDIATE` and the connection sets a bounded
   `PRAGMA busy_timeout = 2000`, so a concurrent writer waits briefly instead
   of failing mid-transaction.

## E. AI provider and model test results

- Stored configuration (read, never printed): `custom` / Groq,
  `qwen/qwen3.8-27b`.
- Live connection test (`POST /api/ai/config/test`): **ok**, live reply "OK",
  371 ms, 1 attempt, 0 wait.
- Live finding analysis on the real scan `scan-mvgpippi-6d38b8`:
  **COMPLETED** in 3.96 s, 52 evidence ids, certainty `INSUFFICIENT_EVIDENCE`,
  advisory, no cheating verdict, no attribution.
- Live evidence summary on `scan-mvgj19j3-701b52`: **COMPLETED** in 3.7 s,
  51 evidence ids, 310 records reported as omitted.
- Mocked error paths (23 BDD scenarios): timeout, malformed reply, 401, 403,
  429 with and without `Retry-After`, daily quota, transient network failure,
  model-not-found, duplicate prevention, cancellation, prompt injection,
  evidence-id validation, secret redaction.

## F. 429 / rate-limit behaviour verified

| Situation | Verified behaviour |
|---|---|
| 429 with `Retry-After` | The wait is honoured and the request is retried within the configured budget. |
| 429 without `Retry-After` | The conservative bounded backoff is used. |
| Daily quota exhaustion | Classified as `QUOTA_EXHAUSTED`; the retry budget is not spent. |
| HTTP 500 / 4xx | **Not** retried (only transient network failures are). |
| 401 / 403 | Not retried; `INVALID_CREDENTIALS` / `INSUFFICIENT_PERMISSIONS`. |
| Maximum retries | Enforced (`maxRetries`, default 0, cap 5). |
| Total waiting time | Bounded by `MAX_RATE_LIMIT_WAIT_MS` (60 s). |
| Cancellation | The retry wait and the provider request are both abortable. |
| Scanner availability | An AI rate limit never blocks the deterministic scan or the report. |

## G. Security findings

| Severity | Finding | Status |
|---|---|---|
| Critical | none | — |
| High | none | — |
| Medium | Exported reports contained personal profile segments and credential-shaped arguments | **Fixed** (redaction) |
| Medium | A report could show an evidence id that no longer exists | **Fixed** (validation) |
| Medium | A malformed AI reply left no audit trail | **Fixed** (persisted failure) |
| Low | No cancellation path for a long AI request | **Fixed** (abort + route) |
| Low | Locked-database writes could fail immediately | **Fixed** (`BEGIN IMMEDIATE` + busy timeout) |
| Info | Only a `custom`/Groq provider is configured; the code supports six providers | accepted, documented |
| Info | The fake string `sk-abcdefghijklmnop` exists in a redaction **test fixture** | accepted (not a credential) |

Verified clean: no API key in the frontend bundle (0 occurrences of
`apiKey`, the real key absent), no database or config file in `dist/`, backend
binds `127.0.0.1` by default, CORS limited to the dev origins, every admin
route loopback-guarded, all SQL parameterised, all provider URLs SSRF-guarded
(scheme, host resolution, private/link-local/metadata ranges), all collected
strings redacted/escaped before export, and the scanner remains read-only.

## H. Database persistence and restart

- Real restart verification: the backend was stopped and restarted on the same
  database; the scan, the AI analysis, the historical comparison and the
  investigation report were all retrievable unchanged
  (`report:scan-mvgpippi-6d38b8:v1`, 1 AI interpretation, 1 historical change).
- Temporary-database tests: 490-test server suite (temporary directories),
  plus a dedicated restart test for scans, analyses and reports.
- No destructive operation was run against the real database.

## I–K. Test, typecheck and build results

- Server: **490 / 490 passed** (`npm test` in `server/`), 0 failed.
- Frontend: **109 / 109 passed** (`npx vitest run`), 7 test files.
- Server typecheck: clean. Root typecheck: clean.
- Production build: succeeded — JS **659.14 kB** (195.52 kB gzip), CSS
  **105.18 kB** (17.76 kB gzip); the pre-existing chunk-size advisory is the
  only warning.

## L. Actual Windows integration results

Real scan `scan-mvgpippi-6d38b8` on this PC (read-only, nothing modified):

- `COMPLETED_WITH_WARNINGS`, **226 processes**, **0 findings**, **175.8 s**.
- Module timings: process inventory **157.3 s** (226 records), security posture
  **8.1 s** (26 observations, 3 sources), startup/persistence **5.5 s**
  (108 entries, 9 sources, `PARTIAL`), emulator discovery **2.3 s** (2
  installations), historical comparison **39 ms** (1 change), emulator file
  integrity **7 ms** (`PARTIAL`, 0 files — no confirmed install path), baseline
  comparison **SKIPPED** (no file evidence).
- Report generated in **32 ms** (`PARTIAL`, previous scan
  `scan-mvgj19j3-701b52`, 1 change, 19 limitations, 5 unresolved questions).
- Real AI analysis: **3.96 s**, 52 evidence ids, advisory.

## M. Performance measurements

- Total real scan: 175.8 s, dominated by sequential Authenticode + SHA-256
  metadata collection (157.3 s = 89 %).
- AI request: 3.96 s (live provider round trip).
- Report generation: 32 ms.
- AI payload: bounded to 80 records / 9,000 characters (52 records used).
- Evidence rows: 226 processes + 108 startup entries + 26 security
  observations + 2 installations.
- No unbounded loops, no unbounded queue, no duplicate hashing, no duplicate
  AI calls (duplicate requests are refused with `ANALYSIS_IN_PROGRESS`).

## N. Known limitations

1. Sequential executable metadata collection is the dominant scan cost
   (≈ 157 s). It is correct and bounded, but slow.
2. No verified vendor baseline exists, so file-integrity comparison stays
   informational and the baseline module is `SKIPPED`.
3. The AI sees a bounded subset (≤ 80 records); the omission is always
   reported, and the model may be cut off at the token limit (the completed
   prefix is kept and the truncation is stated).
4. Provider rate limits are real (HTTP 413 for oversized payloads, HTTP 429
   with `Retry-After`); they are handled and stored honestly.
5. `emulator-file-integrity` cannot inspect files on this machine because no
   installation has a confirmed path.

## O. Tests not run and the reason

- **Browser E2E (Playwright/Cypress):** not executed — the project has no
  browser-E2E harness, and adding one is outside this phase. The frontend is
  covered by 109 component/integration tests with Testing Library.
- **Load/performance benchmarking:** not executed — no benchmark harness
  exists; the numbers above are single real measurements.
- **Multi-process database contention:** partially covered — the busy timeout
  is asserted, but a true multi-process write race is not benchmarked.

## P. Remaining blockers

None.

## Q. Are deterministic findings independent of AI analysis?

**Yes.** The AI pipeline never writes to `scan_findings`, never edits a
finding, and never changes the job's finding count. The response contract has
no field for a classification, severity or verdict. A disagreement is
*reported* beside the deterministic result, never applied. Regression tests
compare the finding rows before and after an analysis and assert they are
identical, and the report builder is read-only.

## R. Were secrets found in the frontend build output?

**No.** The production bundle contains zero occurrences of `apiKey`, the
stored key is absent from `dist/`, and no database or configuration file is
bundled.

## S. Recommendation for the next phase

Proceed to Phase 2E (architecture audit, end-to-end integration, hardening and
release readiness) with the current implementation: the AI chain is
integrated, bounded and isolated, and the remaining work is verification and
documentation rather than new features.
