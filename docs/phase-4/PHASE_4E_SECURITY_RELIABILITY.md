# Phase 4E — Security Hardening, Reliability and Performance

Date: 2026-07-20
Status: **COMPLETE**

---

## 1. Backend input validation (reviewed, strengthened where needed)

| Area | State |
|---|---|
| Request bodies | strict zod objects with `.strict()` — an unknown field is rejected (`VALIDATION_ERROR`), verified by a test |
| Scan creation | only `{gameProfile}` is accepted; the allowlist is enforced server-side |
| Baseline creation | `{scanId, confirmed, allowIncomplete?}`, scan ids and booleans only |
| Query parameters | bounded integers (limit 1–100/200/500, offset ≤ 1 000 000) and bounded strings (search ≤ 64 chars) |
| Identifiers | scan ids, baseline ids and analysis ids are validated against the store before use; unknown ids return `404 SCAN_NOT_FOUND` |
| Evidence references | the AI filter removes every id that was not sent; the report drops ids that do not exist |
| Body size | **new**: `bodyLimit = 1 MiB`; an oversized body is refused with `413` before parsing |

## 2. Local API security

- The backend still binds `127.0.0.1` only (`HOST` defaults to loopback) and
  every admin route keeps the loopback guard.
- **New (DNS-rebinding protection):** an `onRequest` hook validates the
  `Host` header. `127.0.0.1[:port]`, `localhost[:port]` and `[::1][:port]`
  are accepted; anything else is refused with `403 INVALID_HOST_HEADER`. A
  browser that resolves a hostile hostname to 127.0.0.1 therefore cannot
  reach the local API.
- CORS stays limited to the two development origins; the preflight answers
  `204` with `Access-Control-Allow-Origin: http://localhost:5175`.
- Error responses are structured (`{error:{code,message,details}}`); a test
  asserts that no stack trace, no `node_modules` path and no `C:\` path
  leaks into an error body.

## 3. Filesystem safety (unchanged, re-verified)

Root-confined inspection, reparse-point and junction refusal, traversal/UNC/ADS
rejection, size and hashing bounds — all covered by the existing collector
suites. The scanner still never writes, deletes, quarantines or executes
anything it finds, and it never touches Defender or the registry.

## 4. Resource limits

| Limit | Value |
|---|---|
| Concurrent scans | 1 (`DEFAULT_MAX_CONCURRENT_SCANS`) |
| Queued scans | 5 |
| Request body | 1 MiB |
| AI request payload | ≤ 15 000 characters (adaptive budget) |
| AI reply | bounded by the response contract |
| Startup entries / task actions | 500 / 100 |
| Emulator files per scan | bounded by the configured rules |
| History query | 50 rows fetched, bounded page returned |
| Evidence page | ≤ 200 rows |

## 5. SQLite reliability

- Write transactions use `BEGIN IMMEDIATE` and roll back on error.
- The foreign keys are enforced (`scanner_jobs` → evidence, findings, module
  status, coverage, analyses, reports, baselines).
- Migrations are additive and idempotent (v1–v6); the real database was
  migrated in place and every historical scan survived.
- Duplicate requests update the same row (baseline id, comparison id, module
  status, coverage key) instead of creating a second record.
- A database write failure fails the scan honestly; it never becomes a
  successful scan with missing evidence.

## 6. Error handling and logging

- One error handler maps `AppError`, zod issues and Fastify errors to
  structured bodies; unexpected errors become a generic `INTERNAL_ERROR`
  without a stack trace.
- Scan events are bounded to 500 characters and carry no secrets; the AI
  request/response bodies are never logged, and the only optional diagnostic
  (`DYNIX_TRACE_DEBUG_AI=1`) prints a truncated model reply to the server
  console only.

## 7. AI security (re-verified)

- Bounded, redacted, relevance-selected evidence only.
- The trusted instructions live in the system message; evidence is structured
  JSON in the user message.
- Invalid provider responses, oversized replies, invalid references,
  timeouts, rate limits and cancellation are all handled and recorded; the
  deterministic scan and report stay usable in every case.
- AI content is advisory and is never rendered as a finding.

## 8. Dependency and build security

- `npm audit` → **0 vulnerabilities** in the root and the server package.
- No dependency was added, upgraded or removed in this milestone, and the
  lockfile was not rewritten.
- The production build contains no key material and no configuration file.

## 9. Failure recovery (tests added)

`server/tests/phase-4e-security.test.ts` (8 tests): the Host header guard ·
the loopback Host still works · an oversized body is refused · a malformed
request is rejected with a structured error · a repeated scan submission is
queued, not duplicated · an error leaks neither a stack trace nor an internal
path · the deterministic scan survives an AI pipeline failure.

Existing coverage continues to verify: backend interruption, collector
failure, cancelled scans, missing installations, permission-denied paths,
invalid baselines, incomplete evidence and database failures.

## 10. Known limitations

- There is no authentication: the boundary is the loopback binding plus the
  Host-header guard. A local process can still talk to the API — that is the
  documented boundary of the product.
- The `Host` guard trusts the `Host` header; a browser that is already
  pointed at 127.0.0.1 is inside the boundary by design.
- The frontend suite needed `--maxWorkers=2` on this machine (3.2 GB free of
  16 GB while the VPN client, the backend, the dev server and the browser were
  running). The parallel default exhausted the memory. This is an environment
  limit, not a product defect, and it is recorded here so the next run does
  not repeat the attempt.
