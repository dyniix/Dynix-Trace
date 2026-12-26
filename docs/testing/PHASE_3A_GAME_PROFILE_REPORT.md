# Phase 3A — Persisted Game Profile Architecture

Date: 2026-10-20
Branch `main` · Commit `87c441d` (all Phase 2A–2E and 3A work uncommitted)
Status: **COMPLETE — verified, and the game selector now reaches the backend**

---

## 1. What was wrong before this phase

The full-application verification report
(`docs/testing/FULL_APPLICATION_TEST_REPORT.md`, §11) established that the
game target selected in the interface was **cosmetic**:

- `POST /api/scanner/scans` accepted a strictly empty body, so the target
  could not reach the backend;
- the Phase-2 `scanner_jobs` table had no game dimension;
- the deterministic rules R1–R3 and the integrity engine were game-agnostic;
- the Phase-1 legacy `scan_jobs.game_target` column allows only `free_fire`
  and is not used by the Phase-2 scanner at all.

Phase 3A therefore adds **profile identity and routing metadata only**. It
adds no cheat signature, no game-specific rule and no new collector, and it
does not change R1–R3.

---

## 2. Files modified

**Backend**
- `server/src/scanner/contracts.ts` — `SCAN_GAME_PROFILES` (the strict
  allowlist), `SCAN_GAME_CATEGORIES`, `scanGameProfileSchema`,
  `scanGameCategorySchema`, the new `scanRequestSchema` and the
  `gameProfile` field on `scanJobSchema`.
- `server/src/scanner/persistence.ts` — the `game_profile` column, the
  versioned migration runner (`SCANNER_SCHEMA_VERSION = 3`,
  `scanner_schema_migrations`), the idempotent `ALTER TABLE` migration and
  the read/write of the column.
- `server/src/scanner/ports.ts` — `StartScanResult.gameProfile`.
- `server/src/scanner/orchestrator.ts` — the validated profile is stored on
  the job and returned by `startScan` / `cancelScan`.
- `server/src/routes/scanner.ts` — the scan-creation body is validated and the
  profile is returned; the cancel response carries it too.
- `server/src/scanner/analysis/investigation-report.ts` — `gameProfile` in the
  report metadata plus a `methodology.gameProfileNote` that states plainly
  that the collectors and rules are still game-agnostic.

**Frontend**
- `src/lib/scanner-api.ts` — `SCAN_GAME_PROFILES`, the `ScanGameProfile`
  type, `ScanJob.gameProfile`, `StartScanResult.gameProfile`,
  `startScan(gameProfile)` and response validation of the returned profile.
- `src/lib/active-scan.ts` — the profile is part of the start request, kept
  in the store, and adopted from the backend on reload recovery.
- `src/data.ts` — every game target carries its canonical profile, plus
  `GAME_PROFILE_LABELS`.
- `src/components/ui/hero.tsx` — the confirmed target's profile is sent with
  the scan.
- `src/components/console/console-view.tsx` — the profile is shown in the
  console footer.
- `src/components/evidence/evidence-view.tsx` — the profile is shown in the
  report metadata card ("Unknown (pre-profile scan)" when it is not known).

**Tests**
- `server/tests/game-profile.test.ts` (new, 12 tests).
- `src/lib/active-scan-profile.test.ts` (new, 4 tests).
- Existing suites updated for the new request contract (the scan body now
  carries a profile).

---

## 3. Migration details

- **Additive and idempotent.** `ensureScannerSchema` first applies the
  `CREATE TABLE IF NOT EXISTS` schema, then runs the versioned migration
  list. Migration 3 checks `PRAGMA table_info(scanner_jobs)` and only then
  runs
  `ALTER TABLE scanner_jobs ADD COLUMN game_profile TEXT CHECK (game_profile IS NULL OR game_profile IN (…))`.
  Running it twice is a no-op.
- **Versioned.** A new table `scanner_schema_migrations (version, description,
  applied_at)` records every applied migration. The real database now shows
  versions 1–3 applied.
- **No history is rewritten.** The column is nullable, and every pre-existing
  row keeps `NULL`.
- **Policy for unknown historical profiles:** `NULL` means *unknown*. It is
  never guessed from a file name, a process name or a heuristic, and the
  interface shows "Unknown (pre-profile scan)" for such scans.
- **Real-database verification:** after the migration the real database
  contains the `game_profile` column, migrations 1–3 are recorded, and all
  **26** existing scans still read back with `game_profile = NULL` and their
  original status. No row was deleted or modified.

---

## 4. API contract changes

| Endpoint | Change |
|---|---|
| `POST /api/scanner/scans` | The body is now `{ "gameProfile": "<allowlist>" }` and **required**. A missing, malformed or unsupported identifier is rejected with `400 VALIDATION_ERROR` and a field-level detail. The response is `{ scan: { scanId, status, gameProfile } }`. |
| `GET /api/scanner/scans/:scanId` | `scan.gameProfile` — the persisted profile or `null` when unknown. |
| `GET /api/scanner/scans` (history) | every entry carries `gameProfile`. |
| `POST /api/scanner/scans/:scanId/cancel` | the response carries `gameProfile`. |
| `GET /api/scanner/scans/:scanId/investigation` | `report.gameProfile` plus `report.methodology.gameProfileNote`. |
| `GET /api/scanner/scans/:scanId/analysis` | unchanged; the analysis keeps working with a profile (the AI context is not yet game-aware — that is Phase 3C). |

Live verification on the running backend:

```
POST {"gameProfile":"free_fire"}              → 202  {"scan":{"scanId":"scan-mvgvgit0-c7f865","gameProfile":"free_fire"}}
POST {"gameProfile":"fortnite"}               → 400  VALIDATION_ERROR (expected one of "minecraft_java"|"call_of_duty_mobile"|"free_fire"|"bgmi"|"valorant")
POST {}                                       → 400  VALIDATION_ERROR
```

---

## 5. Frontend integration

- `GAMES` now maps every UI target to its canonical profile
  (`minecraft → minecraft_java`, `cod → call_of_duty_mobile`,
  `ff → free_fire`, `bgmi → bgmi`, `valorant → valorant`).
- The hero passes the confirmed target's profile to `startActiveScan`, which
  sends it in the request body and keeps it in the store.
- Reload recovery (`adoptRunningScan`) takes the profile from the persisted
  job, so a refreshed page shows the same target; a pre-profile scan shows
  `null` (unknown), never a guess.
- The console footer shows the running scan's profile; the evidence report
  metadata card shows the profile of the inspected scan.

---

## 6. Tests added

`server/tests/game-profile.test.ts` (12):

1. every supported identifier is accepted and persisted,
2. unsupported identifiers are rejected with a structured error,
3. a missing identifier is rejected,
4. malformed bodies are rejected,
5. the profile survives a backend restart,
6. a historical scan keeps an unknown profile,
7. the migration is additive, idempotent and preserves existing rows,
8. findings and evidence never cross scan or profile boundaries,
9. queue and cancellation behaviour is unchanged,
10. the AI analysis and the investigation report keep working with a profile,
11. a profile is never inferred from evidence,
12. the allowlist is exactly the five supported identifiers.

`src/lib/active-scan-profile.test.ts` (4): the selected profile is sent,
kept in the store, adopted from the backend after a reload, and left unknown
for a pre-profile scan.

---

## 7. Test results (actually executed)

| Suite | Result |
|---|---|
| Server (full) | **502 / 502 passed** (490 before this phase + 12 new) |
| Frontend (full) | **113 / 113 passed** (109 before + 4 new) |
| Server typecheck | clean |
| Frontend typecheck | clean |
| Production build | success — JS 660.50 kB (195.89 kB gzip), CSS 105.18 kB (17.76 kB gzip) |

No existing test was removed or weakened. The only changed assertion is the
one that documented the old empty request body; it now documents the profile
body instead, and the "no commands or paths" guarantee is still asserted
(including that a profile **plus** a `command` field is rejected).

---

## 8. Unresolved compatibility concerns

1. **The scan request is now stricter.** Any third-party client that posted
   an empty body will receive `400 VALIDATION_ERROR` with the allowed
   identifiers in the detail. This is intentional (the profile is required),
   but it is a breaking change for external callers.
2. **Historical scans stay profile-less.** They are reported as unknown
   everywhere, which is honest but means old history cannot be filtered by
   profile.
3. The Phase-1 legacy `scan_jobs.game_target` column still exists and is
   unused by the Phase-2 scanner. It was deliberately left alone: removing it
   would be a destructive migration for no benefit.

---

## 9. What remains game-agnostic (unchanged on purpose)

- The Windows collectors (process inventory, emulator discovery, emulator
  files, baseline comparison, Defender/Security Center, startup) are
  **Windows-wide** and are not specialised per game.
- The deterministic rules R1–R3 and the integrity engine are unchanged and
  game-agnostic.
- The AI analysis is unchanged: it is advisory, game-agnostic and cannot
  change a finding.
- The investigation report states this explicitly in
  `methodology.gameProfileNote`, so a persisted profile can never be
  mistaken for a game-specific detection capability.

**Phase 3A introduces profile identity and routing metadata — it does not
make the application detect game-specific cheats.** That work is Phase 3B
(rule architecture) and Phase 3C (game-aware AI analysis).
