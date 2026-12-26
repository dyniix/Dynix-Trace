# Final Verification V1 — Architecture, Backend & Database Audit

Date: 2026-10-20
Scope: the DYNIX TRACE local backend, its contracts, its SQLite storage and
the boundary between the deterministic scanner and the AI layer.

---

## 1. Architecture

- **Process**: Fastify 5 server (`server/src/index.ts` → `app.ts`), one
  `ScanJob` lifecycle (`QUEUED → RUNNING → COMPLETED | COMPLETED_WITH_WARNINGS
  | FAILED | CANCELLED`), a background queue with a single concurrent scan and
  a bounded wait list, `AbortController` cancellation and boot-time recovery of
  interrupted jobs.
- **Layers**: OS-boundary collectors → normalizers → zod contracts →
  deterministic analysis → transactional SQLite → HTTP routes → typed
  frontend client → React UI. No layer bypasses another; the AI layer can
  only read.
- **Contracts**: every persisted record type has a strict zod schema and a
  parse helper (`parseScanJobContract`, `parseScanModuleStatusContract`,
  `parseScanAiAnalysisContract`, `parseInvestigationReport`, …). Rows are
  re-validated when they are read, so a corrupted row raises an explicit
  error instead of becoming a silent default.
- **Determinism**: rules, risk scoring, integrity comparison, history
  comparison and the investigation report are pure functions of persisted
  state. The only non-deterministic component is the model, which is
  quarantined behind a validated contract and an advisory label.

## 2. Backend modules (all implemented, integrated and exercised)

| Module | File | Verified by |
|---|---|---|
| Process inventory + metadata | `scanner/windows/collector.ts`, `executable.ts` | unit + real-Windows integration |
| Emulator discovery | `scanner/windows/emulator-discovery.ts` | unit + real registry read |
| Emulator file integrity | `scanner/windows/emulator-files.ts` | unit + real hashing/Authenticode |
| Baseline provider + engine | `scanner/baseline.ts`, `analysis/integrity.ts` | unit + workflow tests |
| Security posture | `scanner/windows/security-posture.ts` | unit + real collector |
| Startup/persistence | `scanner/windows/startup.ts` | unit + real collector |
| Historical comparison | `scanner/analysis/history.ts` | 31 tests + two real scans |
| Module status | `scanner/contracts.ts`, `orchestrator.ts` | 8 + 20 BDD scenarios |
| Findings / risk / report | `scanner/analysis/rules.ts`, `risk.ts`, `report.ts` | unit + API tests |
| Investigation report | `scanner/analysis/investigation-report.ts` (+ markdown renderer) | 22 tests + real report |
| AI pipeline | `ai/analysis-pipeline.ts`, `evidence-context.ts`, `case-guidance.ts` | 22 + 21 + 23 BDD scenarios |
| Provider transport | `ai/adapters.ts`, `rate-limit.ts`, `url-guard.ts` | unit + live provider |
| Persistence | `scanner/persistence.ts` | round-trip, idempotency, restart |

## 3. Database

- One SQLite file (`server/.data/dynix-trace.sqlite`), WAL journal,
  `PRAGMA foreign_keys = ON`, bounded `busy_timeout = 2000`.
- Additive migrations only (`CREATE TABLE IF NOT EXISTS`); no legacy table was
  altered or dropped.
- Tables: `scanner_jobs`, `scan_process_evidence`, `scan_findings`,
  `scan_emulator_evidence`, `scan_emulator_file_evidence`,
  `scan_baseline_states`, `scan_file_integrity_assessments`,
  `scan_security_posture`, `scan_security_observations`,
  `scan_startup_inspections`, `scan_startup_entries`,
  `scan_history_comparisons`, `scan_history_changes`, `scan_module_status`,
  `scan_ai_analyses`, `scan_investigation_reports`, plus the legacy
  `scan_jobs`/`findings`/`ai_analyses` tables from Phase 1.
- Write transactions use `BEGIN IMMEDIATE`; appends are idempotent by primary
  key; a repeated collection, analysis or report request never duplicates a
  row.
- Restart behaviour verified on the real database: scan, evidence, findings,
  module status, history comparison, AI analyses and the investigation report
  are all retrievable after the backend is restarted.

## 4. API surface

- Health, AI configuration (save/read/test/reset), legacy scans, and the
  scanner API: scan start, list, read, cancel, evidence, findings, emulators,
  emulator files, integrity, security, startup, history, **modules**,
  **analysis** (GET/POST/cancel) and **investigation** (JSON/Markdown).
- Every route validates its input with zod, returns structured errors
  (`VALIDATION_ERROR`, `SCAN_NOT_FOUND`, `ANALYSIS_IN_PROGRESS`,
  `AI_NOT_CONFIGURED`, `SCAN_NOT_ANALYSABLE`, `INVALID_AI_RESPONSE`, …) and is
  protected by the loopback admin guard.

## 5. Test evidence

- Server suite: **490 / 490 passed** (`npm test` in `server/`), including the
  real-Windows integration tests that collect this machine's live process
  inventory, hash a real file, verify a real system binary, read the real
  uninstall registry, and run the real security and startup collectors.
- Server typecheck: clean.

## 6. Verdict

**VERIFIED.** The backend, its contracts and its storage are complete,
consistent, restart-safe and free of destructive behaviour. The AI layer is
strictly additive and read-only with respect to scanner records.

---

## Resume addendum � 2026-10-21 (Phases 3�6)

Verified again in the resumed session, after Phases 3A�3E, 4A�4F, 5/5b and
6A�6E were implemented:

- Server suite: **585 / 585 passed** (`npm test` in `server/`), typecheck clean.
- Frontend: **140 / 140 passed** across 15 files
  (`npx vitest run --maxWorkers=2 --no-file-parallelism`), typecheck clean.
- Production build: success (see V3 addendum for sizes).
- Additive tables added since this audit: game-profile/rule-registry and
  coverage tables (Phases 3�4), plus `users`, `oauth_identities`,
  `auth_tokens`, `sessions`, `oauth_states` (Phase 6). No legacy table was
  altered or dropped; the existing database and scan history were preserved.
- New backend module: `src/auth/` + `src/routes/auth.ts` (email/password,
  Google OIDC, GitHub OAuth, opaque sessions). It is independent of the
  scanner and writes only to its own five tables.
- Route protection: the loopback admin guard is unchanged; `AUTH_ENFORCE_SESSIONS`
  adds an optional session check for every non-`/api/auth`, non-`/api/health`
  route (default on in production, off for the local desktop workflow).
- Details: [`phase-6/authentication.md`](./phase-6/authentication.md).