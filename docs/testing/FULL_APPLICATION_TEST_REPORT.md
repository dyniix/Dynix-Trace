# DYNIX TRACE — Full Application Test Report

**Date:** 2026-10-20
**Repository:** `dynix-trace`
**Branch / commit:** `main` / `87c441d` (all Phase 2A–2E work uncommitted and preserved)
**Environment:** Windows 11 host, Node v26.2.0, npm 11.13.0, PowerShell 5.1
**Auditor scope:** independent verification of the *existing* implementation before
any new game-specific AI detection rules are designed.

---

## 1. Executive summary

The application **starts and runs**. The backend serves the API on
`127.0.0.1:3001`, the frontend dev server on `127.0.0.1:5175`, and the two
communicate with a verified CORS handshake. A **real Windows scan was executed**
on this machine and every collector returned genuine OS data: 231 processes with
OS-confirmed PIDs, paths, SHA-256 digests and Authenticode results, two emulator
installations discovered from the real registry, 26 Defender/Security Center
observations, 108 startup entries and a historical comparison with the previous
scan. Hashes and signatures were verified **independently** with
`Get-FileHash` and `Get-AuthenticodeSignature` and matched exactly.

Three real defects were found and fixed during this audit (a dev-server binding
defect, a flaky evidence-view test, and — carried over from the previous
phase — the five 2D.4/2E.3 hardening fixes already recorded in the Phase 2E
reports).

The single most important **product** finding is not a bug but a design fact:
**the game target selected in the UI has no effect on what is scanned.** The
scan request body is strictly empty, the deterministic rules are game-agnostic,
and no per-game routing exists today. DYNIX TRACE is currently a **game-agnostic
Windows integrity scanner** with a game selector in the UI. This must be
addressed by the upcoming AI detection-rules phase, and it is the correct place
to start it.

**Overall application status: WORKING — READY FOR A GAME-SPECIFIC DETECTION-RULES
PHASE**, with the caveats listed in §19 and §20.

---

## 2. Project architecture discovered

```
Browser (React 19 + Vite 8, hash router)
  │  src/lib/scanner-api.ts  (typed client, response validation, error mapping)
  │  base URL: VITE_SCANNER_API_URL or http://127.0.0.1:3001
  ▼
Fastify 5 backend (server/src/app.ts, bound to 127.0.0.1)
  ├─ /api/health
  ├─ /api/ai/{providers,config,test}          ← provider config + live connection test
  ├─ /api/scans                                ← legacy Phase-1 routes
  └─ /api/scanner/*
       POST   /scans                           ← strictly empty body, one queued job
       GET    /scans, /scans/:id, /scans/:id/cancel, /events
       GET    /scans/:id/{evidence,findings,emulators,emulator-files,integrity,
                          security,startup,history,modules,report}
       GET    /scans/:id/{analysis,investigation}
       POST   /scans/:id/analysis, /analysis/cancel
  ▼
SQLite (node:sqlite, WAL) — server/.data/dynix-trace.sqlite
  scanner_jobs, scan_process_evidence, scan_findings, scan_emulator_*,
  scan_baseline_states, scan_file_integrity_assessments, scan_security_*,
  scan_startup_*, scan_history_*, scan_module_status, scan_ai_analyses,
  scan_investigation_reports  (+ legacy scan_jobs/findings/ai_analyses)

Read-only Windows collectors (server/src/scanner/windows/*)
  processes · executable (Authenticode + SHA-256) · registry + emulator
  discovery · emulator files · security-posture (Defender) · startup
  (Run/RunOnce, Startup folders, bounded task metadata)
```

How a scan becomes evidence: `POST /scans` → orchestrator queue → per-module
collectors (each failure-isolated) → normalizers (bounded + redacted) →
deterministic rules R1–R3 + integrity engine → transactional persistence →
module status, findings, history comparison → API → evidence browser /
investigation report.

---

## 3. Feature inventory and actual implementation status

| Feature | Status | Evidence |
|---|---|---|
| Hero / target selection | IMPLEMENTED | `src/components/ui/hero.tsx`, `target-modal.tsx`; 5 game targets in `src/data.ts` |
| Console (viewer-only) | IMPLEMENTED | `console-view.tsx`, 14 component tests |
| Evidence browser | IMPLEMENTED | `evidence-view.tsx` + 6 panels, 22 component tests |
| Scan lifecycle / queue / cancel | IMPLEMENTED | live: RUNNING + QUEUED, cancel → CANCELLED |
| Process inventory | IMPLEMENTED + VERIFIED | live 231 processes, OS cross-check |
| Executable metadata (SHA-256 + Authenticode) | IMPLEMENTED + VERIFIED | live, independently verified |
| Emulator discovery | IMPLEMENTED + VERIFIED | live: 2 installations, both `VERSION_MISMATCH` |
| Emulator file integrity | IMPLEMENTED, **PARTIAL on this host** | no confirmed install path → 0 files, reported `PARTIAL` |
| Trusted baseline comparison | IMPLEMENTED, **informational only** | no verified vendor reference exists → `SKIPPED` |
| Deterministic rules R1–R3 + risk score | IMPLEMENTED | 0 findings on the real scan (correct: nothing matched) |
| Windows security posture | IMPLEMENTED + VERIFIED | 26 observations, 16 exclusions, 3 sources |
| Startup/persistence | IMPLEMENTED + VERIFIED | 108 entries, 9 sources, `PARTIAL` (task cap) |
| Historical comparison | IMPLEMENTED + VERIFIED | live `PARTIAL`, 1 change vs the previous scan |
| Module status / coverage | IMPLEMENTED + VERIFIED | 7/7 modules with durations and skip reasons |
| AI provider config + connection test | IMPLEMENTED + VERIFIED | live: ok, "OK", 371 ms |
| AI evidence selection / privacy | IMPLEMENTED + VERIFIED | 52 structured records sent, 324 explicitly omitted |
| AI finding analysis | IMPLEMENTED + VERIFIED | live: 3.96 s, advisory, no cheating verdict |
| Investigation report + export | IMPLEMENTED + VERIFIED | live 32 ms; JSON + escaped Markdown |
| **Per-game scan routing** | **NOT IMPLEMENTED** | scan body is `z.strictObject({})`; the target choice never reaches the backend |
| **Game-specific detection rules** | **NOT IMPLEMENTED** | rules are process/path based (R1–R3) plus file integrity; no per-game rules exist |
| Valorant / Minecraft desktop checks | **NOT IMPLEMENTED** | no desktop-game module; the scanner is Windows-wide |
| Browser E2E harness | NOT IMPLEMENTED | no Playwright/Cypress in the project |
| PDF export | NOT IMPLEMENTED | out of scope by design |

---

## 4. Frontend runtime results

| Check | Status | Evidence |
|---|---|---|
| Dev server starts | PASS | `npm run dev` → "VITE v8.3.3 ready in 1043 ms", `http://127.0.0.1:5175/` → HTTP 200 |
| `http://localhost:5175/` reachable | PASS (after fix) | was refused before the binding fix, now HTTP 200 |
| App HTML shell served (`<div id="root">`, module scripts) | PASS | HTTP 200, 1.4 kB shell |
| Modules compile without error | PASS | 7 entry modules fetched through Vite → all 200 (no 500 transform errors) |
| Backend URL correct | PASS | `DEFAULT_SCANNER_API_URL = http://127.0.0.1:3001`, no `VITE_` override in the environment |
| CORS preflight from the frontend origin | PASS | `OPTIONS /api/scanner/scans` → 204, `Access-Control-Allow-Origin: http://localhost:5175` |
| CORS GET with `Origin` header | PASS | 200 + `Access-Control-Allow-Origin: http://localhost:5175` |
| Backend reachable from the frontend origin | PASS | capabilities GET 200 with the frontend origin header |
| Scan start triggers a real backend request | PASS (code + API) | `startActiveScan()` → `client.startScan()` → `POST /api/scanner/scans` (verified live) |
| Loading / progress reflects backend state | PASS (component tests) | console polls `GET /scans/:id` and `GET /scans/:id/events` |
| Scan completion handled | PASS | console auto-opens `#evidence/<scanId>`; tested |
| Errors displayed clearly | PASS | offline state, poll-degraded, feed-degraded, report/analysis/history failures with retry — all tested |
| Empty results handled | PASS | "shows an honest empty state when no scans exist" |
| Findings + evidence displayed accurately | PASS | 18 evidence-view tests incl. Defender, startup, baseline, partial coverage |
| Scan history loaded from the backend | PASS | `GET /api/scanner/scans?limit=50` → picker list |
| Refresh does not corrupt scan state | PASS | `adoptRunningScan()` re-adopts the newest non-terminal scan |
| Repeated scans do not duplicate findings | PASS (live) | second POST → QUEUED, one concurrent scan; both cancelled → 0 findings each |
| Dialogs/filters work | PASS (component tests) | target modal, scan dropdown, AI config dialog |
| UI state consistent after failed requests | PASS (component tests) | per-panel failure isolation with retry |
| Loading indicators do not hang | PASS (component tests) | each panel resolves to loaded/error/empty state |
| Browser console errors / React warnings | **NOT TESTED** | no browser automation available in this project |
| Visual rendering, layout, responsiveness | **NOT TESTED** | no browser automation available |

---

## 5. Backend and API results

26 routes were discovered from source (`server/src/routes/*.ts`). Every scanner
route was exercised live against the running backend.

| Check | Status | Evidence |
|---|---|---|
| `POST /api/scanner/scans` with `{}` | PASS | 202 + scan id |
| `POST` with a `game` field | PASS (rejected) | 400 `VALIDATION_ERROR` (strict body) |
| `POST` with an unknown `gameId` | PASS (rejected) | 400 `VALIDATION_ERROR` |
| `POST` with malformed JSON | PASS (rejected) | 400 `VALIDATION_ERROR` |
| `POST` with `Content-Type: text/plain` | PASS (rejected) | 400 `VALIDATION_ERROR` ("expected object, received string") — no 500, no crash |
| `GET /scans?limit=0` / `limit=999` / `limit=abc` | PASS (rejected) | 400 `VALIDATION_ERROR` (bounded) |
| `GET /scans/:id` for an unknown scan | PASS | 404 `SCAN_NOT_FOUND` |
| Same for evidence / findings / modules / history / investigation / analysis | PASS | 404 `SCAN_NOT_FOUND` on all six |
| `GET /evidence?limit=201` | PASS (rejected) | 400 "Too big: expected number to be <=200" |
| `GET /investigation?format=pdf` | PASS (rejected) | 400 `VALIDATION_ERROR` (JSON/Markdown only) |
| `POST /analysis` with an invalid `analysisType` | PASS (rejected) | 400 `VALIDATION_ERROR` |
| `POST /analysis` for an unknown scan | PASS | 404 `SCAN_NOT_FOUND` |
| `GET /ai/config` | PASS | 200, metadata only — `hasApiKey: true`, **no key material** |
| `PUT /ai/config` with an invalid provider | PASS (rejected) | 400 |
| `PUT /ai/config` with `http://169.254.169.254/` | PASS (rejected) | 400 (SSRF guard) |
| `PUT /ai/config` with `file:///etc/passwd` | PASS (rejected) | 400 (scheme guard) |
| `POST /ai/test` with an invalid provider | PASS (rejected) | 400 |
| `DELETE /ai/config` | **NOT EXECUTED** | destructive to the user's provider configuration — deliberately skipped |
| All 9 scanner domain routes on a real scan | PASS | 200 with the expected envelopes (evidence/findings/emulators/emulator-files/integrity/security/startup/history/modules/report/investigation/events) |
| Legacy `GET /api/scans` | PASS | 200 `{scans: [...]}` |
| Concurrent/repeated requests | PASS (live) | 2× POST → 1 RUNNING + 1 QUEUED; both cancel → CANCELLED, 0 findings, 7 module rows each |
| API ↔ persisted record consistency | PASS | report.scanId/scanStatus/finding count == the stored job; report evidence ids resolve to persisted evidence |
| Stack traces / keys / internal paths in responses | PASS | every error body is `{error:{code,message,details}}`; no stack traces, no key, no absolute server path outside the collected evidence |
| Destructive stress tests | NOT EXECUTED | deliberately avoided (queue cap and bounded queries are covered by unit tests) |

**Unsupported games cannot receive findings from another game** — trivially true
today because the scan request carries no game identifier at all and every
finding is bound to its own `scanId`; findings are never written for a scan
that was not executed. This is verified by the API/persistence tests and by the
live cancellation run (0 findings for both scans).

**The UI cannot fabricate success from an HTTP 200**: the scan endpoint returns
`{scan:{scanId,status:"QUEUED"}}` and the client then polls
`GET /scans/:id` for the real status; the analysis endpoint stores the real
result and the panel renders `FAILED` analyses as failures.

---

## 6. Real Windows scanner results

Real scan executed during this audit through the documented procedure
(`node src/index.ts` → `POST /api/scanner/scans`):

| Metric | Value |
|---|---|
| Scan id | `scan-mvgqeq0r-8df2a2` |
| Status | `COMPLETED_WITH_WARNINGS` |
| Duration | 212 s wall clock (process metadata 151.9 s = 72 %) |
| Processes | 231 |
| Findings | 0 |
| Warnings | `STARTUP_TASK_LIMIT`, `STARTUP_PARSE_UNRESOLVED` |
| Modules | process `COMPLETED` 151 938 ms · security `COMPLETED` 7 039 ms · startup `PARTIAL` 4 750 ms · discovery `COMPLETED` 2 391 ms · history `PARTIAL` 13 ms · file integrity `PARTIAL` 6 ms · baseline `SKIPPED` |

---

## 7. Process collection results

| Check | Status | Evidence |
|---|---|---|
| Processes enumerated from the real OS | PASS | 231 records, 231 **unique** PIDs, no duplicates |
| Cross-check against an OS snapshot taken at scan start | PASS | 225 of 231 scanned PIDs were in the live snapshot; 6 were short-lived processes that existed during the scan; 5 snapshot PIDs had already exited before/during enumeration |
| PIDs and executable paths correct | PASS | spot-check: pid 612 `svchost.exe` → `C:\WINDOWS\system32\svchost.exe` (live `Get-Process` agrees), pid 1048 `AggregatorHost.exe`, pid 1088 `winlogon.exe` |
| Process names observed for every record | PASS | 231/231 `processName` = OBSERVED |
| Inaccessible metadata represented, not fabricated | PASS | 15 records without executable metadata: `NOT_APPLICABLE` (System Idle Process, System) and `ACCESS_DENIED` (e.g. pid 172 `Registry`) |
| Processes that exit during collection do not crash the scan | PASS | scan completed; 5 snapshot PIDs missing as expected; no `PROCESS_EXITED` crash |
| Enumeration errors never become "clean" results | PASS (code + tests) | a collector error fails the scan (`SCAN_ENGINE_FAILURE`); covered by "an engine failure fails the scan with the engine error code" |

---

## 8. SHA-256 verification results

Independently recomputed with PowerShell `Get-FileHash -Algorithm SHA256` and
compared with the scanner's stored digests:

| File | Scanner | Independent (`Get-FileHash`) | Verdict |
|---|---|---|---|
| `C:\WINDOWS\system32\svchost.exe` | `1222a44a5fdb4efde4dfcb41093648627950e7ec02d8667f1c26ccae31d922e2` | identical | **MATCH** |
| `C:\WINDOWS\System32\AggregatorHost.exe` | `7843e7615a8f5170ddc5849d2b974b31c976e99ed3b6d94a71bd7facd0df78c1` | identical | **MATCH** |
| `C:\WINDOWS\system32\winlogon.exe` | `2baa43fa3e9b1694fbe86b789854b24217a1cf4802a94d1bc28bc45290a89d63` | identical | **MATCH** |

- 3/3 exact matches; every hashed record reports the `OBSERVED` hash status
  (no fabricated digests).
- Empty / small / large / missing / inaccessible / changed-during-hash files
  are covered by the file-collector unit tests
  (`windows-emulator-files.test.ts`: missing file, access denied, timeout,
  size limit, changed during hashing, hash failure) — those paths could not be
  re-run against the *emulator* file collector here because no emulator
  installation has a confirmed path on this host, so that live path is
  **BLOCKED** (not failed).
- No hash is ever treated as proof of cheating: the mismatch rule produces a
  linked, explicitly non-verdict finding (tested).

---

## 9. Digital-signature verification results

| File | Scanner | Independent (`Get-AuthenticodeSignature`) | Verdict |
|---|---|---|---|
| `svchost.exe` | `VALID`, `CN=Microsoft Windows, O=Microsoft Corporation, …` | `Valid`, same subject | **MATCH** |
| `AggregatorHost.exe` | `VALID`, same subject | `Valid`, same subject | **MATCH** |

Real scan distribution: 202 `VALID`, 9 `UNSIGNED`, 0 fabricated. The 9 unsigned
binaries are all Microsoft Store packages under
`C:\Program Files\WindowsApps\…` (Lively Wallpaper, ChatGPT Classic) — a
system location, so rule R2 (unsigned **in a user-writable or temp path**)
correctly does **not** fire; 0 findings is the correct outcome, not a missed
detection. `INVALID`, `UNAVAILABLE` and verification-error states are covered
by unit tests.

---

## 10. Emulator discovery results

| Check | Status | Evidence |
|---|---|---|
| Discovery runs against the real registry | PASS | `discovery.status = COMPLETED`, 2 targets, 2 installations |
| BlueStacks 5.4 support | PASS (logic) / **NOT TESTED live** | real install is **5.22.0.1102** → correctly classified `VERSION_MISMATCH`; no 5.4 install exists on this host |
| MSI App Player 5.4 support | PASS (logic) / **NOT TESTED live** | real decoy entry **6.99.99.999** → `VERSION_MISMATCH`; no 5.4 MSI install exists |
| Registry key captured | PASS | `BlueStacks_nxt`, `BlueStacks_msi5` |
| Install path | **NOT AVAILABLE** | the real installs expose no confirmed path → file inspection had nothing to inspect (`PARTIAL`, 0 files) |
| Emulator file inspection | **BLOCKED** | no confirmed install path → no file to inspect; the module reports `PARTIAL` with an explicit reason |
| Emulator *process* → cheat conclusion | PASS (policy) | no rule links an emulator process to a cheat verdict |

---

## 11. Per-game routing and isolation results

| Check | Status | Evidence |
|---|---|---|
| Game targets displayed | PASS | 5 targets (Minecraft, Call of Duty, Free Fire, BGMI, Valorant) in `src/data.ts` / `target-modal.tsx` |
| Target selection reaches the backend | **FAIL (by design today)** | `confirmTarget()` only sets local UI state; `startActiveScan()` → `POST /api/scanner/scans` with an **empty body**; the server rejects any game field (`z.strictObject({})`) |
| Per-game scan profile persisted | **NOT IMPLEMENTED** | `scanner_jobs` (Phase 2) has no game column; the legacy Phase-1 `scan_jobs.game_target` column only allows `free_fire` and is not used by the Phase-2 scanner |
| Per-game detection rules | **NOT IMPLEMENTED** | rules are R1–R3 process/path rules + file integrity; no game-specific rules, no Free Fire/BGMI/CODM emulator routing, no Minecraft Java / Valorant desktop modules |
| Findings leaking between games | PASS (trivially) | findings are bound to `scanId`; no game dimension exists to leak from |
| One game's scan profile affecting another | PASS | the scan profile is identical for every target today (documented limitation) |

**Conclusion for the next phase:** the game selector is currently cosmetic. The
upcoming AI detection-rules work must introduce (a) a per-scan game profile that
is persisted and validated, and (b) game-scoped rules that reuse the existing
deterministic evidence — without weakening the current honest reporting.

---

## 12. SQLite persistence and restart results

| Step | Status | Evidence |
|---|---|---|
| Database initialised | PASS | `server/.data/dynix-trace.sqlite` (WAL), 5.7 MB, preserved |
| Scan created / completed / failed states | PASS | live `COMPLETED_WITH_WARNINGS`; cancelled scans → `CANCELLED` |
| Evidence + findings persistence | PASS | 231 evidence rows; findings linked by `scan_id` |
| Scan → finding relationship | PASS | every finding carries its `scanId` and evidence references |
| History retrieval | PASS | `GET /scans/:id/history` → comparison + changes |
| Transactions | PASS | `BEGIN IMMEDIATE` + rollback on error; idempotent appends |
| Duplicate handling | PASS | one row per evidence id / analysis / report |
| **Restart via the documented procedure** | **PASS** | backend stopped and restarted (`node src/index.ts`); the audit scan returned `COMPLETED_WITH_WARNINGS`, 231 processes, 0 findings; evidence, 7 module rows, history (`PARTIAL`, 1 change) and the report (`report:scan-mvgqeq0r-8df2a2:v1`) were all retrievable unchanged |
| Migrations | PASS | additive `CREATE TABLE IF NOT EXISTS` only; destructive tests use temporary databases |
| User data preserved | PASS | the real database and the AI configuration were never reset or deleted |

---

## 13. AI integration readiness

| Aspect | Finding |
|---|---|
| Provider / model | `custom` → Groq, `qwen/qwen3.8-27b` (read from `server/.data/ai-config.json`; **no key printed**) |
| Credential loading | server-side only (`AiConfigService.getStoredCredentials()`); the API returns `hasApiKey` only |
| Optional or required? | **Optional** — the scanner, findings, evidence and the report work with no provider; the AI section then states "no AI analysis available" |
| Prompt construction | trusted instructions in the **system** message; all collected data as structured JSON in the **user** message |
| What actually leaves the machine | 52 structured records (`evidenceId`, `category`, `label`, `facts`) — 7 module statuses, 10 relevant processes, 2 installations, 25 security observations, 8 startup entries; **324 records explicitly omitted** and reported; no file contents, no command lines of unrelated processes, no API key |
| Response validation | strict zod contract; malformed output rejected; invented evidence/finding ids removed and reported; certainty scale capped at `LOW/MODERATE/HIGH/INSUFFICIENT_EVIDENCE` |
| Error / rate-limit handling | 429 ± `Retry-After`, daily quota (`QUOTA_EXHAUSTED`), 401, 403, timeout, model-not-found, malformed output — all classified, bounded and recorded; the request is cancellable |
| Can AI override deterministic findings? | **No** — the AI never writes to `scan_findings`; the response contract has no severity/verdict field; a disagreement is reported beside the deterministic result; verified by regression tests and by the live run (0 deterministic findings, advisory AI text) |
| External transmission | only the bounded, redacted evidence payload to the configured provider; no uploads, no telemetry, no remote scanning |
| Live validation | finding analysis `COMPLETED` in 3.96 s, 52 evidence ids, advisory; connection test ok (371 ms) |

---

## 14. Privacy and security findings

| Area | Result |
|---|---|
| Local binding / network exposure | backend `127.0.0.1` only; the dev server is now explicitly `127.0.0.1` (**fixed in this audit**); nothing listens on 0.0.0.0 |
| API key handling | server-side; 0 occurrences of `apiKey` in the production bundle; the stored key is absent from `dist/`; no key in logs or reports |
| CORS | limited to the two dev origins; a request from an unknown origin is not granted access |
| Loopback admin guard | every scanner/AI route is guarded |
| Input validation | zod on every body/query; bounded pagination everywhere; client-supplied evidence rejected |
| Filesystem path safety | root-confined, traversal/UNC/ADS/device-name rejection, reparse/junction protection, size and hashing bounds |
| Command execution | fixed read-only PowerShell; collected strings travel through the environment, never into a command line; the AI cannot emit commands |
| Shell injection | no shell interpolation of collected data |
| File upload / external transmission | none |
| Error logging | structured JSON; no secrets; a raw model reply is only printed when `DYNIX_TRACE_DEBUG_AI=1` |
| Sensitive data in logs | profile paths are redacted before persistence |
| Unexpected filesystem writes | none: the scanner writes only to its own database; the AI config file is written only by an explicit `PUT /api/ai/config` |
| Database permissions | local file, no network access |
| Dependency vulnerabilities | `npm audit` → **0 vulnerabilities** (root and server) |
| Read-only guarantee | confirmed: no file modified/deleted, no process terminated, no security setting changed, no Defender exclusion touched during this audit |

---

## 15. Automated test results

| Suite | Command | Result |
|---|---|---|
| Server (all) | `npm test` (server) | **490 / 490 passed**, 0 failed |
| Frontend (all) | `npx vitest run` | **109 / 109 passed** (9 files) — after the flaky-test fix; 5 consecutive clean runs |
| Server typecheck | `npm run typecheck` (server) | clean |
| Frontend typecheck | `npm run typecheck` (root) | clean |
| Production build | `npm run build` | success — JS 659.14 kB (195.52 kB gzip), CSS 105.18 kB (17.76 kB gzip); only the pre-existing chunk-size advisory |
| Lint | — | **no lint script exists** in this project (typecheck is the static gate) |
| Dependency audit | `npm audit` (root + server) | 0 vulnerabilities |

---

## 16. Production build results

`npm run build` → `tsc --noEmit && vite build` → success. `dist/` contains
`index.html` plus hashed JS/CSS. No `.sqlite`, no `ai-config.json`, no key
material, no development-only tooling in the bundle. The backend starts with
`npm start` in `server/` and serves the API on `127.0.0.1:3001`; the frontend
dev server serves the app on `127.0.0.1:5175`. The README instructions match
the actual application.

---

## 17. Bugs discovered

1. **Dev server bound to IPv6 only** — `vite.config.ts` used the default
   `localhost` binding, which resolves to `[::1]` on this machine, so
   `http://127.0.0.1:5175` was refused while `http://localhost:5175` worked.
   Severity: low (developer experience / documentation mismatch).
2. **Flaky frontend test** — `evidence-view.test.tsx` asserted
   `getSecurity` had been called right after the security panel element
   appeared; the panel fetches on mount, so the assertion could run before the
   request was issued (1 failure in ~3 runs). Severity: low (test-only race).
3. **Game target has no effect on the scan** — the UI collects a target but the
   scan is game-agnostic. Severity: **medium (product gap, not a crash)** —
   the UI implies per-game behaviour that does not exist.
4. Carried over from 2D.4/2E.3 (already fixed and regression-tested):
   unrecorded malformed AI replies, report references to non-existent
   evidence, personal data in exports, missing AI cancellation, immediate
   locked-database failures.

## 18. Fixes applied in this audit

| Fix | Files | Verification |
|---|---|---|
| Bind the Vite dev server to `127.0.0.1` explicitly | `vite.config.ts` | dev server restarted: `http://127.0.0.1:5175/` → 200 **and** `http://localhost:5175/` → 200; `netstat` confirms loopback-only binding |
| De-flake the Defender evidence test by awaiting the request | `src/components/evidence/evidence-view.test.tsx` | 5 consecutive full frontend runs: 109/109, 0 failures |

No other code was changed: the scanner, the AI pipeline and the report engine
were **not** modified during this audit.

---

## 19. Remaining failures and limitations

| Item | Status | Note |
|---|---|---|
| Browser E2E / visual / console-error verification | NOT TESTED | no browser automation in the project |
| Emulator file inspection on a real 5.4 install | BLOCKED | no 5.4 install and no confirmed install path on this host |
| Trusted-baseline comparison against a real vendor reference | BLOCKED | no verified vendor baseline exists; comparisons stay informational |
| Game-specific routing and rules | NOT IMPLEMENTED | the core gap for the next phase |
| Valorant / Minecraft desktop checks | NOT IMPLEMENTED | out of the current scope; the scanner is Windows-wide |
| PDF export | NOT IMPLEMENTED | JSON + Markdown are supported |
| Long scan duration (212 s) | accepted | dominated by sequential Authenticode + SHA-256 (152 s) |
| Legacy `scan_jobs.game_target` column | dead code | Phase-1 artefact, only `free_fire`, unused by the Phase-2 scanner |
| `DELETE /api/ai/config` | NOT EXECUTED | destructive to the user's provider configuration |
| Multi-process database contention, load tests | NOT TESTED | no benchmark harness |

---

## 20. Genuinely ready for the next AI detection-rules phase

**Ready to build on (verified, real, stable):**
1. The read-only Windows collection layer (processes, hashes, signatures,
   registry, Defender, startup) with independent hash/signature verification.
2. The deterministic finding engine, evidence contracts and traceability
   (findings → evidence ids → persisted rows).
3. The bounded, redacted, relevance-selected AI evidence pipeline with
   prompt-injection defences and response validation.
4. The advisory AI analysis, the investigation report (JSON + Markdown) and the
   module-status/coverage model.
5. The SQLite schema, additive migrations, restart safety and the 26-route API.
6. The frontend evidence browser, console and report/AI views.
7. The regression harness: 490 server + 109 frontend tests, typechecks, build,
   and a repeatable real-scan procedure.

**Must be built or decided first (do not assume they exist):**
1. A **persisted, validated per-scan game profile** (the target the user picks
   must reach the backend, be stored with the scan, and be rejected for
   unsupported values) — the schema today has no game dimension in Phase-2
   tables.
2. **Game-scoped rules and evidence routing** for Free Fire / BGMI / COD
   Mobile (emulator targets) and an explicit decision for Minecraft Java and
   Valorant (desktop) — including what "not inspected" means for them.
3. A **rule-authoring model** that keeps the current guarantees: every rule
   states the evidence it needs, never infers a verdict from a weak signal, and
   reports "not applicable / not inspected" honestly.
4. The **AI prompt and response contract for game-specific reasoning**, with
   the same reference validation, redaction and advisory labelling already
   proven in 2D.1/2D.2.

---

## 21. Summary table

| Test area | Status | Evidence | Remaining issues |
|---|---|---|---|
| Repository discovery & phase audit | PASS | code, git, docs inspected; 26 routes, 17 module files, 4 test files mapped | 2A–2B.3 have no dedicated report file |
| Application startup (backend) | PASS | `node src/index.ts` → listening on 127.0.0.1:3001, health 200 | none |
| Application startup (frontend) | PASS (after fix) | Vite ready 1.0 s; 127.0.0.1 + localhost both 200 | binding fixed this audit |
| Frontend ↔ backend integration | PASS | CORS preflight 204 + GET 200 with the frontend origin | browser-level verification not possible |
| API validation & errors | PASS | 20+ negative cases, all structured 4xx, no 500 | none |
| Real Windows scan | PASS | `scan-mvgqeq0r-8df2a2`, 231 processes, 0 findings, 212 s | 212 s duration |
| Process collection | PASS | 231 unique PIDs, 225/231 overlap with the OS snapshot, names/paths confirmed live | 5 short-lived processes |
| SHA-256 verification | PASS | 3/3 exact match with `Get-FileHash` | empty/large/changed files only unit-tested |
| Signature verification | PASS | 2/2 match with `Get-AuthenticodeSignature`; 202 VALID / 9 UNSIGNED | 9 unsigned in a system path → correctly not flagged |
| Emulator discovery | PASS | 2 real installations, both `VERSION_MISMATCH`, registry keys captured | no 5.4 install → live 5.4 test NOT TESTED |
| Emulator file inspection | BLOCKED | module reports `PARTIAL`, 0 files, explicit reason | needs a confirmed install path |
| Trusted baseline | BLOCKED | no verified vendor reference; module `SKIPPED` | needs a provisioned baseline |
| Game routing / isolation | FAIL (gap) | target never reaches the backend; scan is game-agnostic | **the main gap for the next phase** |
| SQLite persistence & restart | PASS | backend restarted; scan, evidence, modules, history, report intact | none |
| AI integration | PASS | live analysis 3.96 s, 52 ids, advisory, bounded; 0 key exposure | rate limits are real |
| Privacy & security | PASS | 0 audit findings, 0 npm vulnerabilities, loopback-only, read-only | none |
| Automated tests | PASS | 490 server + 109 frontend, typechecks clean, build clean | one flaky test fixed |
| Browser E2E / visual | NOT TESTED | no harness | would need Playwright/Cypress |

---

## 22. Final answers

- **Overall application status:** working and verified; ready for a
  game-specific detection-rules phase, not yet a per-game product.
- **Does the application start and run?** Yes — backend `127.0.0.1:3001`,
  frontend `127.0.0.1:5175`, CORS verified, both processes left running.
- **Was a real Windows scan executed?** Yes — `scan-mvgqeq0r-8df2a2`
  (231 processes, 2 emulators, 108 startup entries, 26 security observations,
  0 findings) plus the earlier `scan-mvgpippi-6d38b8` and a backend restart.
- **Which detection capabilities were verified?** Process inventory, executable
  path/size/time, SHA-256 (independently verified), Authenticode (independently
  verified), emulator discovery + version classification, Defender posture and
  exclusions, startup/autorun inventory, historical comparison, module coverage,
  deterministic rules and the heuristic risk score.
- **Which game profiles were actually tested?** None — the scan has no game
  profile; the target selector is UI-only (documented in §11).
- **Did scan history survive a restart?** Yes — scan, evidence, module status,
  history comparison, AI analysis and report were all retrievable unchanged
  after restarting the backend.
- **Which AI integration capabilities were verified?** Configuration handling,
  live connection test, bounded/redacted evidence selection, response
  validation, evidence-reference filtering, rate-limit/timeout/quota handling,
  cancellation, failure isolation and advisory rendering.
- **Critical blockers remaining?** None for the existing product. For the *next*
  phase the blocking design gap is the missing persisted per-scan game profile
  and game-scoped rules.
- **Is the project ready to begin designing game-specific AI detection rules?**
  **Yes** — the evidence layer, contracts, AI pipeline and regression harness are
  proven; the first task must be the persisted, validated game profile and the
  honest "not inspected" semantics per game.
