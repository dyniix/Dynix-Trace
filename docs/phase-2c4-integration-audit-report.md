# Phase 2C.4 — Advanced Detection Integration & Regression Audit

Date: 2026-10-20
Status: **READY for Phase 2D** (with the documented limitations below)

---

## 1. Initial repository gap report

Full audit: [`docs/phase-2c4-gap-report.md`](./phase-2c4-gap-report.md). Summary of what the audit
actually found by reading the code and tests (not the earlier phase reports):

| Area | Finding |
|---|---|
| Module integration | All 2A/2B/2C modules exist and run inside the single `ScanJob` lifecycle. No competing scanner architecture. |
| Module status model | **Missing.** Only a coarse 7-stage `progress` index and a warning list existed. |
| Per-module timing | **Missing.** No module durations were measured anywhere. |
| Module status API | **Missing.** No route exposed per-module outcomes. |
| Frontend module status | **Missing.** The console showed stage + counts; the evidence page showed per-domain panels. Neither listed module status or unavailable checks. |
| 20-scenario e2e suite | **Missing** as a consolidated matrix (coverage existed per phase only). |
| Read-only behaviour, cancellation, restart safety, duplicate prevention, evidence honesty, AI boundaries, SQLite compatibility | Verified correct — no change required. |

## 2. Phase 2B / 2C implementation status (verified, not assumed)

| Phase | Status | Evidence |
|---|---|---|
| 2A process inventory + orchestration + risk/report | COMPLETED | Server tests, live console, restart recovery tests |
| 2B.1 emulator discovery | COMPLETED | Unit + API + real-Windows registry read |
| 2B.2 emulator file integrity | COMPLETED | Unit + API + real-Windows hashing/Authenticode |
| 2B.3 trusted baseline comparison | COMPLETED | Unit + API + workflow tests |
| 2B.4 full integration | COMPLETED | `server/tests/integration-workflow.test.ts` |
| 2C.1 security posture | COMPLETED | Unit + API + real-Windows collector test |
| 2C.2 startup/persistence | COMPLETED | Unit + API + real-Windows collector test |
| 2C.3 historical comparison | COMPLETED | `server/tests/scanner-history.test.ts` (31 tests) + two real scans |
| **2C.4 integration & regression audit** | **COMPLETED (this report)** | Module-status model, API, frontend, 20-scenario suite |

## 3. Files created or modified

**Created**
- `server/tests/scanner-modules.test.ts` — module-status contract, persistence, orchestrator, API (8 tests).
- `server/tests/phase-2c4-e2e.test.ts` — the 20 specification scenarios (20 tests).
- `src/components/ui/module-status.tsx` — shared module-status component (compact console strip + full evidence panel).
- `src/components/ui/module-status.test.tsx` — 5 component tests.
- `docs/phase-2c4-gap-report.md`, `docs/phase-2c4-integration-audit-report.md`.

**Modified**
- `server/src/scanner/contracts.ts` — `SCAN_MODULE_NAMES`, `SCAN_MODULE_STATUSES`, `scanModuleStatusSchema`, `parseScanModuleStatusContract`.
- `server/src/scanner/ports.ts` — `saveScanModuleStatus` / `listScanModuleStatuses`.
- `server/src/scanner/persistence.ts` — additive `scan_module_status` table + index, idempotent upsert, ordered reads.
- `server/src/scanner/orchestrator.ts` — module recorder (`PENDING → RUNNING → terminal`), per-module durations, skip reasons, cancellation/failure closing.
- `server/src/routes/scanner.ts` — `GET /api/scanner/scans/:scanId/modules`.
- `src/lib/scanner-api.ts` — module types + `getModules`.
- `src/data.ts` — module labels, statuses and copy.
- `src/components/console/console-view.tsx` — compact module-status strip.
- `src/components/evidence/evidence-view.tsx` — full module-status panel.
- `src/components/console/findings-list.tsx` — finding category now displayed (spec §7C).
- `src/components/console/console-view.test.tsx`, `src/components/evidence/evidence-view.test.tsx` — `getModules` fixtures.
- `README.md`, `server/README.md`, `docs/MASTER-WORKFLOW-RESUME-STATE.md`.

## 4. Unified scan workflow

One lifecycle, one queue, one persistence path. Order and module status:

1. `process-inventory` — process table + per-executable Authenticode/SHA-256 (deduped by path).
2. `emulator-discovery` — read-only uninstall registry + known install locations.
3. `emulator-file-integrity` — bounded, root-confined file inspection.
4. `baseline-comparison` — deterministic, version-aware reference comparison.
5. `startup-persistence` — read-only Run/RunOnce, Startup folders, bounded task metadata.
6. `security-posture` — read-only Defender / Security Center observations.
7. `historical-comparison` — deterministic comparison with the newest compatible completed scan.
8. Deterministic findings + evidence links, then persistence and API delivery.

Cancellation is honoured between and inside modules; each optional module is
failure-isolated; a module that never ran is recorded as *not performed*; a
cancelled or failed scan closes every unfinished module explicitly.

## 5. API and database changes

- New route: `GET /api/scanner/scans/:scanId/modules`
  → `{ modules, summary }`; `summary` counts every status; unknown scan →
  `404 SCAN_NOT_FOUND`.
- New additive table `scan_module_status` (`scan_id`, `module` primary key,
  status, timestamps, duration, observed/checked counts, skip reason, detail,
  limitations, warnings) plus `idx_scan_module_status_scan`.
  The foreign key to `scanner_jobs` means module status can never exist for a
  non-existent scan. No existing table was altered or dropped.
- Writes are idempotent upserts, so `PENDING → RUNNING → terminal` never
  duplicates a row. Reads are ordered and bounded by the number of modules (7).

## 6. Frontend changes

- Console: a compact module-status strip above the footer, one chip per module
  (status colour + label) and an explicit "Unavailable checks" line.
- Evidence page: a full Module status panel — per-module status, measured
  duration, observed/checked counts, detail, skip reason, limitations,
  warnings, and an "Unavailable checks" list.
- Findings list: the finding **category** is now shown next to severity,
  verification status and evidence references.
- All displayed values come from the backend; nothing is hardcoded and no
  result is synthesised. Failure and retry states are explicit.

## 7. Exact test results (all executed in this session)

| Suite | Command | Result |
|---|---|---|
| Server (full) | `npm test` (server) | **393 / 393 passed**, 0 failed |
| Server module suite | `node --test tests/scanner-modules.test.ts` | **8 / 8 passed** |
| Server 2C.4 e2e suite | `node --test tests/phase-2c4-e2e.test.ts` | **20 / 20 passed** |
| Frontend (full) | `npx vitest run` (root) | **95 / 95 passed**, 7 files |
| Module panel | `npx vitest run src/components/ui/module-status.test.tsx` | **5 / 5 passed** |
| Server typecheck | `npm run typecheck` (server) | clean |
| Frontend typecheck | `npm run typecheck` (root) | clean |
| Production build | `npm run build` (root) | succeeded — JS 635.27 kB (191.28 kB gzip), CSS 102.42 kB (17.46 kB gzip); pre-existing chunk-size advisory only |

The 20 specification scenarios (spec §11) are individually named in
`server/tests/phase-2c4-e2e.test.ts`:

1. complete scan with all modules succeeding · 2. no supported emulator ·
3. partially failing file inspection · 4. no verified baseline ·
5. trusted baseline match · 6. trusted baseline mismatch ·
7. Defender data unavailable · 8. startup source access denied ·
9. historical comparison unavailable on the first scan ·
10. change detected between compatible scans · 11. incompatible scan scopes ·
12. scan cancelled during collection · 13. one optional module fails ·
14. backend restart after completion · 15. history readable after restart ·
16. finding evidence links resolve to persisted evidence ·
17. AI provider unavailable without breaking scanning ·
18. duplicate scan prevention (queued, never concurrent) ·
19. incomplete scan is not shown as clean · 20. no unsupported cheating verdict.

Regression coverage for 2A, 2B, 2C.1, 2C.2 and 2C.3 is included in the
393-test server run (Phase 2A/B/C suites are part of it).

## 8. Typecheck and build results

- `server`: `tsc --noEmit` → clean.
- root: `tsc --noEmit` → clean.
- root: `tsc --noEmit && vite build` → success (stats above).

## 9. Actual Windows integration results (real machine, real collector)

Real scan `scan-mvgj19j3-701b52` on this Windows host, backend started from
the current source against the real local database:

- Job: `COMPLETED_WITH_WARNINGS`, **214 processes**, **0 findings**,
  started `10:14:53Z`, completed `10:17:23Z` → **150.8 s total**.
- Measured per-module durations (from the new module-status records):

| Module | Status | Duration | Observed | Checked |
|---|---|---|---|---|
| process-inventory | COMPLETED | **137.1 s** | 214 records | 214 |
| security-posture | COMPLETED | **6.6 s** | 26 observations | 3 sources |
| startup-persistence | PARTIAL | **4.6 s** | 108 entries | 9 sources |
| emulator-discovery | COMPLETED | **2.3 s** | 2 installations | 5 sources |
| historical-comparison | PARTIAL | **0.03 s** | 3 changes | 4 domains |
| emulator-file-integrity | PARTIAL | **0.006 s** | 0 files | 0 |
| baseline-comparison | SKIPPED | — | 0 | 0 |

  - `emulator-file-integrity` is PARTIAL with 0 files because no installation
    had a **confirmed** path, so no file could be inspected — it is not
    reported as a successful check.
  - `baseline-comparison` is SKIPPED with the explicit reason "no emulator file
    evidence exists".
  - `startup-persistence` is PARTIAL (100-action task cap and an unresolved
    command are warned, not hidden).
- Historical comparison against the previous completed scan
  `scan-mvgh8te4-b51963`: `PARTIAL`, 3 changes — one `AMBIGUOUS_MATCH`
  (three same-named scheduled-task records) and two
  `SECURITY_CONFIGURATION_CHANGED` (the antivirus signature version and
  "last updated" value). No change is presented as tampering.
- Real-Windows integration tests inside the server suite (live process
  inventory, real file hashing, real Authenticode, real registry discovery,
  real security collector, real startup collector) all passed in the 393-test
  run.

## 10. Security audit (spec §10)

| Risk | Result |
|---|---|
| Arbitrary command execution | None. All collector scripts are fixed, read-only PowerShell; collected strings are never executed. Asserted by tests (`all three fixed scripts are read-only and never launch collected data`). |
| Unsafe path handling / traversal | File inspection is root-confined; traversal, absolute, UNC, ADS and device names are rejected; reparse points and junction escapes are blocked. |
| Unbounded scanning | Bounded everywhere: 500 startup entries, 100 task actions, 200 Startup-folder items, 50 findings, 1,000 history changes, 1,000 module statuses, paged API reads. |
| Unbounded concurrency | One concurrent scan (`DEFAULT_MAX_CONCURRENT_SCANS = 1`), bounded queue, sequential file hashing with a per-path dedupe cache. |
| File / registry / task / Defender modification | None. Every collector is read-only; no collector writes settings. |
| Secret leakage | API keys stay server-side; `hasApiKey` is the only exposure; keys are never logged, echoed or returned. URL guards block loopback/private/link-local/metadata targets except the documented Ollama/local-AI exceptions. |
| Unnecessary outbound requests | The scan path makes **zero** network calls (asserted by scenario 17: `aiCalls === 0`). |
| Unvalidated API input | Every route validates query/body with zod and returns structured `VALIDATION_ERROR` / `SCAN_NOT_FOUND` errors. |
| Sensitive diagnostic logging | Scan events are bounded to 500 chars and contain no secrets; profile paths are redacted before persistence. |
| Unsafe baseline imports | Imports are schema-validated, size-bounded (2 MB) and always downgraded to untrusted. |
| AI prompt injection through collected metadata | No AI call exists in the deterministic path; the Phase 2D pipeline must treat collected strings as untrusted data (not implemented yet, tracked as 2D work). |
| SQLite corruption | Additive `CREATE TABLE IF NOT EXISTS` migrations only; writes are idempotent and transactional; the real database was preserved. |
| Frontend secret exposure | The frontend only ever receives `hasApiKey`; no provider configuration or key is bundled. |

## 11. Verified baseline availability

**No verified vendor baseline exists in this repository or in any source
inspected.** The built-in catalog ships zero entries and reports
`NO_VERIFIED_BASELINE_AVAILABLE`; the baseline module is therefore
`SKIPPED`/`UNAVAILABLE` on this machine and every file comparison stays
informational. Test fixtures prove the match/mismatch engine works, but no
real vendor hash has been invented.

## 12. AI integration status

The AI service is configuration + connection test + versioned prompt +
validated analysis contract only. **The deterministic scan path never calls
it** (verified by scenario 17). AI therefore cannot alter deterministic
findings, findings are written by the orchestrator alone, and no AI output is
presented as evidence. The live provider check on 2026-10-20 succeeded
(`ok: true`, reply "OK", 371 ms, 1 attempt, 0 wait) using the stored key,
which was never displayed.

## 13. Read-only confirmation

The Windows scanner remains read-only. No process is terminated, no file,
registry value, scheduled task, Defender setting or exclusion is created,
modified or deleted; no collected command, path or metadata string is ever
executed; no file outside a confirmed installation root is opened; excluded
paths are read as configuration strings only.

## 14. Outstanding issues and incomplete modules

1. **No verified vendor baseline** — file-integrity comparison cannot produce
   a real trusted verdict on this machine. Not a code defect; a data gap.
2. **No supported BlueStacks 5.4 installation** here — 5.4-specific file and
   history behaviour stays fixture-tested; the real machine reports 5.22 and
   a decoy MSI entry, both correctly classified as `VERSION_MISMATCH`.
3. **Sequential executable metadata is the dominant scan cost** (137 s of a
   151 s scan on this machine). Bounded and correct, but slow; parallelism is
   deliberately not enabled in this phase.
4. **File inspection had nothing to inspect** in the last real scan (no
   confirmed install path), so the baseline module is skipped. This is
   reported honestly rather than simulated.
5. **Task inspection stays at its 100-action cap** on this machine, so
   startup add/remove claims are suppressed (reported as PARTIAL).
6. **Phase 2D AI pipeline is not started** — no AI analysis, investigation
   report or historical summary exists yet.

## 15. Final status

**READY for Phase 2D.**

Every implemented 2A/2B/2C module runs inside the existing scan lifecycle;
module status accurately distinguishes completed, partial, skipped, unavailable,
failed and cancelled checks; findings link to real persisted evidence;
historical comparisons use compatible completed scans; SQLite remains
compatible and additive; the frontend renders only real backend results; the
scanner is still read-only; 393 server and 95 frontend tests pass with clean
typechecks and a successful production build; and the security limitations are
documented above rather than hidden.
