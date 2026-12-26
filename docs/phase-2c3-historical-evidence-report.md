# Phase 2C.3 — Historical Evidence Correlation & Change Tracking

Date: 2026-10-20
Status: **COMPLETED**

## Scope

Compare a completed scan with the newest earlier compatible completed scan and
persist explainable differences across four persistent evidence domains:

- emulator installations
- inspected emulator files
- startup / persistence entries
- Windows security observations

Process presence is excluded because running processes are ephemeral. No AI
call, finding, verdict or new scan lifecycle stage was introduced.

## Implementation

### Compatibility and selection

- Baseline must be `COMPLETED` or `COMPLETED_WITH_WARNINGS`.
- Platform and collector provenance must match exactly.
- Scanner versions must have the same major/minor; non-numeric versions require
  exact equality.
- `findPreviousCompletedScan` selects the newest qualifying job before the
  current scan, skipping failed, cancelled and running scans.

### Matching and safeguards

- **Installations:** family + normalized install path, registry-key fallback;
  an unlocated single-per-family installation may pair with a limitation.
  Duplicate identities emit `AMBIGUOUS_MATCH` and suppress all
  appeared/disappeared claims.
- **Files:** matched installation + relative path. Only the intersection is
  compared; differing inspected sets are `COLLECTION_SCOPE_CHANGED`, not file
  creation/deletion. Hash changes require computed hashes on both sides.
  Signature changes require a verification result on both sides. Absent →
  readable is a first observation.
- **Startup:** source, category, entry type, name and location. Add/remove
  claims require the source to be `AVAILABLE` in both scans and no collection
  cap. Unavailable sources are not removals.
- **Security:** category, source and label, with source availability checked on
  both sides. Exclusion additions/removals are configuration changes, never
  maliciousness claims.
- **Bounds:** snapshots load at most 1,000 records per collection; at most
  1,000 changes are stored. Truncation is explicit and downgrades `COMPLETE`
  to `PARTIAL`.

### Persistence and orchestration

- Additive tables: `scan_history_comparisons`, `scan_history_changes` and scan
  indexes. No destructive migration.
- Comparison IDs are deterministic (`<scanId>:history`). Saving is idempotent
  and replaces the scan's change snapshot in one transaction.
- Comparison runs after evidence persistence during `FINALIZING`, before the
  terminal job update. It does not add a progress stage.
- Failures are isolated as the `HISTORY_COMPARISON_FAILED` warning; current
  evidence remains available and the scan still terminates normally.

### API and frontend

- `GET /api/scanner/scans/:scanId/history?limit=&offset=` returns
  `{ comparison, changes, count, limit, offset }`; limit defaults to 100 and is
  capped at 500, offset is bounded at 1,000,000.
- The evidence browser adds a Historical changes panel with comparison and
  domain status, previous scan metadata, change cards, explanations,
  alternatives, limitations, evidence IDs and links to the related panels.
- Honest UI states cover `NO_HISTORY`, `INCOMPATIBLE`, complete empty
  comparison, incomplete empty comparison, load error/retry, truncation and
  load-more paging. No change is styled as a cheating result.

## Verification

### Automated

- `server/tests/scanner-history.test.ts`: **31 / 31 passed**.
- Full server suite: **366 / 366 passed**.
- Frontend suite: **90 / 90 passed** after adding history-panel and client
  tests.
- Server and frontend typechecks: clean.
- Production build: successful; JS 625.24 kB (189.23 kB gzip), CSS 100.59 kB
  (17.29 kB gzip); existing chunk-size advisory only.

Covered cases include identical observations, first scan, version change,
installation appearance/disappearance/ambiguity, file hash change, incomplete
hash, VALID → INVALID signature, first observation, unavailable file, scope
change, startup add/change/remove, unavailable source, task cap, security
value/exclusion change, unavailable security source, incompatible
platform/provenance/version, failed/cancelled baseline,
`COMPLETED_WITH_WARNINGS` baseline, redaction, deterministic capping,
idempotent persistence across reopen, previous-scan selection, failure
isolation and the automatic API/pagination flow.

### Real Windows verification

- Baseline scan: `scan-mvgh4l7o-99e80c` (`COMPLETED_WITH_WARNINGS`, 219
  processes, 0 findings).
- Compared scan: `scan-mvgh8te4-b51963` (`COMPLETED_WITH_WARNINGS`, 218
  processes, 0 findings).
- Result: `PARTIAL`; previous scan selected automatically; 2 installations
  matched; 105 startup entries evaluated; 26 security observations compared;
  **1** change — an `AMBIGUOUS_MATCH` for three same-named scheduled-task
  records. The 100-action task cap prevented addition/removal claims.
- Domains: installations `COMPLETE`, startup `PARTIAL`, security `COMPLETE`,
  files `NOT_COLLECTED` (no confirmed emulator install path).
- The comparison and its single change were returned unchanged after stopping
  and restarting the backend on the same database.
- Full scans took ~162–168 s each, consistent with the existing sequential
  metadata cost; no scan data was fabricated.

## Safety

- Read-only: no process termination, file/registry/task/security modification,
  excluded-file access or discovered-binary execution.
- First observations, absent baselines, unavailable evidence, ambiguous
  matches, collection-scope changes and historical differences are not proof of
  cheating.
- Historical evidence never creates findings or calls AI.
- The existing AI config and scanner database were preserved.

## Known limitations

- Added/removed claims are suppressed when a startup cap is reached or either
  source is unavailable.
- File comparison is limited to the intersection of inspected relative paths.
- Installations without stable path/registry identity can only be matched when
  unambiguous; otherwise they remain ambiguous.
- The database does not cryptographically prove both scans came from the same
  physical machine; this is stated in the comparison limitations.
- No supported 5.4 emulator is installed on this machine, so real file/history
  behavior for that family remains fixture-tested.
