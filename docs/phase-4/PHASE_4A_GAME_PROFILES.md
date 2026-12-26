# Phase 4A — Advanced Game Profiles and Evidence Coverage

Date: 2026-07-20
Status: **COMPLETE**

---

## 1. What changed

### A. Game-profile registry (schema v2)

`server/src/scanner/game-profiles.ts` is now the single source of truth. Each of
the five profiles declares:

| Field | Purpose |
|---|---|
| `id`, `displayName` | stable identifier and label |
| `category`, `platform` | `android-emulator` / `desktop`, `windows-android-emulator` / `windows-desktop-java` / `windows-desktop` |
| `schemaVersion`, `ruleSetVersion`, `registryVersion` | versioned definitions |
| `requiredEvidenceSources`, `optionalEvidenceSources` | which sources the profile needs and which are optional |
| `applicableCollectors` | which collectors may run for the profile |
| `applicableRuleIds`, `notImplementedRuleIds` | which rules run, and which are explicitly not implemented |
| `discoveryMethods` | how the installation is found (registry, known locations, process inventory) |
| `knownLimitations` | what the profile cannot do |
| `implementationStatus` | `SUPPORTED` / `PARTIAL` / `NOT_IMPLEMENTED` — honest per profile |
| `expectedScanScope` | what a scan of this profile actually covers |
| `compatibilityChecks` | the checks that decide whether the environment matches |
| `capabilities[]` | per capability: `COMPLETE` / `NOT_IMPLEMENTED` / `UNSUPPORTED` + reason |
| `knownFalsePositiveRisks`, `unsupportedDetectionCategories` | what must never be called cheating |

The definitions are served by `GET /api/scanner/game-profiles`, so the frontend
does not define a profile twice.

### B. Game selection reaches the real scan (verified, not assumed)

- `POST /api/scanner/scans` requires `{gameProfile}` from the allowlist;
  missing, malformed and unknown identifiers are rejected with
  `VALIDATION_ERROR` (400).
- The validated profile is stored in `scanner_jobs.game_profile` and returned by
  scan creation, scan detail, history, cancel and the investigation report.
- Historical records without a profile stay `null` (unknown) — never guessed.
- The UI sends the canonical identifier of the confirmed target; the
  `GAMES` table only carries presentation data (icon, order, label).

### C. Emulator-aware profiles

For every discovered emulator installation the coverage records the product,
the **actual** version, the target version, the install path (only when
verified), the detection method, the discovery status, the missing evidence and
the compatibility status (`SUPPORTED_TARGET` / `VERSION_MISMATCH` /
`UNVERIFIED` / `NOT_APPLICABLE`). A version mismatch is a coverage limitation,
never a verdict, and no path or signature is invented.

### D. Minecraft Java and Valorant — honest limits, no invented capability

| Profile | Status | Reason recorded |
|---|---|---|
| `minecraft_java` | `PARTIAL` | no game directory is configured and the process collector does not capture command lines, so launcher/mod/JAR metadata cannot be scoped. A mod, a launcher or an unsigned JAR is never classified as cheating. |
| `valorant` | `PARTIAL` | the anti-cheat internals are not accessible through supported user-mode inspection → the capability is `UNSUPPORTED`; no client-integrity reference exists → `NOT_IMPLEMENTED`. Nothing bypasses, reads or evades a protection. |

### E. Evidence coverage model (per source, not per module)

`server/src/scanner/analysis/coverage.ts` builds one record per evidence
source with: source id, label, status, required flag, start/completion
timestamps, duration, evidence count, failure reason, limitations and
profile-specific details. The status vocabulary is
`COMPLETE | PARTIAL | NOT_IMPLEMENTED | UNSUPPORTED | UNAVAILABLE |
PERMISSION_DENIED | FAILED | SKIPPED`.

Records are persisted in the additive table `scan_evidence_coverage`
(migration v5) and exposed by `GET /api/scanner/scans/:scanId/coverage`
together with a summary (`complete`, `partial`, `missing`, `failed`,
`requiredMissing`). A required source that did not complete is reported in the
scan feed as a warning — coverage is never presented as full.

### F. Profile isolation

- `isCollectorApplicable(profile, collector)` gates the emulator collectors:
  they run for the three emulator profiles and are skipped (with a recorded
  reason) for the desktop profiles.
- Rule selection by profile is unchanged and still enforced (Phase 3B).

## 2. Tests added (9, all passing)

`server/tests/phase-4a-profiles.test.ts`:
every profile declares the full metadata set · the registry is the single
source of truth (API) · the emulator collectors only apply to the emulator
profiles · the coverage model records a missing source instead of a clean
result · a desktop profile records the emulator sources as unsupported · the
coverage of a scan is persisted and exposed by the API · a missing scan has no
coverage · profiles never claim an unimplemented capability · a historical scan
without a profile stays unknown.

## 3. Regression results

| Suite | Result |
|---|---|
| Server (full) | **543 / 543 passed** (534 + 9 new) |
| Frontend | 113 / 113 (unchanged — no frontend change in 4A) |
| Server typecheck | clean |
| Production build | unchanged, still clean |

## 4. What is still not implemented (carried forward honestly)

- No game-specific **detector** exists for any profile (Phase 4B/4C address the
  model for rules and baselines, not the absence of trusted references).
- No Minecraft game-directory / mod / JAR collector: it needs an operator
  configuration and a documented reference, both of which do not exist yet.
- No Valorant client-integrity check: the client is protected and no trusted
  reference is available.
- The emulators are the only Android targets; other brands are out of scope.

## 5. Deliverables

- `server/src/scanner/game-profiles.ts` (registry v2)
- `server/src/scanner/analysis/coverage.ts` (coverage model)
- `server/src/scanner/contracts.ts` (coverage contract)
- `server/src/scanner/persistence.ts` (migration v5 + coverage persistence)
- `server/src/scanner/orchestrator.ts` (profile-gated collectors + coverage build)
- `server/src/routes/scanner.ts` (`/game-profiles`, `/coverage`)
- `server/tests/phase-4a-profiles.test.ts`
