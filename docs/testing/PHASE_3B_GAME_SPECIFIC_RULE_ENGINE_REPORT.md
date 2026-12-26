# Phase 3B — Game-Specific Detection Architecture and Deterministic Rule Engine

Date: 2026-10-20
Status: **READY for Phase 3C — with the honest limitation that no game-specific
cheat detector is implemented**

---

## 1. Phase 3A verification (prerequisite)

Phase 3A was re-verified before this phase began:

- `POST /api/scanner/scans` requires a profile from the strict allowlist and
  rejects everything else with `VALIDATION_ERROR`;
- the profile is persisted (`scanner_jobs.game_profile`), returned by the scan,
  scan detail, history, cancel and the investigation report;
- the real database migrated additively (migration v3) and **all 26** historical
  scans keep `gameProfile = null` (unknown, never guessed);
- the profile is displayed in the console footer and the report metadata.

## 2. Architecture changes

| New module | Purpose |
|---|---|
| `server/src/scanner/game-profiles.ts` | The centralized, versioned **profile registry**: for each of the five profiles the display name, category (`android-emulator` / `desktop`), the environment, the required and optional evidence categories, the applicable rule ids, the not-implemented rule ids, the capability list with its status, the known false-positive risks and the unsupported detection categories. |
| `server/src/scanner/analysis/game-rule-registry.ts` | The **versioned, game-scoped rule registry**: `selectRuleSet(rules, profile, collectedCategories)` returns the rules that apply to the profile *and* whose required evidence was actually collected, plus the rules skipped for missing evidence and the unavailable capabilities. `gameCoverage(profile)` produces the honest coverage answer. |

Extended:

- `FindingRule` now carries `ruleSetVersion`, `applicableGameProfiles` and
  `requiredEvidenceCategories`.
- The shared rules R1–R3 (`masquerading-system-binary`,
  `unsigned-executable-user-location`, `executable-in-temp-location`) declare
  `applicableGameProfiles: null` (shared) and `requiredEvidenceCategories:
  ["processes"]`. **Their behaviour is unchanged.**
- The `Finding` contract now carries `gameProfile` and `ruleSetVersion`; the
  orchestrator stamps them on every finding (including integrity findings).
- The investigation report gained a `gameCoverage` section.

## 3. Game profile behaviour

| Profile | Category | Implemented | Explicitly not implemented / blocked |
|---|---|---|---|
| `free_fire` | android-emulator | shared Windows modules + emulator discovery | emulator memory inspection, game-specific file rules |
| `bgmi` | android-emulator | same | same |
| `call_of_duty_mobile` | android-emulator | same | same |
| `minecraft_java` | desktop | shared Windows modules | mod-loader inspection, game-directory inspection, JAR integrity |
| `valorant` | desktop | shared Windows modules | client integrity, anti-cheat tampering (**BLOCKED**), injection/overlay detection |

The emulator version policy is treated as a **coverage** fact, never a verdict:
a `VERSION_MISMATCH` installation is reported as a compatibility limitation.

## 4. Rule registry and versioning

- `GAME_RULE_SET_VERSION = "1.0.0"`, `GAME_PROFILE_REGISTRY_VERSION = "1.0.0"`.
- The rule-set version is persisted on every finding
  (`scanner_findings.rule_set_version`, migration v4) together with the profile
  (`scanner_findings.game_profile`), so a result can always be explained by
  the rule version that produced it.
- A rule is applied only when it is explicitly applicable to the scan's
  profile **and** the evidence categories it requires were collected. A rule
  that is skipped for missing evidence is reported in
  `skippedForMissingEvidence` — it is never evaluated against incomplete
  evidence.
- No rule is duplicated per game: the shared collectors and rules are reused;
  only applicability is declared per profile.

## 5. Rules implemented

**No new detection rule was added.** The implemented rule set is still R1–R3
plus the version-aware integrity engine, because:

- there is no verified Free Fire / BGMI / COD Mobile reference to state a
  file rule against, and inventing a signature is explicitly forbidden;
- Minecraft Java legitimately supports mods, launchers and development
  tooling, so "unsigned JAR", "mod present" or "mod loader present" would be a
  false-positive factory without a trustworthy reference;
- the Valorant client is protected, and its internals are not accessible
  through supported user-mode inspection.

The honest result is a **coverage contract** for each profile, with the
un-implementable detectors marked `NOT_IMPLEMENTED` / `BLOCKED` and the
reasons stated.

## 6. Evidence requirements per rule

| Rule | Required evidence | Status |
|---|---|---|
| `masquerading-system-binary` (R1) | `processes` | implemented, shared |
| `unsigned-executable-user-location` (R2) | `processes` | implemented, shared |
| `executable-in-temp-location` (R3) | `processes` | implemented, shared |
| integrity comparison | `emulator-files` + `baseline` | implemented, shared |
| game-specific file rules (all profiles) | verified reference + documented criteria | **not implemented** — no trustworthy reference |
| emulator memory inspection | process memory access | **not implemented** — outside the read-only user-mode scope |
| anti-cheat tampering (Valorant) | protected internals | **blocked** — explicitly out of scope |

## 7. Rules intentionally not implemented

`emulator-memory-inspection`, `game-process-integrity` (all mobile profiles),
`minecraft-mod-loader-inspection`, `minecraft-game-directory-inspection`,
`minecraft-jar-integrity`, `valorant-client-integrity`,
`valorant-anticheat-tampering`, `valorant-injection-detection`.

Each one is registered in the profile registry with a status and a reason, so
the product can state what it does **not** cover.

## 8. Game isolation results

- Every scan has exactly one validated profile (or `null` for a historical
  scan).
- A profile-scoped rule never runs for another profile, and never runs at all
  when the scan has no profile.
- Shared evidence is reused, but rule applicability is declared explicitly.
- The same synthetic evidence produces the same shared-rule result for every
  profile (verified by a paired test) — the output is not forced to differ.
- Findings reference the correct scan id, profile and rule-set version.

## 9. Coverage status behaviour

The scanner's own module statuses (`COMPLETED`, `PARTIAL`, `SKIPPED`,
`UNAVAILABLE`, `FAILED`) are reused for the shared Windows modules. The
game-specific layer adds four values: `IMPLEMENTED`, `NOT_IMPLEMENTED`,
`NOT_INSPECTED`, `BLOCKED`.

- A missing emulator installation never becomes a successful emulator file
  scan: the capability is `NOT_INSPECTED` with the reason.
- An inaccessible game directory is never a clean result: no such inspection
  exists, so the capability is `NOT_IMPLEMENTED`.
- A profile with no applicable game rule never claims comprehensive coverage.
- The report explains what was inspected, what was skipped and why.

## 10. AI integration changes

**None.** The AI pipeline is unchanged and remains optional, advisory and
game-agnostic. It cannot create, change or upgrade a finding. Game-aware AI
context is Phase 3C.

## 11. Tests added

`server/tests/game-rule-engine.test.ts` (15 tests):

1. every profile has a complete, versioned definition,
2. the shared rules apply to every profile,
3. a rule whose required evidence is missing is not evaluated,
4. a profile-scoped rule never runs for another profile (or without a profile),
5. the shared collectors are reused, never duplicated per game,
6. an unsupported identifier never reaches the rule engine,
7. missing required evidence is reported, not silently ignored,
8. an inaccessible/unsupported capability is reported honestly,
9. the mobile profiles never claim memory inspection or game-file rules,
10. the desktop profiles never claim anti-cheat internals,
11. the coverage of an unknown profile is stated, not guessed,
12. cross-game isolation — identical evidence, identical shared-rule result,
13. findings carry the profile and the rule-set version of their scan,
14. the investigation report states the game coverage,
15. the applicable rule ids are the shared rule set.

## 12. Full regression results (actually executed)

| Suite | Result |
|---|---|
| Server (full) | **517 / 517 passed** (502 after 3A + 15 new) |
| Frontend (full) | **113 / 113 passed** |
| Server typecheck | clean |
| Frontend typecheck | clean |
| Production build | success — JS 660.50 kB (195.89 kB gzip), CSS 105.18 kB (17.76 kB gzip) |

## 13. Live verification

Real Windows scan `scan-mvgvz5c4-09e78b` with profile `minecraft_java`:
`COMPLETED_WITH_WARNINGS`, 0 findings, and the persisted report shows

```
coverage profile=minecraft_java name=Minecraft Java category=desktop ruleset=1.0.0
  process-inventory: IMPLEMENTED
  emulator-discovery: IMPLEMENTED
  trusted-baseline: IMPLEMENTED
  defender-posture: IMPLEMENTED
  startup-inventory: IMPLEMENTED
  minecraft-mod-loader-inspection: NOT_IMPLEMENTED
  minecraft-game-directory-inspection: NOT_IMPLEMENTED
  minecraft-jar-integrity: NOT_IMPLEMENTED
```

The real database now records migrations 1–4 and the new
`scanner_findings.game_profile` / `rule_set_version` columns.

## 14. Known limitations

1. **No game-specific detector exists.** The architecture, the isolation and
   the coverage reporting are in place, but the actual per-game detections are
   `NOT_IMPLEMENTED` because there is no trustworthy reference to state them
   against. A later phase can add a rule without touching the architecture.
2. The mobile profiles currently differ from the desktop ones only in their
   declared capabilities and false-positive notes — the shared collectors are
   the same.
3. The `emulator-file-inspection` capability is `NOT_INSPECTED` whenever no
   confirmed installation path exists; on this machine that is always the
   case.
4. The AI analysis is still game-agnostic (Phase 3C).

## 15. Features not implemented in this phase

- Game-specific collectors (mod directories, launcher profiles, game client
  integrity).
- Game-specific deterministic rules.
- Game-aware AI analysis prompts.
- Any kernel-level, memory-level or anti-cheat-bypass capability — explicitly
  out of scope.

## 16. Readiness for the next phase

**READY for Phase 3C.** The profile is persisted and validated, the rule
registry is versioned and game-scoped, findings carry their profile and rule
version, coverage is reported honestly, the AI pipeline is untouched and
optional, and every regression test still passes.
