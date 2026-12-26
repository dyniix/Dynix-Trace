# Phase 2C.4 — Initial Repository Audit / Gap Report

Date: 2026-10-20
Scope: read-only audit of the DYNIX TRACE repository before any Phase 2C.4
change. Every row below was verified against the actual source and tests, not
against earlier phase reports.

## 1. Module inventory (verified present and integrated)

| Module | Implementation | Integrated in scan lifecycle | Persistence | API | Frontend |
|---|---|---|---|---|---|
| Process inventory | `server/src/scanner/windows/collector.ts` | Yes (`ENUMERATING_PROCESSES`, `COLLECTING_PROCESS_METADATA`) | `scan_process_evidence` | `GET /api/scanner/scans/:id/evidence` | Evidence table |
| Emulator discovery | `server/src/scanner/windows/emulator-discovery.ts` | Yes (`DISCOVERING_EMULATORS`) | `scan_emulator_*` | `GET /api/scanner/scans/:id/emulators` | Emulator panel |
| Emulator file integrity | `server/src/scanner/windows/emulator-files.ts` | Yes (`INSPECTING_EXECUTABLES`) | `scan_emulator_file_evidence` | `GET /api/scanner/scans/:id/emulator-files` | Emulator panel |
| Trusted baseline comparison | `server/src/scanner/baseline.ts`, `analysis/integrity.ts` | Yes (after file collection) | `scan_baseline_states`, `scan_file_integrity_assessments` | `GET /api/scanner/scans/:id/integrity` | Integrity panel |
| Windows security posture | `server/src/scanner/windows/security-posture.ts` | Yes (read-only stage) | `scan_security_posture`, `scan_security_observations` | `GET /api/scanner/scans/:id/security` | Security panel |
| Startup / persistence | `server/src/scanner/windows/startup.ts` | Yes (read-only stage) | `scan_startup_inspections`, `scan_startup_entries` | `GET /api/scanner/scans/:id/startup` | Startup panel |
| Historical comparison | `server/src/scanner/analysis/history.ts` | Yes (`FINALIZING`, failure-isolated) | `scan_history_comparisons`, `scan_history_changes` | `GET /api/scanner/scans/:id/history` | History panel |
| Deterministic findings / risk | `server/src/scanner/analysis/rules.ts`, `risk.ts`, `report.ts` | Yes | `scan_findings` | `GET /api/scanner/scans/:id/findings`, `/report` | Risk ring + findings list |

All modules run inside the single existing `ScanJob` lifecycle
(`QUEUED → RUNNING → COMPLETED|COMPLETED_WITH_WARNINGS|FAILED|CANCELLED`).
No competing scanner architecture exists.

## 2. Gaps found (all confirmed by reading the code)

1. **No typed module-status model.** The job carries only `progress`
   (`SCAN_PROGRESS_STAGES`: 7 coarse stages) plus a warning list. There is no
   per-module record of *status*, *what was observed*, *what was skipped*, *why*
   it was skipped, or *how long it took*. Spec §3 requires exactly that, and
   §9 requires per-module durations. **Gap — must be fixed.**
2. **No per-module timing.** Nothing records process-inventory, discovery,
   file-inspection, baseline, security, startup or history durations. The only
   timing is the whole-job `startedAt`/`completedAt`. **Gap — must be fixed.**
3. **Module outcomes are not exposed over HTTP.** There is no
   `GET /api/scanner/scans/:scanId/modules` route, so the frontend cannot show
   "process inventory COMPLETED, baseline comparison UNAVAILABLE, historical
   comparison SKIPPED — no previous scan" from real backend data.
   **Gap — must be fixed.**
4. **Frontend has no module-status view.** The console shows scan state,
   stage, counts and capabilities, and the evidence page shows per-domain
   panels, but neither lists module status, unavailable checks, or per-module
   reasons. Spec §7 (A–E) is therefore not met. **Gap — must be fixed.**
5. **No consolidated end-to-end regression suite for the 20 scenarios** in
   spec §11. Coverage exists per phase (2B.4, 2C.1–2C.3) but not as one
   auditable matrix. **Gap — must be fixed.**
6. **No performance record.** Spec §9 requires measured per-stage durations,
   evidence counts and skipped/failed query counts for the final report. The
   values must be real, so instrumentation (gap 2) is a prerequisite.

## 3. Verified-correct areas (no change required)

- **Read-only behaviour.** Every Windows collector uses fixed, bounded,
  read-only PowerShell queries; no collector writes to disk, registry, task
  scheduler or Defender configuration. Scripts are asserted read-only by
  tests.
- **Failure isolation.** Emulator discovery, emulator file collection,
  baseline loading, security posture, startup inspection and history
  comparison each fail independently; collected evidence is preserved.
- **Cancellation.** `AbortController` is propagated into every collector and
  the PowerShell runner; queued/running scans can be cancelled; `CANCELLED`
  is a distinct terminal state that persists no posture.
- **Restart safety.** Queued/running jobs are failed with `SCAN_INTERRUPTED`
  on boot; finished jobs and all evidence survive a restart.
- **Duplicate prevention.** Server: one concurrent scan, bounded queue,
  `SCAN_QUEUE_FULL`. Frontend: the start button locks through
  `src/lib/active-scan.ts` and adopts a running scan after reload.
- **Evidence honesty.** First observations, unavailable files, unsigned files,
  Defender exclusions, startup entries, hash changes and missing baselines are
  never converted into a cheating verdict; findings never appear without
  evidence references.
- **AI boundaries.** `server/src/ai/*` only serves configuration, connection
  tests, a versioned prompt and a validated analysis contract. No AI call is
  made anywhere in the scan path, so AI cannot alter deterministic findings.
  Keys stay server-side and are never returned by any endpoint.
- **Secrets.** `hasApiKey` is the only exposure; the stored key is never
  logged, echoed or returned. URL guards block loopback/private/link-local
  hosts unless the Ollama/local-AI exceptions apply.
- **SQLite compatibility.** All Phase 2A/2B/2C tables use additive
  `CREATE TABLE IF NOT EXISTS` migrations; legacy `scan_jobs`/`scan_findings`
  tables are untouched.
- **Verification tooling.** `npm test` (node:test, server) and `npm test`
  (vitest, frontend), `npm run typecheck` in both packages and `npm run build`
  at the root are the established commands.

## 4. Minimal change plan for 2C.4

1. Add a typed module-status contract (`scan_module_status`) with the status
   vocabulary `PENDING|RUNNING|COMPLETED|PARTIAL|SKIPPED|UNAVAILABLE|FAILED|
   CANCELLED`, observation counts, skip reason, detail, limitations, warnings
   and measured duration.
2. Add the additive table `scan_module_status` (+ index) with idempotent
   upsert and ordered reads; never touch existing tables.
3. Instrument the existing orchestrator so every module records `PENDING` at
   scan start, `RUNNING` while it runs and one honest terminal status with
   real durations; skipped prerequisites state the reason; a failed or
   cancelled scan marks the remaining modules as not performed.
4. Expose `GET /api/scanner/scans/:scanId/modules` with a status summary,
   validating the scan id and using bounded reads.
5. Add the module-status view to the console (compact) and the evidence page
   (detailed, including unavailable checks and reasons), fed only by backend
   data.
6. Add the consolidated 2C.4 end-to-end regression suite covering the 20
   scenarios from spec §11, plus module-status unit/API tests and frontend
   component tests.
7. Measure real per-module durations on this machine, then write the final
   2C.4 report, update the READMEs and the resume checkpoint, and refresh the
   source archive.

## 5. Blockers

None. Every gap above is implementable with targeted, additive changes that do
not replace working Phase 2A/2B/2C modules.
