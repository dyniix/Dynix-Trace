# Phase 2E.3 — Security Hardening, Reliability & Performance

Date: 2026-10-20
Status: **COMPLETE — no release-blocking security issue remains**

---

## 1. Project preserved

Nothing was rebuilt, replaced or renamed. The five changes below are
behavioural hardening inside the existing architecture; every one is covered
by a regression test.

## 2. Security hardening

### A. Credentials
- The provider key is read only by the server-side `AiConfigService`; the API
  returns `hasApiKey` and nothing else. Verified: the production bundle
  contains **0** occurrences of `apiKey`, and the stored key is absent from
  `dist/`.
- The key is never logged: the only server-side diagnostics that can print
  model output are behind `DYNIX_TRACE_DEBUG_AI=1`, and they never print the
  key or the request headers.
- The key is never sent inside the AI payload (asserted by a BDD scenario).

### B. SSRF
- `assertSafeBaseUrl` rejects non-HTTP(S) schemes, and `assertSafeResolvedHost`
  re-resolves the host and rejects loopback, private, link-local and metadata
  addresses (Ollama / `DYNIX_TRACE_ALLOW_LOCAL_AI` are the only exceptions).
- Redirects are refused (`redirect: "error"`), so a redirect cannot escape the
  validated host.
- Verified by scenario: `http://169.254.169.254/…` and `file:///etc/passwd`
  are both rejected.

### C. Input validation
- Every route validates its body, query and identifiers with zod and returns
  `VALIDATION_ERROR` with field-level details.
- Pagination is bounded everywhere (evidence 200, files 500, analyses 20,
  history 100, module status 7, report changes 500).
- Client-supplied evidence is rejected — the API never accepts evidence from
  the client as if it were scanner evidence.

### D. Filesystem safety
- File inspection is confined to a confirmed installation root; traversal,
  absolute, UNC, ADS and device names are rejected; reparse points and
  junction escapes are refused; sizes and hashing time are bounded.

### E. Command execution
- The collector scripts are fixed, read-only PowerShell; collected strings are
  passed through the environment, never interpolated into a command line.
- The AI cannot emit executable instructions: the response contract accepts
  only text, evidence ids and next steps, and the prompt forbids system
  mutations.

### F. Output safety
- The Markdown renderer escapes `\ ` `` ` `` `*` `_` `[` `]` `<` `>` `|` and
  newlines, so collected metadata can never become markup.
- The report redacts personal profile segments and credential-shaped arguments
  before storage, rendering and export.
- Report and analysis records contain no provider secret and no raw evidence
  copy.

## 3. Windows scanner reliability (verified by tests)

| Situation | Behaviour |
|---|---|
| Process metadata inaccessible | `ACCESS_DENIED` field status, never a guessed value |
| Executable disappears mid-collection | `PROCESS_EXITED`, evidence preserved |
| File changes during hashing | digest discarded, `CHANGED_DURING_COLLECTION` |
| Authenticode verification fails | `UNAVAILABLE`/failure, never `INVALID` by accident |
| Registry key inaccessible | source `ACCESS_DENIED`, discovery stays `PARTIAL` |
| Emulator partially installed | installation preserved as unresolved, not guessed |
| Trusted baseline missing | comparison `UNAVAILABLE`, explicit limitation |
| Scan cancelled | `CANCELLED`, no posture/inspection persisted, modules closed |
| PowerShell unavailable/timeout | source `FAILED`, the scan continues |
| Incomplete results | module status `PARTIAL`, report never says "comprehensive" |

No retry is infinite, concurrency is bounded (one scan; sequential metadata),
and no unrelated process is ever terminated.

## 4. Database reliability

- Write transactions now use `BEGIN IMMEDIATE`, so a concurrent writer waits
  for the lock instead of failing mid-transaction; the connection sets a
  bounded `PRAGMA busy_timeout = 2000` (asserted by a scenario).
- Foreign keys are enforced (`scan_module_status`, `scan_ai_analyses`,
  `scan_investigation_reports` all reference `scanner_jobs`).
- Appends are idempotent by primary key, so a repeated collection cannot
  duplicate evidence, findings, analyses or reports (verified with two
  concurrent writers).
- Corrupted rows raise an explicit error instead of being silently defaulted.
- Migrations are additive only; the destructive tests use temporary databases
  and the real database was never reset.

## 5. Job lifecycle and recovery

- Unique scan ids; validated transitions; `QUEUED`/`RUNNING` → terminal
  only; a terminal job never transitions again.
- Duplicate submissions are queued, never run concurrently (one concurrent
  scan, bounded queue, `SCAN_QUEUE_FULL`).
- Cancellation works for a queued and a running scan.
- On boot, interrupted jobs are failed with `SCAN_INTERRUPTED`; finished jobs,
  evidence, analyses and reports are untouched (verified after a real
  restart).
- An AI analysis has its own lifecycle: duplicate requests are refused
  (`ANALYSIS_IN_PROGRESS`), it can be cancelled, and failures are recorded.

## 6. Performance (measured, not estimated)

| Measurement | Value |
|---|---|
| Real scan (this machine) | 175.8 s |
| Process inventory (dominant) | 157.3 s — 226 records, sequential Authenticode + SHA-256 |
| Security posture | 8.1 s — 26 observations, 3 sources |
| Startup / persistence | 5.5 s — 108 entries, 9 sources |
| Emulator discovery | 2.3 s — 2 installations, 5 sources |
| Historical comparison | 39 ms |
| Report generation | 32 ms |
| Live AI analysis | 3.96 s |
| AI payload | ≤ 80 records / ≤ 9,000 characters (52 records used) |
| Evidence rows | 226 processes, 108 startup entries, 26 security observations |

Optimisation applied only where a bottleneck was confirmed: the per-path
executable metadata cache (existing), the bounded evidence budget (2D.1) and
the immediate write transactions (this phase). The remaining cost is inherent
to sequential Authenticode verification and was left untouched rather than
optimised speculatively.

## 7. Status

**COMPLETE.** No release-blocking security issue remains; the reliability and
performance behaviour is measured, bounded and documented.
