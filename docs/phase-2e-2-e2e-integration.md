# Phase 2E.2 — Complete End-to-End Integration

Date: 2026-10-20
Status: **COMPLETE — the full workflow runs from a button press to an exported
report**

---

## 1. The verified workflow

```
hero INITIATE SCAN
  → POST /api/scanner/scans            (202, single queued job, duplicate lock)
  → orchestrator: process inventory → emulator discovery → file integrity
                  → baseline comparison → startup → security → history
  → deterministic rules R1–R3 + integrity findings
  → persisted evidence, findings, module status, history comparison
  → console stream (live events) + evidence browser
  → POST /api/scanner/scans/:id/analysis   (advisory, bounded, cancellable)
  → GET  /api/scanner/scans/:id/investigation?format=json|markdown
  → evidence browser: module status, AI interpretation, report, history
```

## 2. End-to-end evidence (real machine, mocked provider for determinism)

| Step | Result |
|---|---|
| Scan start | `POST /api/scanner/scans` → 202, one job, second start refused as duplicate while one is active |
| Collection | 226 processes, 2 emulator installations, 108 startup entries, 26 security observations |
| Module status | 7/7 modules recorded with real statuses and durations |
| Findings | 0 deterministic findings (no verified baseline, nothing else matched) |
| History | compared with the previous completed scan → `PARTIAL`, 1 change |
| Report | `report:<scanId>:v1`, `PARTIAL`, generated in 32 ms, 19 limitations, 5 unresolved questions |
| AI analysis | `COMPLETED` in 3.96 s, 52 evidence ids, advisory, certainty `INSUFFICIENT_EVIDENCE` |
| Export | JSON round-trips through the schema; Markdown is escaped and free of secrets |
| Restart | backend restarted → scan, analysis, history and report retrievable unchanged |
| AI unavailable | report still generated with an empty AI section and an explicit "no AI analysis" statement |

## 3. BDD scenarios (server)

`server/tests/phase-2e-bdd.test.ts` (9 scenarios) and
`server/tests/ai-integration-bdd.test.ts` (23 scenarios) cover the workflow
from both ends:

- every module is reachable from one scan and reports an honest status;
- scan → report agrees with the persisted job (scan id, status, finding count);
- a report is retrievable after a restart with its references intact;
- a locked database is waited for within a bounded timeout;
- concurrent writers never create duplicate records;
- an interrupted scan is never reported as a comprehensive success;
- exported reports escape untrusted metadata and exclude secrets;
- oversized pagination, unknown export formats and client-supplied evidence
  are rejected;
- an AI failure never blocks the deterministic scan or its report.

## 4. Frontend integration

- The evidence browser renders module status, the AI interpretation and the
  investigation report, each from a real backend call, with explicit loading,
  error and retry states and nothing shown before the backend answers.
- The console remains a viewer; it shows scan state, stage, counts, the module
  strip and the capability row, and never offers a second start control.
- 109 frontend tests pass, including the new AI interpretation (8) and
  investigation report (6) component suites.

## 5. Issues found and fixed during integration

1. A malformed AI reply was not recorded as a failed analysis (now persisted).
2. The report could reference an evidence id that no longer existed (now
   filtered against the persisted records).
3. Exported reports kept personal path segments and credential-shaped
   arguments (now redacted).
4. A running AI analysis could not be cancelled (now abortable, with a
   `POST …/analysis/cancel` route).

## 6. Status

**COMPLETE.** The workflow is integrated end to end, restart-safe and
independently testable at every stage.
