# Phase 4C — Trusted Baselines and Change Detection

Date: 2026-07-20
Status: **COMPLETE**

---

## 1. Baseline lifecycle

| Step | Behaviour |
|---|---|
| Create | `POST /api/scanner/baselines` with `{scanId, confirmed, allowIncomplete?}`. The scan must exist and be `COMPLETED` / `COMPLETED_WITH_WARNINGS`; a failed or cancelled scan is refused with `SCAN_NOT_COMPLETE`. |
| Confirmation | `confirmed` must be `true`; otherwise `400 CONFIRMATION_REQUIRED`. A baseline is never created automatically. |
| Coverage gate | a required evidence source that did not complete blocks the creation with `409 INSUFFICIENT_COVERAGE` unless the caller passes the explicit `allowIncomplete` exception. |
| No silent replacement | an active baseline already exists → `409 BASELINE_EXISTS`. The operator must retire it explicitly. |
| Retire | the baseline moves to `RETIRED` with a timestamp; the history stays. |
| View | `GET /api/scanner/baselines` lists the active baseline; `GET /api/scanner/scans/:id/baseline-comparison` returns the comparison of a scan against the active baseline. |

The baseline records: source scan id, game profile, profile schema version,
rule-set version, collector versions, the coverage limitations of the source
scan, the creation time and the entry count.

## 2. Baseline content (attributes only — never file content)

`BaselineEntry` holds the comparison attributes and nothing else:

- key and kind (`file`, `emulator-installation`, `startup-entry`,
  `security-observation`),
- canonical path within the approved scope,
- size, modification time, SHA-256, Authenticode status,
- product name and version,
- a small attribute map (for example the emulator family).

**No file is copied into the baseline**, no command line and no personal
document content is stored.

## 3. Change classification

`server/src/scanner/analysis/baseline-comparison.ts` classifies differences
deterministically:

| Kind | When |
|---|---|
| `UNCHANGED` | every recorded attribute is identical |
| `MODIFIED` | an attribute differs and the rule-set version is unchanged |
| `COLLECTOR_OR_SCHEMA_CHANGED` | an attribute differs **and** the rule-set version changed — the difference may be a schema change, not a change on disk |
| `NEWLY_OBSERVED` | the item is not in the baseline and every expected source was collected |
| `NO_LONGER_OBSERVABLE` | the item is in the baseline and every expected source was collected, but the item was not observed |
| `UNABLE_TO_COMPARE` | at least one expected source was **not** collected — the difference is not evaluated |
| `ADDED` / `REMOVED` | reserved for an explicit, source-verified removal or addition |

**A file that disappears is never classified as deleted when a collector
failed or a location became inaccessible** — it becomes `UNABLE_TO_COMPARE`
or `NO_LONGER_OBSERVABLE`, and the limitation states that a missing item is
not evidence of deletion or tampering.

## 4. Comparison rules

- Only the **active** baseline of the **same game profile** is compared; a
  different profile is reported as *not comparable* with the reason.
- The source scan id, the baseline id and the rule-set versions are preserved
  in the comparison record.
- The comparison is deterministic: the entries are sorted by key, the changes
  are stable and duplicates are impossible (the change id is derived from the
  scan id and the entry key).
- The comparison is stored (`scan_baseline_comparisons`) and can be retrieved
  again for the same scan and baseline.

## 5. A difference is never a verdict

Every change carries:

- an `explanation` that states what was compared,
- `alternativeExplanations` (for example *"A legitimate update, repair or
  configuration change produces the same observation."*),
- `limitations` (for example *"A modified attribute is an observation, not a
  verdict."*).

## 6. Database migrations

- Migration **v6** creates `scan_baselines`, `scan_baseline_entries` and
  `scan_baseline_comparisons` — additive only.
- The baseline id is `baseline:<scanId>`, the comparison id is
  `comparison:<baselineId>:<scanId>`; both are primary keys, so a repeated
  request updates the same row instead of creating a duplicate.
- Writes use one transaction: the baseline row, its entries and the
  comparison payload are written or rolled back together.
- No historical scan record is deleted or rewritten.

## 7. Tests added (9, all passing)

`server/tests/phase-4c-baseline.test.ts`: an unchanged entry is unchanged · a
changed attribute is a modification, not a verdict · a missing item is not
reported as removed when a source was not collected · a new item is newly
observed, not an accusation · a different profile is not comparable · the
summary counts every change kind · a baseline needs an explicit confirmation ·
a confirmed baseline is created, listed and refuses a silent replacement · a
baseline cannot be created from a scan that did not finish.

## 8. Known limitations

- The baseline currently captures the **file and emulator-installation**
  attributes that a scan produced. Startup and security observations can be
  stored (the `kind` vocabulary allows them) but are not yet collected into
  a baseline.
- The comparison is against the *active* baseline only; multiple named
  baselines are not yet supported.
- There is no cryptographic integrity proof for the baseline rows. The threat
  model is the local user and the local database; claiming tamper-proofing
  would be inaccurate.
