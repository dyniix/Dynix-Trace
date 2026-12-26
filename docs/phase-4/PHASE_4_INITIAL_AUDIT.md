# Phase 4 — Initial Repository Audit

Date: 2026-07-20
Branch `main` · commit `87c441d` · 112 changed/untracked paths (all Phase 2A–3E work
uncommitted and preserved). No reset, no discard, no unrelated file modified.

This report distinguishes **verified implementation** from **documented claim**.

---

## 1. What was verified in the repository (not taken from a report)

| Area | Verified state | How it was verified |
|---|---|---|
| Backend | Fastify 5 app, `server/src/app.ts` → `routes/{health,ai-config,scans,scanner}.ts`, loopback binding `127.0.0.1:3001` (env default) | source read + live `/api/health` |
| Scanner engine | `scanner/windows/{collector,executable,registry,emulator-discovery,emulator-files,security-posture,startup}.ts` — all read-only, bounded | source read + real scan |
| Persistence | SQLite (WAL) with additive migrations v1–v4 in `scanner_schema_migrations` | `PRAGMA table_info`, migration rows in the real DB |
| Deterministic rules | R1 `masquerading-system-binary`, R2 `unsigned-executable-user-location`, R3 `executable-in-temp-location` + the version-aware integrity engine | source + 8 synthetic validation tests |
| Game profiles | `scanner/game-profiles.ts` (registry v1.0.0, five profiles) + `analysis/game-rule-registry.ts` | source + 15 registry tests |
| Profile → backend | `POST /api/scanner/scans` requires `{gameProfile}` from the allowlist; persisted in `scanner_jobs.game_profile`; returned by scan/history/cancel/report | live API + 12 tests |
| AI pipeline | `ai/analysis-pipeline.ts` → provider via `ai/adapters.ts` (`sendProviderChat`), bounded evidence selection, reference filtering, adaptive request budget | source + 23 + 9 tests + live provider run |
| Investigation report | `analysis/investigation-report.ts` (schema v1) + Markdown renderer, `scan_investigation_reports` | source + 22 tests + live report |
| Frontend | React 19 + Vite 8, hash router, console (viewer-only), evidence browser with 8 panels, typed client with response validation | source + 113 tests |
| Test suites | server 534 · frontend 113 · typechecks clean · production build clean | executed in this session |
| Live behaviour | real scans (231–256 processes), independent hash/signature verification, live provider analysis, restart-safe retrieval | executed |

## 2. What is *not* implemented (the honest gaps this milestone must address)

| Gap | Current state | Target phase |
|---|---|---|
| Profile schema is thin | the registry declares ids, categories, capabilities and rules but **not** platform, required/optional evidence sources, applicable collectors, discovery methods, implementation status, expected scan scope or compatibility checks | **4A** |
| **No per-collector coverage model** | the scanner records per-*module* status only; there is no per-*evidence-source* record with timestamps, duration, count, reason, required flag and limitation | **4A** |
| Collectors are not profile-gated | every scan runs every collector, even where a collector is irrelevant to the selected profile | **4A** |
| Emulator facts are thin | discovery yields product/version/path/registry, but there is no explicit *compatibility status* ("verified target", "version mismatch", "unverified") recorded per installation | **4A** |
| Finding model is minimal | findings carry `ruleId`, severity, verification status, evidence refs, limitations, alternatives — but **not** rule version, confidence classification, observation timestamp, related findings, remediation guidance or rule execution status | **4B** |
| No finding *classifications* | there is no distinction between informational observation / integrity anomaly / suspicious-requires-review / supported violation / inconclusive | **4B** |
| Explanations are rule-local strings | no unified "what was observed / which rule / why / evidence / what cannot be concluded / next step" structure | **4B** |
| **No user baseline lifecycle** | the baseline engine only compares against an imported *reference catalog*; there is no "accept this scan as my baseline" flow, no baseline record, no baseline-vs-scan change classification | **4C** |
| Dashboard is report-centric | the evidence browser has panels but no overview dashboard, no history filters, no findings explorer, no evidence explorer, no baseline-comparison view | **4D** |
| Local API hardening | loopback binding + admin guard exist; there is no Host-header (DNS-rebinding) validation and no explicit request-size limit | **4E** |
| Findings explorer / filters | absent | **4D** |
| Browser E2E | no harness | documented limitation (4F) |

## 3. Baseline test results before this milestone

- Server: **534 / 534 passed**
- Frontend: **113 / 113 passed**
- Typecheck: server clean, root clean
- Production build: success (JS 661.19 kB / 196.03 kB gzip, CSS 105.18 kB / 17.76 kB gzip)
- `npm audit` (root + server): **0 vulnerabilities**
- Live scan (after the 3E optimization): 249–256 processes, 0 findings, 106.6–109.5 s

## 4. Safety boundary confirmed

The scanner is read-only: no process is terminated, no file is modified,
deleted or quarantined, no registry value or Defender setting is changed, no
code is injected, no anti-cheat mechanism is bypassed, and the AI is optional
and advisory. The user database, the AI configuration and the existing scan
history are preserved; the only schema changes are additive migrations.

## 5. Plan for this milestone

4A (profile registry v2 + per-source coverage model + profile-gated collectors
+ emulator compatibility facts) → 4B (finding model, classifications,
deterministic explanations) → 4C (user baseline lifecycle and change
classification) → 4D (dashboard, history filters, findings/evidence explorer,
baseline comparison view) → 4E (input validation, local API hardening,
resource limits, logging, AI security, dependency audit, failure recovery) →
4F (end-to-end validation matrix, false-positive fixtures, determinism,
performance, release readiness).

Each phase ships with its tests and its own report in `docs/phase-4/`.
