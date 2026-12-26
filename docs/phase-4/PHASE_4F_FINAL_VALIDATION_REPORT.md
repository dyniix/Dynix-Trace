# Phase 4F — End-to-End Validation and Release Readiness

Date: 2026-07-20
Status: **CONDITIONALLY_READY**

---

## 1. Initial repository state

Branch `main`, commit `87c441d`, 112+ changed/untracked paths holding the
uncommitted Phase 2A–3E work (preserved, never reset). The audit that started
this milestone is in `docs/phase-4/PHASE_4_INITIAL_AUDIT.md`.

## 2. Phase 3 prerequisite verification (re-checked, not assumed)

| Prerequisite | Verified how | Result |
|---|---|---|
| 3A persisted game profiles | live scan + API + 12 tests | profile persisted, returned, historical stays `null` |
| 3B rule architecture | 15 registry tests + live scan | rules selected per profile, findings carry profile + rule version |
| 3C game-aware AI | live provider run (2D.3 report) | advisory, `INSUFFICIENT_EVIDENCE`, false positives applied |
| 3D detection validation | 8 synthetic rule tests | positive/negative/incomplete behaviour as documented |
| 3E performance | real scans before/after | process inventory 137.1 s → 83.6 s |

## 3. Phase 4A — game profiles and coverage

Registry v2 (schema 2.0.0) with platform, required/optional evidence
sources, applicable collectors, discovery methods, limitations, implementation
status, expected scope and compatibility checks; per-source coverage model
(`COMPLETE|PARTIAL|NOT_IMPLEMENTED|UNSUPPORTED|UNAVAILABLE|PERMISSION_DENIED|FAILED|SKIPPED`)
persisted in `scan_evidence_coverage` (migration v5) and exposed at
`GET /api/scanner/scans/:id/coverage`; the registry is served at
`GET /api/scanner/game-profiles`; the emulator collectors only run for the
three emulator profiles.
**Tests: 9 new — 552 → 561 in the server suite over the milestone.**

## 4. Phase 4B — explainable findings

Classification vocabulary, evidence-driven confidence, the structured
explanation (observed / rule / rationale / evidence / not-concluded /
next step), the findings API returning both the deterministic rows and the
explained view, and the report carrying the classification and the coverage.
**Tests: 8 new.**

## 5. Phase 4C — baselines

Baseline lifecycle (explicit confirmation, coverage gate, no silent
replacement, retire), attribute-only content, the change classification
(`UNCHANGED`, `MODIFIED`, `NEWLY_OBSERVED`, `NO_LONGER_OBSERVABLE`,
`UNABLE_TO_COMPARE`, `COLLECTOR_OR_SCHEMA_CHANGED`), compatibility checks and
migration v6.
**Tests: 9 new.**

## 6. Phase 4D — dashboard and history

Overview (latest status, profile, duration, coverage, incomplete checks,
collection failures, findings, baseline comparison, recent scans), the
paginated history with profile/status/search filters, the findings explorer
fed by the enriched payload, the coverage list and the baseline comparison
view — all from backend data, with honest loading/error/empty states.
**Tests: 6 new (frontend 109 → 119).**

## 7. Phase 4E — hardening

Body-size limit, Host-header (DNS-rebinding) guard, verified error hygiene,
resource-limit table, SQLite transaction/foreign-key/migration review, AI
security re-verification, dependency audit.
**Tests: 8 new.**

## 8. Actual test counts (executed in this milestone)

| Suite | Before | After |
|---|---|---|
| Server (`npm test`) | 534 | **568 passed, 0 failed** |
| Frontend (`vitest run --maxWorkers=2`) | 113 | **119 passed, 0 failed** |
| Server typecheck | clean | clean |
| Root typecheck | clean | clean |
| Production build | success | success — JS 677.30 kB (198.81 kB gzip), CSS 105.80 kB (17.85 kB gzip) |
| `npm audit` (root + server) | 0 | **0 vulnerabilities** |

## 9. Real Windows validation

Real scan `scan-mvh18tx4-e36952` on this machine, profile `free_fire`:

| Metric | Value |
|---|---|
| Status | `COMPLETED_WITH_WARNINGS` |
| Duration | 110.7 s (process inventory 91.1 s, security 9.2 s, startup 6.0 s, discovery 3.1 s) |
| Processes | 291 |
| Findings | 0 |
| Coverage | 3 of 8 sources complete, 5 incomplete, 0 failed |
| Emulator facts | BlueStacks 5.22.0.1102 and MSI App Player 6.99.99.999 — both `PARTIAL` with *"not the supported target (5.4)"* and *"no confirmed installation path"* |
| Baseline | created only after an explicit confirmation **and** an explicit coverage exception (the gate first returned `INSUFFICIENT_COVERAGE` naming the two required sources); 2 entries, 5 recorded coverage limitations |
| Comparison | the scan against its own baseline → `compatible`, 2 × `UNCHANGED`, 0 modified/added/removed |

## 10. Per-profile status (honest)

| Profile | Profile selection | Validation | Collectors | Rules | Coverage | Findings | History/report | Baseline comparison |
|---|---|---|---|---|---|---|---|---|
| `minecraft_java` | PASS | PASS | shared only | shared (R1–R3) | PASS (emulator sources `UNSUPPORTED`) | PASS (0 = no match) | PASS | PASS |
| `free_fire` | PASS | PASS | shared + emulator | shared | PASS (emulator `PARTIAL`) | PASS | PASS | PASS |
| `bgmi` | PASS | PASS | shared + emulator | shared | PASS | PASS | PASS | PASS |
| `call_of_duty_mobile` | PASS | PASS | shared + emulator | shared | PASS | PASS | PASS | PASS |
| `valorant` | PASS | PASS | shared only | shared | PASS (anti-cheat `UNSUPPORTED`) | PASS | PASS | PASS |
| unsupported id | — | PASS (`400`) | — | — | — | — | — | — |

**No profile has a game-specific detector.** The profile, the coverage and the
rule set exist and are honest about it.

## 11. Security review

- No secret in the source, the build or the logs; the key stays server-side.
- Loopback binding + the new Host-header guard + the admin guard.
- SSRF-guarded provider URLs, refused redirects, bounded timeouts and payloads.
- Strict request validation, a 1 MiB body limit, bounded pagination.
- The scanner remains read-only.
- Dependency audit: 0 vulnerabilities.

## 12. Database migration results

Migrations **v5** (coverage) and **v6** (baselines) applied to the real
database in place. All historical scans, findings, evidence, module statuses,
analyses and reports survived; no row was deleted or rewritten.

## 13. Files changed in this milestone

Backend: `scanner/game-profiles.ts`, `scanner/contracts.ts`,
`scanner/persistence.ts`, `scanner/ports.ts`, `scanner/orchestrator.ts`,
`scanner/analysis/coverage.ts`, `scanner/analysis/finding-explanation.ts`,
`scanner/analysis/baseline.ts`, `scanner/analysis/baseline-comparison.ts`,
`scanner/analysis/baseline-service.ts`,
`scanner/analysis/investigation-report.ts`, `routes/scanner.ts`, `app.ts`.

Frontend: `lib/scanner-api.ts`, `data.ts`,
`components/evidence/investigation-dashboard.tsx`,
`components/evidence/scan-history.tsx`, `components/evidence/evidence-view.tsx`.

Tests: `phase-4a-profiles.test.ts`, `phase-4b-findings.test.ts`,
`phase-4c-baseline.test.ts`, `phase-4e-security.test.ts`,
`investigation-dashboard.test.tsx` (plus fixture updates).

## 14. Known limitations

1. No game-specific detector exists for any profile.
2. Minecraft Java and Valorant game-specific capabilities are documented
   limits, not implementations.
3. No browser E2E harness; the frontend is covered by component tests.
4. Only one baseline can be active at a time; named baselines are not
   supported.
5. The frontend suite needs `--maxWorkers=2` on this machine (memory).

## 15. Remaining high-priority issues

1. Implement the first game-specific detector **with** its trusted-reference
   policy and validation fixtures (Minecraft Java is the most tractable).
2. A browser E2E harness for the dashboard and the report.
3. Named (multi) baselines with an explicit selection per comparison.
4. Cross-scan caching of Authenticode verification results, with a justified
   trust model — deliberately not implemented in this milestone.

## 16. Release readiness assessment

**CONDITIONALLY_READY**

All required checks for this milestone were executed and pass: 568 server
tests, 119 frontend tests, both typechecks, the production build, the
dependency audit, a real Windows scan with honest coverage, the baseline
lifecycle and the database migrations. The application is ready for further
testing and for a controlled demo.

It is **not** `READY_FOR_RELEASE_REVIEW` because the detection capability is
still the shared, game-agnostic rule set: no game-specific detector exists,
there is no browser E2E coverage, and no trusted reference is provisioned. A
release decision needs those three items closed and re-verified.

## 17. Recommended next milestone

**Phase 5 — the first game-specific detection capability for Minecraft Java**
(process and launcher-directory scope with an operator-consented directory
configuration, mod/loader metadata that is explicitly *not* a cheat verdict, and
a documented rule with positive and negative fixtures), followed by the same
pattern for the emulator profiles.
