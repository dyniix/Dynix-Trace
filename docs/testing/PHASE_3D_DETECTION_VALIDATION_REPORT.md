# Phase 3D — Detection Validation, Benchmarking and Coverage Verification

Date: 2026-07-20
Status: **COMPLETE — with the honest conclusion that only the shared, game-agnostic
rules are implemented**

---

## 1. Prerequisite verification

| Prerequisite | Status | Evidence |
|---|---|---|
| Phase 3A — persisted game profiles | VERIFIED | the profile is validated, persisted, returned by every scan endpoint and the report; historical scans keep `null` |
| Phase 3B — game-scoped rule architecture | VERIFIED | versioned registry, rule selection by profile + collected evidence, findings carry profile + rule-set version |
| Phase 3C — game-aware AI analysis | VERIFIED | the request carries the game context; an answer for another profile is rejected; the live provider produced a `minecraft_java` analysis with the registry's false-positive guidance |

## 2. Per-game capability matrix

| Profile | Collectors | Evidence categories | Deterministic rules | AI analysis | Implemented detectors | Not implemented / blocked |
|---|---|---|---|---|---|---|
| `free_fire` | shared Windows + emulator discovery | processes, emulators, security, startup, history | R1, R2, R3, integrity | yes (game context) | **shared only** | emulator memory, game-file rules |
| `bgmi` | same | same | same | same | **shared only** | same |
| `call_of_duty_mobile` | same | same | same | same | **shared only** | same |
| `minecraft_java` | shared Windows | processes, security, startup, history | same | same | **shared only** | mod loader, game directory, JAR integrity |
| `valorant` | shared Windows | processes, security, startup, history | same | same | **shared only** | client integrity, anti-cheat tampering (`BLOCKED`), injection/overlay |

**No game has a game-specific detector.** The architecture is ready for one;
the detectors themselves are `NOT_IMPLEMENTED` because no trustworthy
reference exists to state them against.

## 3. Implemented rule inventory

| Rule | Required evidence | Severity | What it actually matches |
|---|---|---|---|
| `masquerading-system-binary` (R1) | processes | high | a well-known system binary name running from outside the system directory |
| `unsigned-executable-user-location` (R2) | processes | high | `UNSIGNED`/`INVALID` signature in a user-writable location |
| `executable-in-temp-location` (R3) | processes | medium | an executable running from a temp root |
| integrity comparison | emulator files + baseline | medium/info | digest difference against a **verified** reference, or an explicit "unverified" observation |

## 4. Synthetic fixture inventory

`server/tests/detection-validation.test.ts` uses clearly synthetic process
evidence (never presented as evidence from this machine): a signed system
binary, an unsigned binary in a user-writable path, a masquerading system
binary outside the system directory, a temp-directory executable, an
inaccessible process, and a deterministic repeat.

## 5. Positive / negative / incomplete results

| Scenario | Status | Result |
|---|---|---|
| Signed executable in a system directory | PASS | no finding |
| Unsigned executable in a user-writable path | PASS | one finding, linked to the evidence id, with the limitation "an unsigned binary is not necessarily malicious" |
| Masquerading system binary outside the system directory | PASS | one finding (`masquerading-system-binary`) |
| Executable in a temp directory | PASS | one finding (`executable-in-temp-location`) |
| Incomplete evidence (no path, no metadata) | PASS | **no finding** — missing evidence never becomes a positive result |
| Determinism (same input twice) | PASS | identical findings |
| Same evidence under different profiles | PASS | identical findings — the output is not forced to differ |

## 6. False-positive validation

| Risk | Status | Result |
|---|---|---|
| An unsigned file alone is called cheating | PASS | never; the rule only reports a location + signature observation with an explicit limitation |
| A mod loader / mod / unsigned JAR is called cheating | PASS | no such rule exists; the profile lists it as a false-positive consideration and the capability is `NOT_IMPLEMENTED` |
| An installed or running emulator is called cheating | PASS | no such rule; the profile states it is never a finding by itself |
| A Defender exclusion is called cheating | PASS | no such rule; exclusions are evidence only |
| An unknown file/process name is called cheating | PASS | no such rule; R1 requires a *known system binary name* outside the system directory |
| A version mismatch is called cheating | PASS | it is a coverage limitation in the discovery result, not a finding |
| Missing evidence read as positive evidence | PASS | verified by the incomplete-evidence scenario |

**No real-world false-positive rate is claimed** — there is no representative
labelled dataset for this machine, only the synthetic fixtures above.

## 7. Incomplete-evidence behaviour

- A process without a readable path produces no finding.
- An unavailable hash or signature produces an explicit field status, never a
  "clean" value.
- A missing emulator installation path leaves the file module `PARTIAL` with
  the reason; the baseline module is `SKIPPED` with the reason.
- A cancelled or failed scan never reports a complete result.

## 8. Evidence traceability

Collected evidence → normalization → applicable rules → finding → (AI
interpretation) → investigation report → SQLite → frontend was verified
end to end:

- every finding references the real evidence id (`scan-1:process:…`) that
  exists for that scan;
- the AI's invented evidence/finding references are removed and reported
  (a fixed defect in this phase);
- the report filters evidence ids against the persisted records;
- the frontend renders the deterministic explanation and the advisory
  commentary separately.

## 9. AI validation (mocked)

Covered in `server/tests/ai-game-analysis.test.ts` and
`server/tests/ai-integration-bdd.test.ts`: correct game context, unknown
profile, valid/invalid evidence references, malformed response, prompt
injection in metadata, rate limit, timeout, cancellation, provider
unavailable, AI disabled (the deterministic product keeps working).

## 10. Game-isolation results

- Each scan has exactly one validated profile.
- A profile-scoped rule never runs for another profile.
- Findings carry the profile and the rule-set version of their scan.
- The same evidence produces the same shared-rule result under every profile.

## 11. Live Windows validation

| Scan | Profile | Status | Processes | Findings | Duration |
|---|---|---|---|---|---|
| `scan-mvgqeq0r-8df2a2` | (pre-3A) | COMPLETED_WITH_WARNINGS | 231 | 0 | 212 s |
| `scan-mvgpippi-6d38b8` | (pre-3A) | COMPLETED_WITH_WARNINGS | 232 | 0 | 150.8 s |
| `scan-mvgvz5c4-09e78b` | `minecraft_java` | COMPLETED_WITH_WARNINGS | 0 | 0 | — |
| `scan-mvgxmjg5-09e55e` | `free_fire` | COMPLETED_WITH_WARNINGS | 249 | 0 | 109.5 s (after the 3E optimization) |
| `scan-mvgxs91f-f14cf2` | `bgmi` | COMPLETED_WITH_WARNINGS | 256 | 0 | 106.6 s |

Zero findings is a valid result: no implemented rule matched the evidence.
It does **not** establish the absence of cheating.

## 12. Performance measurements

See `docs/performance/PHASE_3E_BASELINE.md` for the per-stage baseline and
the before/after comparison of the optimization.

| Stage | Before | After |
|---|---|---|
| process inventory (metadata collection) | 137.1 s | **83.6 s** |
| total scan | 150.8 s | **109.5 s** |

## 13. Bugs discovered (and fixed)

1. Non-deterministic emulator-file evidence order (concurrent workers pushed
   into one array) — fixed by indexed collection.
2. Non-hermetic tests (a partial scanner override silently ran the real
   Windows collectors) — fixed in the test helper.
3. An invented finding id was kept when the scan had no findings — fixed in
   the AI reference filter.
4. A provider HTTP 413 for an oversized request — fixed with the adaptive
   request budget.

## 14. Automated test results

| Suite | Result |
|---|---|
| Server (full) | **534 / 534 passed** (526 + 8 new validation tests) |
| Frontend (full) | **113 / 113 passed** |
| Server + frontend typecheck | clean |
| Production build | success |

## 15. Remaining limitations

1. No game-specific detector exists for any of the five profiles.
2. The shared rules are generic Windows integrity rules; they are not
   "anti-cheat" rules and are not presented as such.
3. No real-world false-positive dataset exists, so no measured false-positive
   rate can be reported.
4. The live machine has no supported 5.4 emulator and no verified vendor
   baseline, so those paths stay fixture-tested.

## 16. Features not implemented

- Game-specific collectors and rules (per profile, see the matrix).
- Any memory, kernel or anti-cheat-internal access.
- A representative false-positive dataset.

## 17. Readiness

**READY for Phase 3E (performance and production readiness).** The detection
behaviour is verified, the evidence is traceable, the game isolation holds,
the live scans are honest, and the optimization is measured.
