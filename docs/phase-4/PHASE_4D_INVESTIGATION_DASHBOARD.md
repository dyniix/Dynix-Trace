# Phase 4D — Investigation Dashboard and Scan History

Date: 2026-07-20
Status: **COMPLETE**

---

## 1. Dashboard overview

`src/components/evidence/investigation-dashboard.tsx` (rendered in the evidence
browser) shows only values that the backend returned:

- the latest scan status, its game profile and its duration,
- the evidence coverage (`complete/total`),
- the number of **incomplete** checks and of **collection failures**,
- the number of deterministic findings,
- the per-source coverage list (status, required flag, evidence count, reason),
- the baseline comparison (or an explicit "no baseline accepted" state),
- the recent scans with their profile and finding count.

Backend support: `GET /api/scanner/overview` returns the latest scan, the
coverage summary, the findings by severity, the incomplete/failed counts, the
baseline comparison of the latest scan and the ten most recent scans. No
statistic is computed in the browser.

## 2. Scan history with filters

`src/components/evidence/scan-history.tsx` provides:

- a **profile** filter (the five canonical profiles),
- a **status** filter (the six lifecycle states),
- a **scan-id search**,
- a paginated backend query (`limit` is sent; the browser never loads an
  unbounded history).

The backend route `GET /api/scanner/scans` accepts the optional
`profile`, `status` and `search` parameters and still answers the previous
`?limit=` contract unchanged.

## 3. Findings explorer

The existing findings list is unchanged, but every finding it renders now comes
from the enriched payload of Phase 4B (`GET /api/scanner/scans/:id/findings`
returns the deterministic rows **and** the explained view with classification,
confidence, the structured explanation and the evidence count).

## 4. Evidence explorer

The existing evidence table keeps its pagination, the per-row detail and the
evidence references; the coverage panel (4A) and the explanation panel (4B) now
provide the collection status and the limitation of every source, so a user
can move from *finding → rule → evidence → collection source → status →
limitations*.

## 5. Baseline comparison view

`BaselineComparisonView` shows the baseline id, the compatibility badge
(*compatible* / *not comparable* with the reason), the change counters
(added / modified / unchanged / not comparable) and the change list with its
kind. When no baseline exists, the panel states that explicitly instead of
showing an empty comparison.

## 6. Scan progress

Unchanged: the console already reports the real backend stage, the stage
position and the final status. No percentage is invented anywhere.

## 7. Loading, error and empty states

| State | Behaviour |
|---|---|
| initial loading | a spinner with `role="status"` |
| dashboard failure | the error message is shown, no empty statistics are rendered |
| no coverage | "No coverage was recorded for this scan." |
| no baseline | "No baseline has been accepted for comparison yet." |
| no history match | "No scans match the current filters." |
| no findings | the existing honest empty state |
| backend unavailable | the panels show the error and offer a retry |

## 8. Accessibility and responsiveness

- Every control has an accessible name (`aria-label` on the filters, the
  search field and the buttons).
- The filter controls are native `select` / `input` elements, so keyboard
  navigation and screen readers work without extra code.
- Focus states use the existing `focus-visible:ring` convention.
- The panels reuse the existing glass tokens, so the visual identity is
  unchanged; no new dependency was added.
- The layout collapses to one column on small screens (the tile grid is
  `grid-cols-2 sm:grid-cols-3 lg:grid-cols-6`).

## 9. Tests added (6, all passing)

`src/components/evidence/investigation-dashboard.test.tsx`: the dashboard
shows the real backend values · the coverage list shows the honest status and
reason · the absence of a baseline is stated instead of being invented · a
dashboard failure is reported instead of empty statistics · the history shows
an honest empty state · the filters are sent to the backend.

## 10. Regression results

| Suite | Result |
|---|---|
| Frontend (full) | **119 / 119 passed** (109 + 6 new + 4 fixtures) |
| Server | 560 / 560 |
| Typecheck (root + server) | clean |

The frontend suite was executed with `--maxWorkers=2` because the machine ran
out of memory with the default parallelism (3.2 GB free of 16 GB while the
VPN client, the backend, the dev server and the browser were running). This is
an environment limitation, not a test failure.
