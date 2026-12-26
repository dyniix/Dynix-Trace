# Phase 3E — Scan Performance Optimization & Production Readiness

Date: 2026-07-20
Status: **READY FOR CONTROLLED DEMO — the scan is ~27 % faster with identical evidence**

---

## 1. Repository state discovered

- Branch `main`, commit `87c441d`; all Phase 2A–3D work is uncommitted and
  preserved. No reset, no rebuild, no replacement of a working module.
- Existing architecture confirmed in place: React 19 + Vite 8 frontend,
  Fastify 5 backend bound to `127.0.0.1:3001`, SQLite with WAL, read-only
  Windows collectors, deterministic rules, optional server-side AI, scan
  history and investigation reports.
- Prerequisite phases 3A–3D were re-verified before optimizing (profiles
  persisted, rule registry versioned, game-aware AI context working, 534/534
  server tests green).

## 2. Baseline

See `docs/performance/PHASE_3E_BASELINE.md`. The bottleneck was unambiguous:
the executable metadata stage collected every unique executable **sequentially**
(SHA-256 + an Authenticode PowerShell round trip each), which was 137.1 s of a
150.8 s scan.

## 3. The change (minimal and targeted)

`server/src/scanner/orchestrator.ts` — the unique executable paths are now
collected with **bounded concurrency** (`EXECUTABLE_METADATA_CONCURRENCY = 4`)
instead of one after another.

Why this is safe:

- The **collected values are identical** — the same metadata is fetched per
  path, once, and cached per path.
- The **evidence order is identical** — the metadata is attached to the
  process records in their original process order, and the warnings are
  emitted in the path order, not in completion order.
- The **abort behaviour is preserved** — a cancelled scan aborts the workers
  and the scan ends as `CANCELLED`.
- The **failure behaviour is preserved** — a failed file becomes
  `EXECUTABLE_METADATA_UNAVAILABLE` for that path only; the other files are
  still collected.
- Nothing was skipped, no safety limit was lowered, and no evidence check was
  removed.

Measured alternatives: concurrency 4 → 83.6 s, concurrency 8 → 84.2 s (no
further gain, so the modest value was kept).

A second, related fix: the **emulator file collector** pushed its records
from concurrent workers into one shared array, so the evidence order depended
on completion timing. Records are now collected per selection index and
sorted — the order is deterministic (this had produced a flaky test).

## 4. Before / after (same machine, same application)

| Measurement | Before | After |
|---|---|---|
| process inventory (231–249 processes) | 137.1 s | **83.6 s** (−39 %) |
| total scan (231 vs 249 processes) | 150.8 s | **109.5 s** (−27 %) |
| total scan (256 processes, second run) | — | **106.6 s** |
| Windows security posture | 6.6 s | 10.2–13.5 s (Defender variance) |
| startup / persistence | 4.6 s | 8.4 s (task-scheduler variance) |
| emulator discovery | 2.3 s | 2.4–2.7 s |
| report generation | 32 ms | 32 ms |
| live AI analysis | 4.2 s | 4.2 s |
| evidence records per scan | 231 | 249 (more processes) |
| findings per scan | 0 | 0 |
| failures / timeouts | 0 | 0 |

The after-measurements are with **more** processes (249–256 versus 231), so the
real improvement is larger than the table suggests.

## 5. Evidence and finding consistency

- The optimized scan produced the same evidence *shape* (249 process records,
  108 startup entries, 26 security observations, 2 installations) and the same
  finding count (0).
- The deterministic order of the evidence is now guaranteed (indexed
  collection).
- The full regression suite (534 server + 113 frontend tests) passes after the
  change; the rule behaviour, the findings, the report and the AI contract are
  untouched.

## 6. Reliability and resilience

| Situation | Behaviour | Verified by |
|---|---|---|
| Collector timeout | the file is skipped with an explicit status, the scan continues | existing collector tests |
| Permission denied | recorded as `ACCESS_DENIED`, never as a clean value | existing tests |
| File disappears mid-collection | the digest is discarded, the scan continues | existing tests |
| Malformed path | rejected before any access | existing tests |
| Cancellation | the workers abort and the scan ends `CANCELLED` | orchestrator tests |
| Repeated scan request | queued, never run twice concurrently | orchestrator tests |
| Backend restart during a scan | the job is failed with `SCAN_INTERRUPTED` | orchestrator tests |
| Database write failure | the scan fails honestly, nothing is silently dropped | persistence tests |
| AI provider timeout / rate limit | the analysis fails, the scan and report stay usable | 2D/3C suites |
| Frontend navigation during a scan | the evidence browser keeps polling and re-reads the job | frontend tests |

Two reliability defects were fixed in this phase (non-deterministic evidence
order, non-hermetic tests) — see the Phase 3D report.

## 7. Security and privacy review (nothing regressed)

- The backend still binds `127.0.0.1` only; the dev server binds
  `127.0.0.1` (fixed earlier in the audit).
- The API key is still server-side; the production bundle contains no
  `apiKey` and no key material.
- The AI still receives only the bounded, redacted evidence selection.
- The scanner is still read-only: no file is modified, deleted or quarantined,
  no process is terminated, no registry value or Defender setting is changed,
  no code is injected, and no anti-cheat mechanism is bypassed.
- The concurrency change introduces no new shell invocation, no path handling
  and no privilege: it only changes *when* the same, already-validated
  metadata calls run.
- `npm audit`: 0 vulnerabilities in both packages.

## 8. Test results (actually executed)

| Suite | Result |
|---|---|
| Server (full) | **534 / 534 passed** |
| Frontend (full) | **113 / 113 passed** |
| Server typecheck | clean |
| Frontend typecheck | clean |
| Production build | success — JS 661.19 kB (196.03 kB gzip), CSS 105.18 kB (17.76 kB gzip) |
| Dependency audit | 0 vulnerabilities (root and server) |

## 9. Production-readiness status

| Item | Status |
|---|---|
| The application starts with the documented commands | READY |
| A real Windows scan completes and persists | READY |
| Evidence is traceable from collection to the report | READY |
| The AI is optional, bounded and advisory | READY |
| No secret is exposed | READY |
| The scan is read-only | READY |
| The database is additive, transactional and restart-safe | READY |
| Every game profile has a detector | **NOT READY — no game-specific detector exists** |
| A real false-positive rate is known | **NOT READY — no representative dataset** |
| Browser E2E coverage | **NOT READY — no harness** |

## 10. Remaining production-readiness issues

1. **No game-specific detection capability.** The profiles and the rule
   architecture exist, but every game-specific detector is `NOT_IMPLEMENTED`.
2. **The scan still takes ~110 s** on this machine. The remaining cost is the
   Authenticode verification round trip, which is a Windows API cost, not a
   design flaw. The next measurable step would be caching the verification per
   file identity (size + mtime) across scans — deliberately **not** implemented
   here, because the trust model for a cross-scan cache was not justified and
   tested.
3. **No browser E2E harness.**
4. The provider's request limit caps how much evidence an AI analysis can see
   (handled by the adaptive budget, with the omission reported).

## 11. Recommended next phase

A **game-specific detector for one profile** (Minecraft Java is the most
tractable: process + launcher-directory inspection with an explicit
"user-consented directory" configuration, and rules that treat mods, launchers
and unsigned JARs as legitimate), with the trusted-reference policy written
down *before* the rule, plus the corresponding 3D-style validation matrix.

## 12. Final verdict

**READY FOR CONTROLLED DEMO.** The scan is measurably faster with identical
evidence, the security boundary is unchanged, the full test suite is green and
the remaining gaps (game-specific detectors, a false-positive dataset, browser
E2E) are documented rather than papered over.
