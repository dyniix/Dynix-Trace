# Phase 3C — AI-Powered Game-Specific Analysis and Evidence-Based Detection Intelligence

Date: 2026-07-20
Status: **READY for Phase 3D — the AI is now game-aware, still strictly advisory**

---

## 1. Prerequisite verification (3A + 3B)

- **3A**: the profile is validated by the backend, persisted with the scan,
  returned by every scan endpoint and the investigation report, and historical
  scans keep `gameProfile = null` (the real database still shows 26 such
  scans).
- **3B**: the versioned profile registry, the game-scoped rule registry,
  `ruleSetVersion` and `gameProfile` on every finding, and the `gameCoverage`
  report section are all in place and covered by 15 + 12 tests.

Both were re-verified before this phase changed anything.

## 2. AI context changes

New module `server/src/ai/game-context.ts` builds the **game context** from
the persisted scan and the versioned profile registry:

| Field | Source | Never |
|---|---|---|
| `profile`, `displayName`, `category`, `environment` | the scanned job + the registry | inferred from evidence |
| `applicableRuleIds`, `notImplementedRuleIds` | the registry | invented |
| `implementedCapabilities` / `unavailableCapabilities` | the registry, with `IMPLEMENTED` / `NOT_IMPLEMENTED` / `NOT_INSPECTED` / `BLOCKED` | claimed as checked |
| `falsePositiveConsiderations` | the registry (e.g. "an installed emulator is normal software and is never a finding by itself") | ignored |
| `unsupportedDetectionCategories` | the registry | speculated about |
| `notInspectedStatement` | a fixed sentence the model must reuse for a missing inspection | reworded into a clean result |

The context travels inside the existing request (`gameContext`), next to the
evidence, the deterministic findings, the trusted guidance and the coverage
notes. The system prompt (`prompts/finding-analysis.md`, version 1) gained a
"Game context" section that tells the model to state `NOT_INSPECTED` for a
capability it could not check, to weigh the listed false positives, and never
to speculate about the unsupported categories.

The context is **compacted** before it leaves the machine (identifiers, status
and a short reason; the long prose stays in the local registry).

## 3. Response-schema changes (incremental)

The existing strict contract was extended, not replaced:

- request: optional `gameContext`;
- finding-analysis result: optional `gameProfile` and
  `potentialFalsePositives[]`; everything else (advisory flag, certainty
  scale, categorised statements, evidence/finding ids, next steps, coverage
  limitations, disagreements) is unchanged.

**New safety rule:** if the model answers with a `gameProfile` that differs
from the scanned profile, the response is rejected with `INVALID_AI_RESPONSE`
(502) — the AI may not answer for another game.

## 4. Game-specific analysis profiles

The per-profile guidance is the registry data itself: the applicable rules,
the implemented capabilities, the false-positive considerations and the
unsupported categories. There is no second, parallel prompt per game, so a new
profile cannot drift away from the deterministic rule set.

| Profile | The model is told |
|---|---|
| `free_fire`, `bgmi`, `call_of_duty_mobile` | the emulator is normal software, an emulator process is not a finding, a version mismatch is a coverage limitation, memory inspection and game-file rules are not implemented |
| `minecraft_java` | mods, launchers, dev tools and unsigned JARs are legitimate and are never findings on their own; no game directory, mod or JAR inspection exists |
| `valorant` | the anti-cheat internals are not accessible and are `BLOCKED`; overlays and capture tools are legitimate; no kernel-level claim is possible |

## 5. Evidence validation (unchanged, now stricter)

- Evidence IDs are validated against the records that were actually sent.
- Finding IDs are validated against the findings of that scan. **Fixed during
  this phase:** an empty allow-list (a scan without findings) previously kept
  every invented finding id; now an unknown id is always removed and reported
  as an uncertainty.
- Cross-scan references are impossible: the allowed set is built from the
  scan's own evidence.

## 6. Prompt-injection protections

Unchanged from 2D.1 and re-verified: the trusted instructions live in the
system message, every collected string travels as structured JSON in the user
message, the redactor scrubs credential shapes and profile paths, the payload
is size-bounded, and the model can never execute anything.

## 7. Privacy and external data handling

- The payload is a bounded, redacted selection (≤ 15 000 characters).
- **New in this phase — an adaptive request budget.** The provider rejects an
  oversized request (HTTP 413, observed live). The pipeline now measures the
  serialized request and shrinks the *evidence selection* deterministically
  (6 000 → 4 000 → 2 500 → 1 500 → 800 characters) until it fits, reporting
  the omission instead of failing. Before this change a 26 kB request was
  rejected by the provider with 413.
- No API key, no file contents, no unrelated command lines, no credentials.

## 8. Provider resilience

Unchanged and re-verified: 429 (± `Retry-After`), daily quota, 401/403,
timeouts, model-not-found, malformed responses, cancellation, invalid
references and an unavailable provider all fail the *analysis* only. The
deterministic scan, its findings and the report stay usable, and the failed
analysis is stored with its error code.

## 9. UI integration

The AI interpretation panel now shows the potential false positives the analyst
raised, next to the existing sections (observations, alternatives,
uncertainties, coverage limitations, next checks, flagged disagreements) and
the "advisory only" label. Nothing changed in the visual system.

## 10. Tests added

`server/tests/ai-game-analysis.test.ts` (9 tests): the game context carries
the profile and its limits; an unknown profile stays unknown; the request
carries the context; an answer for a different profile is rejected; a matching
profile is accepted and the false positives are kept; invented evidence and
finding references are removed; a malformed response is rejected and the scan
survives; an unavailable provider never touches the scan; the payload contains
no key.

## 11. Full regression results

| Suite | Result |
|---|---|
| Server (full) | **526 / 526 passed** |
| Frontend (full) | **113 / 113 passed** |
| Server typecheck | clean |
| Frontend typecheck | clean |
| Production build | success — JS 661.19 kB (196.03 kB gzip), CSS 105.18 kB (17.76 kB gzip) |

Two real defects were fixed while making the suite reliable:

1. **Non-deterministic evidence order.** The emulator file collector pushed
   its records from concurrent workers into one array, so the order depended
   on completion timing (this produced a flaky test). Records are now
   collected per selection index and sorted, so the evidence order is
   deterministic.
2. **Non-hermetic tests.** A partial scanner override in the test helper
   silently ran the *real* Windows collectors, which made unit tests depend
   on machine speed. An explicit override now means "hermetic unless you say
   otherwise" — production wiring is unchanged.

## 12. Live provider result (real scan, real provider)

Real scan `scan-mvgvz5c4-09e78b` (profile `minecraft_java`), analysed with
the configured Groq model:

```
AI_MS=4214  STATUS=COMPLETED
PROFILE=minecraft_java  CERTAINTY=INSUFFICIENT_EVIDENCE
FALSE_POSITIVES: Unsigned wallpaper plugin is legitimate software |
                 Missing emulator paths prevent file integrity checks
COVERAGE: Emulator file integrity could not be assessed |
          Baseline comparison was skipped
SUMMARY: Scan completed with warnings. No deterministic findings. Baseline
         comparison skipped due to missing emulator paths. One unsigned
         process observed.
```

The model used the registry's false-positive guidance, named the missing
coverage, stayed at `INSUFFICIENT_EVIDENCE` and produced no cheating verdict.

## 13. Known limitations

1. The AI sees a bounded subset of the evidence; the omission count is always
   reported, but a large scan is analysed from a subset.
2. The provider's request limit is the binding constraint on how much
   evidence can be sent; the adaptive budget handles it by shrinking the
   selection, not by pretending.
3. The analysis is still produced by a general-purpose model with game-aware
   *context*, not by a game-specific model or a fine-tuned prompt.
4. No game-specific collector exists, so the game context mostly states what
   is **not** covered. That is the honest position until 3D/3E add real
   detectors.

## 14. Capabilities that remain unimplemented

- Game-specific collectors and rules (see the 3B registry).
- Any memory, kernel or anti-cheat-internal access — out of scope by design.
- A per-game model or prompt; the existing shared prompt with game context is
  used.

## 15. Readiness for the next phase

**READY for Phase 3D (detection validation and benchmarking).** The
deterministic engine is game-scoped and versioned, the AI is game-aware and
still advisory, the evidence order is deterministic, the tests are hermetic,
and the whole regression suite is green.
