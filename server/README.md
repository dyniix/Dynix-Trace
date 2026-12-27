# DYNIX TRACE — Local Backend

Local-only backend for DYNIX TRACE. It runs on your machine and binds to
loopback by default.

**Implemented:** health endpoint, SQLite schema for accounts, sessions,
OAuth state, scans, findings, evidence, module status and AI analyses; AI
provider configuration (save / read / test / reset) with SSRF guards;
loopback-only admin protection; the full read-only Windows scanner pipeline
(process inventory, orchestration, persistence, deterministic rules, risk
score and event feed; emulator discovery, file integrity and baseline
comparison; Defender/Security Center posture and exclusion observations;
bounded startup/persistence evidence; historical comparison; per-module
status); secure evidence-to-AI pipeline with contract validation, finding
analysis, investigation reports (JSON/Markdown), auth (email/password,
Google OIDC, GitHub OAuth, `HttpOnly` sessions) and the integration,
security, hardening and release-readiness audits (cancellation, redaction,
evidence-ID validation, immediate write transactions and a bounded database
busy timeout).

The scanner capability endpoint reports the truth for this machine: on Windows
a `windows-native` collector is registered; elsewhere everything reports
unavailable. No scan data is fabricated — every scan result under
`/api/scanner/*` comes from a real collection run (or a clearly mocked
collector in tests).

## Requirements

- Node.js >= 23.6 (verified on v26.2.0). The server runs TypeScript directly
  via Node's built-in type stripping — no build step. `node:sqlite` is
  built in, so there are no native dependencies.
- No global installs.

## Install

```powershell
cd server
npm install
```

## Run (development)

```powershell
npm run dev     # node --watch src/index.ts
npm start       # single run
```

Defaults: `http://127.0.0.1:3001`. The frontend dev server expects this
address (`http://localhost:5175` / `http://127.0.0.1:5175` are the allowed
CORS origins).

## Environment variables

Copy `.env.example` to `.env` to customize. All values are optional.

| Variable | Default | Purpose |
|---|---|---|
| `HOST` | `127.0.0.1` | Bind address. Keep loopback-only. |
| `PORT` | `3001` | Listen port. |
| `CORS_ORIGINS` | `http://localhost:5175,http://127.0.0.1:5175` | Comma-separated browser origins. |
| `DATA_DIR` | `.data` (next to the server code) | Database + AI config storage. |
| `DYNIX_ALLOW_LOCAL_AI` | `false` | When `true`, AI provider base URLs may target loopback/private addresses for any provider (trusted local setups). |
| `APP_ORIGIN` | first `CORS_ORIGINS` entry | Frontend origin used for OAuth redirects and email links. |
| `AUTH_SESSION_TTL_DAYS` | `30` | Session lifetime in days (1–365). |
| `AUTH_COOKIE_SECURE` | `false` (`true` in production) | Force the `Secure` cookie flag. |
| `AUTH_ENFORCE_SESSIONS` | `false` (`true` in production) | Reject API requests without a session. |
| `EMAIL_PROVIDER` | `none` | `none`, `file` (dev outbox; refused in production) or `smtp` (live submission). |
| `EMAIL_FROM` | `no-reply@dynix.local` | Sender address; required when `EMAIL_PROVIDER=smtp`. |
| `SMTP_HOST` | empty | SMTP submission host; required when `EMAIL_PROVIDER=smtp`. |
| `SMTP_PORT` | `587` (`465` when `SMTP_SECURE=true`) | SMTP submission port (1-65535). |
| `SMTP_SECURE` | `false` | `true` connects with implicit TLS (SMTPS, typically port 465). |
| `SMTP_USER` / `SMTP_PASS` | empty | Credentials for AUTH PLAIN/LOGIN; set both or neither. |
| `SMTP_ALLOW_INSECURE` | `false` | Allow plaintext SMTP without STARTTLS; local relay/tests only. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` | empty | Google OAuth 2.0/OIDC credentials. |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` / `GITHUB_CALLBACK_URL` | empty | GitHub OAuth App credentials. |

## Storage layout

```
server/.data/
  dynix-trace.sqlite    accounts, sessions, auth tokens, scans, findings, AI records
                        (additive schema migrated on open)
  ai-config.json        provider config; contains the API key in plain text
  dev-mail/outbox.jsonl password-reset mail when EMAIL_PROVIDER=file
```

`.data/` is gitignored. The API key is stored server-side only and is never
returned by any endpoint; the API exposes only `hasApiKey`. Auth tokens are
stored as SHA-256 digests, passwords as Argon2id hashes, and session cookies
are HttpOnly.

## API

All endpoints are restricted to loopback clients (`requireLocalAdmin`
preHandler; other addresses receive `403 LOCAL_ONLY`). This is the seam where
authentication middleware plugs in (Phase 6).

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Service, database, and AI-configured status. |
| GET | `/api/ai/providers` | Provider catalog (id, label, default base URL, key required, local-network allowed). |
| GET | `/api/ai/config` | Stored config metadata — `provider`, `baseUrl`, `model`, `hasApiKey`, `timeoutMs`, `maxRetries`, `organizationId`, `updatedAt`. Never the key. |
| PUT | `/api/ai/config` | Save config. Omit `apiKey` to keep the stored key for the same provider; send `""` to clear it. Optional `timeoutMs` (1000–60000), `maxRetries` (0–5), `organizationId`. |
| DELETE | `/api/ai/config` | Remove the stored config and key. |
| POST | `/api/ai/config/test` | Live connection test. With a model ID set, sends one minimal chat message (`/chat/completions`, Anthropic `/messages`, or Ollama `/api/chat`) and reports the real reply + round-trip; without a model it probes the model list. Honors `timeoutMs` / `maxRetries`; retries only transient network failures, never HTTP error statuses. |
| POST | `/api/ai/test` | Alias of `/api/ai/config/test` with the same body and response. |
| GET | `/api/scans` | Legacy emulator-era scan jobs table (still separate from scanner results). |
| GET | `/api/scans/:id` | One legacy scan job + its findings. |
| GET | `/api/scanner/capabilities` | What the scanner can honestly do on this machine (platform, collector provenance, feature availability, limitations). |
| POST | `/api/scanner/scans` | Start a scan. Phase 3A: the strict body is `{ "gameProfile": "minecraft_java" \| "call_of_duty_mobile" \| "free_fire" \| "bgmi" \| "valorant" }` — the validated profile is stored with the scan and returned; a missing, malformed or unsupported identifier is rejected with `VALIDATION_ERROR`. Returns `202` with the new `scanId` (or `429 SCAN_QUEUE_FULL`, `503 SCANNER_UNAVAILABLE`). |
| GET | `/api/scanner/scans?limit=` | Recent scans, newest first (limit 1–100, default 20). |
| GET | `/api/scanner/scans/:scanId` | One scan job: status, stage progress, counts, warnings, limitations, safe error. |
| POST | `/api/scanner/scans/:scanId/cancel` | Cancel a queued or running scan (running scans are aborted). `409 INVALID_TRANSITION` if already finished, `404 SCAN_NOT_FOUND` if unknown. |
| GET | `/api/scanner/scans/:scanId/evidence?limit=&offset=` | Persisted process evidence for the scan (limit 1–200, default 50). |
| GET | `/api/scanner/scans/:scanId/emulators` | Emulator discovery for the scan: `{ discovery, installations, count }`. `discovery` is `null` for scans that ran without the discovery stage; it never affects the process-evidence count. |
| GET | `/api/scanner/scans/:scanId/emulator-files?installationId=&limit=&offset=` | File integrity evidence for discovered installations (limit 1–500, default 200). Each record carries its own hash/signature/version state; file evidence never changes `/evidence` counts or creates findings. |
| GET | `/api/scanner/scans/:scanId/integrity?limit=&offset=` | Deterministic baseline comparison: `{ baseline, assessments, count, summary }`. `baseline` is `null` when no comparison ran. Baseline provenance, trust status, per-file classification/comparison status, observed/reference facts, alternatives and next steps are explicit; an unverified or absent reference never produces a trusting verdict. |
| GET | `/api/scanner/scans/:scanId/security?limit=&offset=` | Read-only Windows security posture: `{ posture, observations, count, limit, offset }`. Defender/Security Center source availability, observations, exclusions, warnings and limits are explicit; a failed or unavailable query is never reported as disabled protection. |
| GET | `/api/scanner/scans/:scanId/startup?limit=&offset=` | Read-only startup evidence: `{ inspection, entries, count, limit, offset }`. Run/RunOnce, Startup-folder and bounded task metadata retain source attribution; denied/unavailable sources, unresolved commands, redaction, entry/task caps and scope limits are explicit. Presence is never a cheating verdict. |
| GET | `/api/scanner/scans/:scanId/history?limit=&offset=` | Persisted historical comparison with the newest compatible completed scan: `{ comparison, changes, count, limit, offset }`. Status, previous scan metadata, per-domain coverage, change categories, previous/current values, explanations, alternatives, limitations and evidence references are explicit. First scans return `NO_HISTORY`; incompatible or incomplete evidence never produces a change claim. |
| GET | `/api/scanner/scans/:scanId/modules` | Per-module outcome of the scan: `{ modules, summary }`. Every module reports `PENDING`, `RUNNING`, `COMPLETED`, `PARTIAL`, `SKIPPED`, `UNAVAILABLE`, `FAILED` or `CANCELLED` with measured duration, observed/checked counts, the reason it was skipped, its limitations and warnings. A skipped check is never presented as a successful one. |
| POST | `/api/scanner/scans/:scanId/analysis` | Phase 2D.1: runs the advisory AI analysis over the persisted evidence of one scan. Body: `{ analysisType: "evidence-summary" \| "finding-review" \| "finding-analysis" }`. The request is built from a bounded, redacted, relevance-selected evidence set; the model answer is contract-validated, its invented evidence references are removed, and the result is stored separately from the deterministic findings. Never mutates a scan. |
| GET | `/api/scanner/scans/:scanId/analysis` | Phase 2D.1: `{ analyses, count, limit, offset }` — the stored analysis metadata and validated results (provider/model, prompt and schema version, evidence IDs, status, result or error code). Provider keys are never included. |
| GET | `/api/scanner/scans/:scanId/investigation?format=json\|markdown` | Phase 2D.3: the investigation report for one scan. `json` returns the versioned, runtime-validated report (metadata, executive summary, coverage, deterministic findings, integrity, historical changes, advisory AI interpretations, unresolved questions, methodology, final summary); `markdown` returns the deterministically rendered and escaped document. The report is built from persisted state only and never overwrites scanner evidence or findings. |
| GET | `/api/scanner/scans/:scanId/findings` | Persisted findings for the scan, produced by the deterministic rules below. |
| GET | `/api/scanner/scans/:scanId/events?after=&limit=` | The scan's console event feed (limit 1–500, default 500; `after` is the last seen sequence number). Returns `{ events, count, nextAfter }` — on an empty batch `nextAfter` stays pinned to the requested `after`, so cursors never jump backwards. |
| GET | `/api/scanner/scans/:scanId/report` | The report page payload: `{ report }` with the job, findings, the deterministic heuristic risk score + factors, and evidence-only statistics (signature/hash coverage, path classes, `evidenceTruncated`). |

Errors use a consistent body: `{ "error": { "code", "message", "details?" } }`.
Fastify's own client errors keep their status (for example `415` with code
`FST_ERR_CTP_INVALID_MEDIA_TYPE` for an unsupported content type) instead of
being masked as a 500.

### Connectivity test result

`POST /api/ai/config/test` returns `200` with a result object — provider
failures are reported as data, not thrown:

```json
{
  "result": {
    "ok": false,
    "provider": "openai",
    "latencyMs": 630,
    "error": { "code": "INVALID_CREDENTIALS", "message": "Provider rejected the credentials (HTTP 401). Check the API key." }
  }
}
```

Error codes: `INVALID_CREDENTIALS`, `INSUFFICIENT_PERMISSIONS`,
`ENDPOINT_NOT_FOUND`, `MODEL_NOT_FOUND`, `RATE_LIMITED`, `QUOTA_EXHAUSTED`,
`PROVIDER_ERROR`, `UNREACHABLE`, `MISSING_API_KEY`. Invalid input (bad URL,
blocked address, unknown provider) returns `400` before any network call.

Failed connection tests are classified from the HTTP status plus, when the
provider sends a JSON error body, its error message/type/code — only
recognizable keywords are inspected, the body itself is never stored,
returned or logged:

- `401` → `INVALID_CREDENTIALS`; `403` → `INSUFFICIENT_PERMISSIONS` when the
  body points at permissions, otherwise `INVALID_CREDENTIALS`.
- `404`/`400`/`422` naming a model (`model_not_found`, "does not exist",
  Ollama's "try pulling it first", Anthropic's `not_found_error` with a
  `model:` message) → `MODEL_NOT_FOUND` — not blamed on the base URL.
- `404` confirming a URL problem, or `405` → `ENDPOINT_NOT_FOUND` "check the
  base URL"; a `404` with no usable body hedges between base URL and model
  ID instead of claiming certainty.
- `429` → `RATE_LIMITED`; `5xx` → `PROVIDER_ERROR`; network failures and
  timeouts → `UNREACHABLE`.

### Rate-limit handling

When a provider answers `429`, the backend reads `Retry-After` (seconds or
HTTP-date) and falls back to `x-ratelimit-reset-tokens` /
`x-ratelimit-reset-requests` duration headers (for example `3.5s`). The
response body is inspected only to distinguish daily quota exhaustion
(messages mentioning per-day limits, TPD/RPD or quota) from temporary
request/token limits — nothing else from the body is stored or logged.

- Automatic waiting is capped at **60 seconds per AI operation**. A
  `Retry-After` within that window is honored, then the request is retried.
- If the wait would exceed the window or the configured retry limit, the
  operation stops and reports `RATE_LIMITED` with `retryAfterSeconds` and
  `status: "RATE_LIMIT_WAIT"` — nothing blocks indefinitely.
- Daily quota exhaustion stops immediately with `QUOTA_EXHAUSTED` and
  `status: "AI_TEMPORARILY_UNAVAILABLE"` (no point waiting for a daily reset).
- Without usable retry information, a conservative bounded backoff
  (2s, 4s, 8s, 16s) is used, still inside the 60-second budget.
- Only rate limits and transient network failures are retried; 401/403/400/
  404/422 and malformed responses are never retried. Rate-limit waits count
  against the configured `maxRetries` (0–5).
- Retry attempts are logged (`provider`, attempt, HTTP status, wait, total
  wait) through the request logger. API keys, authorization headers and
  response bodies are never logged.
- Concurrent duplicate connection tests with identical settings share one
  provider request (in-flight de-duplication).
- Result fields `status`, `retryAfterSeconds`, `attempts` and `totalWaitMs`
  are additive; existing clients keep working. The `AI_OPERATION_STATUSES`
  vocabulary (`ANALYSIS_RUNNING`, `RATE_LIMIT_WAIT`, `ANALYSIS_PENDING`,
  `AI_TEMPORARILY_UNAVAILABLE`, `ANALYSIS_COMPLETED`) is defined in
  `src/domain.ts` for the future analysis pipeline; the DB
  `ai_analyses.status` values are unchanged — a rate-limited analysis stays
  `pending` with `error_code` recording the reason, so completed scans and
  findings are never affected by AI availability.

Supported providers: `openai`, `anthropic`, `openrouter`, `groq`, `ollama`,
and `custom`. Groq uses its OpenAI-compatible endpoint
(`https://api.groq.com/openai/v1`) — set the model to a Groq model ID such as
`qwen/qwen3.8-27b` and paste the key from the config UI.

## Scanner architecture (Phase 2A — contracts + Windows engine)

Architecture, validated contracts, and lifecycle for the Windows process
inventory scanner (Part 1), plus the read-only collection engine itself
(Part 2). The engine is not wired into an orchestrator or API yet — that is
Part 3. Capability detection without a registered collector still honestly
reports everything as unavailable.

- `src/scanner/contracts.ts` — zod contracts: `ScanJob`,
  `ProcessEvidence`, `ExecutableEvidence`, `Finding`, progress stages, and
  structured warnings. Every evidence field carries a status: `OBSERVED`,
  `VERIFIED`, `INFERRED`, `UNKNOWN`, `UNAVAILABLE`, `ACCESS_DENIED`,
  `NOT_APPLICABLE`, `PROCESS_EXITED`. A value can only exist when the status
  can carry one, so a confident-looking value without a source is a schema
  error. Progress is **stage-based only** (`INITIALIZING`,
  `DISCOVERING_EMULATORS`, `ENUMERATING_PROCESSES`,
  `COLLECTING_PROCESS_METADATA`, `INSPECTING_EXECUTABLES`,
  `PERSISTING_EVIDENCE`, `FINALIZING`) — there is no percentage field to
  fabricate.
- `src/scanner/lifecycle.ts` — `QUEUED → RUNNING →
  COMPLETED | COMPLETED_WITH_WARNINGS | FAILED | CANCELLED` with enforced
  transitions (`INVALID_TRANSITION`, 409). All four latter statuses are
  terminal. The existing SQLite `scan_jobs.status` uses lowercase values and
  lacks `COMPLETED_WITH_WARNINGS`; Part 3 owns that additive migration
  (`LEGACY_SCAN_STATUS_EQUIVALENT` documents the mapping).
- `src/scanner/ports.ts` — boundaries: capability provider, process
  inventory collector, executable metadata collector, emulator discovery
  collector, finding rules, orchestrator, persistence. Collectors declare
  `provenance: "windows-native" | "mocked"`; mock-produced evidence can
  never be presented as real Windows data. Emulator evidence and discovery
  results have their own port methods so the process-evidence count never
  changes meaning.
- `src/scanner/capabilities.ts` — honest capability reporting. With no
  engine registered: `processInventory.available = false` and a clear
  "not implemented yet" reason. A mocked collector is explicitly labelled.
  `emulatorDiscovery` is advertised only when a discovery collector is
  actually registered.
- `src/scanner/normalize.ts` — pure normalization from raw collector
  records to `ProcessEvidence`: missing fields become `UNKNOWN` (never
  guessed), access issues are preserved, invalid values (bad hash, negative
  size, malformed timestamps) are discarded with warnings, signatures
  without a verification method are downgraded to `UNKNOWN`, warnings are
  aggregated by code, and evidence IDs are deterministic
  (`<scanId>:proc:<pid>`) for safe de-duplication.
- `src/scanner/engine-error.ts` — `ScannerEngineError` with explicit codes
  (`PS_UNAVAILABLE`, `PS_TIMEOUT`, `PS_FAILED`, `PROCESS_QUERY_FAILED`).
- `src/scanner/windows/` — the Phase 2A Part 2 engine (Windows only, no
  administrator rights required):
  - `powershell.ts` — PowerShell runner over `execFile` with fixed flags
    (`-NoProfile -NonInteractive -ExecutionPolicy Bypass`), UTF-8 output,
    timeout + abort support, bounded output (64 MB), resolved system
    PowerShell path. Script text is compile-time constant; dynamic values
    reach scripts only through environment variables, never interpolation.
  - `processes.ts` — the fixed `Win32_Process` CIM query (PID, parent PID,
    name, executable path, ISO-8601 UTC start time) and a tolerant parser.
    Missing executable paths become `ACCESS_DENIED` (or `NOT_APPLICABLE` for
    the kernel pseudo-processes), never guessed.
  - `collector.ts` — `ProcessInventoryCollector` with provenance
    `windows-native`, scanner version, and honest engine-error propagation.
  - `executable.ts` — file size/timestamps via `stat`, streaming SHA-256
    (node crypto, abort-aware), and Authenticode verification via
    `Get-AuthenticodeSignature` (target passed as `DYNIX_TRACE_SIGNATURE_TARGET`
    env var). Status mapping: `Valid→VALID`, `NotSigned→UNSIGNED`,
    `HashMismatch→INVALID`, everything else `→UNKNOWN`; when PowerShell is
    unavailable the result is `UNAVAILABLE` + `method: "none"`, never a fake
    verdict.
- Read-only by design: no shell execution of user input, no process memory,
  no file modification, no arbitrary file selection — `scanRequestSchema`
  rejects any command/path fields.

## Scan orchestration + local scanner API (Phase 2A Part 3)

- `src/scanner/persistence.ts` — SQLite implementation of the persistence
  port with **additive, namespaced tables**: `scanner_jobs`,
  `scan_process_evidence`, `scanner_findings`, `scan_emulator_evidence`,
  `scanner_emulator_discovery`, `scan_emulator_file_evidence`. The legacy `scan_jobs` / `findings` tables
  are never rebuilt or dropped (`CREATE ... IF NOT EXISTS` only). Writes are
  transactional; evidence and finding appends are idempotent by primary key;
  every job write re-validates the full job against the contract, so stored
  rows can never silently violate lifecycle invariants. Corrupted rows raise
  errors instead of being silently defaulted.
- `src/scanner/orchestrator.ts` — background scan runner:
  - In-memory FIFO queue with capacity limits:
    `DYNIX_MAX_CONCURRENT_SCANS` (1–8, default 1) and
    `DYNIX_MAX_QUEUED_SCANS` (0–100, default 5; `0` means only scans that
    can start immediately are accepted). Over capacity: `429 SCAN_QUEUE_FULL`.
  - Stage-based progress is persisted as the scan advances
    (`INITIALIZING → DISCOVERING_EMULATORS → ENUMERATING_PROCESSES →
    COLLECTING_PROCESS_METADATA → INSPECTING_EXECUTABLES →
    PERSISTING_EVIDENCE → FINALIZING`).
  - Emulator discovery is a contained step: a failing discovery collector is
    recorded as a `FAILED` discovery result + warning while the process scan
    continues (`COMPLETED_WITH_WARNINGS`); cancellation still aborts the whole
    scan. Discovery never produces findings.
  - Emulator file inspection runs inside `INSPECTING_EXECUTABLES` after process
    normalization. It is read-only, bounded and failure-isolated: a failing
    file collector adds `EMULATOR_FILE_COLLECTION_FAILED` while the process
    inventory still completes, and no file metadata can create a finding by
    itself.
  - Executable inspection is deduplicated per unique path, so shared
    binaries are hashed/verified once per scan.
  - Terminal status is honest: any warning → `COMPLETED_WITH_WARNINGS`, a
    clean inventory → `COMPLETED`, engine failures → `FAILED` with the engine
    error code, cancellation → `CANCELLED`. Unexpected engine errors are
    reported generically (no internal paths leak into scan errors).
  - Cancellation: queued scans are removed before they run; running scans are
    aborted through the collection AbortSignal. Cancel on a finished scan is
    `409 INVALID_TRANSITION`.
  - **Restart semantics:** the in-memory queue does not survive a backend
    restart and is never resumed silently; SQLite is authoritative. On every
    boot, jobs left `QUEUED`/`RUNNING` are failed with
    `SCAN_INTERRUPTED` (idempotent). Finished scans are untouched.
- Finding rules: the production registry ships three deterministic rules
  (see Part 4 below). Rules are injectable via the orchestrator for tests; a
  rule draft that violates the finding contract fails the scan instead of
  persisting a broken finding. Zero findings is still a valid, honest scan.
- Known characteristic: each unique executable path costs one PowerShell
  spawn for signature verification plus a streaming hash, so a full first
  scan of this machine takes minutes. It is a background job with stage
  progress, and results are persisted as the scan completes.

## Deterministic analysis + console feed (Phase 2A Part 4)

- `src/scanner/events.ts` — the console event contract (`command`, `info`,
  `success`, `warn`, `risk`, `error`) with store-assigned per-scan sequence
  numbers. The orchestrator emits every executed step in order (spawned
  collector, enumeration counts, metadata progress, rule hits, terminal
  line); high-severity findings become red `risk` events, medium findings
  become `warn`, failures end the feed with an `error` event, and a
  cancellation records an explicit warning — nothing is decorative.
- `src/scanner/analysis/rules.ts` — pure finding rules over validated
  evidence, each carrying a rule id, severity and evidence references:
  - **R1 masquerading** — a system binary name (e.g. `svchost.exe`,
    `lsass.exe`) running from outside its real system directory (high).
  - **R2 unsigned-in-place** — `UNSIGNED`/`INVALID` executables in
    user-writable or temp locations (high), stating the signature status and
    verification method in the finding.
  - **R3 temp binaries** — signed, unknown or unchecked executables in temp
    directories (medium), without double-reporting R2 hits.
- `src/scanner/analysis/risk.ts` — `basis: "heuristic"`: a transparent,
  capped weighted sum over rule hits (R1 25 pts, cap 50; R2 12 pts, cap 48;
  R3 4 pts, cap 12) banded `LOW` (<15), `MODERATE` (15–39), `ELEVATED`
  (40–69), `HIGH` (≥70). No AI, no randomness — the same evidence always
  scores the same, and every factor lists its rule, points and occurrences.
- `src/scanner/analysis/report.ts` — aggregates job, findings, risk and
  evidence-only statistics (signature coverage, hash present/missing, path
  classes incl. user-writable/temp) for `GET .../report`. Truncation is
  reported honestly via `evidenceTruncated` (25 000-record evidence window)
  instead of being hidden.

## Emulator discovery (Phase 2B.1)

Read-only discovery of the four supported emulator major lines
(`bluestacks-5`, `bluestacks-4`, `msi-5`, `msi-4`; targets `"5"` and `"4"`).
A whole major line matches its target (`5.x` matches `"5"`, `4.x` matches
`"4"`). Nothing is launched, stopped, modified or executed.

- Sources: the four uninstall registry views (HKLM 64-bit +
  `WOW6432Node`, HKCU + `WOW6432Node`) through one fixed PowerShell script,
  plus a bounded marker-existence probe of the vendor default directories
  (`%ProgramFiles%` / `%ProgramFiles(x86)%` — `BlueStacks_nxt`, `BlueStacks`,
  `BlueStacks_bgp64`, `BlueStacks_msi5`, `BlueStacks_msi2`,
  `BlueStacks_msi4`, marker `HD-Player.exe`).
- Family identity comes from the product display name and the uninstall key
  (`BlueStacks_nxt` is BlueStacks 5; `BlueStacks`/`BlueStacks4`/
  `BlueStacks_bgp64` and "BlueStacks (64-bit)" are BlueStacks 4;
  `BlueStacks_msi5` is MSI App Player 5; `BlueStacks_msi2` and
  `BlueStacks_msi4` are MSI App Player 4). The `bgp64` and `msi2` tokens are
  real installer lineage IDs: BlueStacks 4's 64-bit build ships in
  `BlueStacks_bgp64`, and MSI App Player 4 ships in `BlueStacks_msi2` even
  though its product version is 4.x.
  A generic "MSI App Player" name resolves its major line from an explicit
  key or product-name major, otherwise from the reported version; without
  major evidence it stays unclassified. Publisher metadata is not a
  discriminator because both products share it; display names are often
  unhelpful (this machine's real entry is named just "BlueStacks"), so key
  fallback is used. Explicit key evidence wins over a decoy version, and a
  display name and key that disagree about the family are left unclassified
  instead of guessed.
- `OBSERVED` = registry metadata, `INFERRED` = directory hint only. A hint
  is dropped when the same family already has an unlocated registry entry,
  so one installation is never double-counted. Versions are parsed strictly
  (plain dotted numeric, optional `v`); anything else is preserved and
  reported as unresolved, never guessed.
- Statuses: `COMPLETED` (all checked sources readable), `PARTIAL` (some
  unavailable), `FAILED` (none readable / the step crashed). Per-target
  outcomes: `CONFIRMED`, `VERSION_MISMATCH`, `VERSION_UNRESOLVED`,
  `NOT_DETECTED` (only when every source was readable) or `UNKNOWN`.
  Disagreeing versions for one installation are preserved as conflicts with
  a warning. Install paths are stored only when they are plain local paths.
- The discovery result is persisted separately (`scanner_emulator_discovery`,
  `scan_emulator_evidence`) and served from
  `GET /api/scanner/scans/:scanId/emulators`; `/evidence` counts are
  untouched, and an installed emulator is never a finding by itself.

## Emulator file integrity (Phase 2B.2)

Read-only inspection of a small, prioritized set of core files inside the
installations discovered by 2B.1. Nothing is executed, loaded, launched or
modified; every file is read from its real on-disk path.

- Selection is relative to the confirmed install root and never recursive:
  `HD-Player.exe`, `BlueStacksHelper.exe`, `BstkVMMgr.exe`, `BstkSVC.exe`,
  `BstkRT.dll`, `HD-Common.dll` (configurable per family). Paths with
  traversal, absolute/UNC/device forms, alternate data streams, reserved
  names or surrounding whitespace are rejected before any file access, and a
  resolved path must stay inside the real installation root. Reparse points
  are not followed; shared files are inspected once per scan (single-flight
  cache), and the whole collection is capped at 100 files.
- Per file: existence, regular-file status, size, creation/modification
  timestamps, SHA-256 (streamed, 1 MB chunks, 128 MB safety limit) and
  Authenticode signature (status, subject, issuer, thumbprint, raw status,
  method) plus `VersionInfo`. Hashing has a 30 s timeout and signature
  verification 20 s; two files are inspected concurrently. Before/after size
  and mtime checks discard a hash when the file changed during collection.
- Hash states stay explicit: `COMPUTED`, `FILE_UNAVAILABLE`, `ACCESS_DENIED`,
  `TIMED_OUT`, `CANCELLED`, `CHANGED_DURING_COLLECTION`,
  `SIZE_LIMIT_EXCEEDED`, `FAILED`. Signature statuses distinguish
  `VALID` / `UNSIGNED` / `INVALID` / `UNKNOWN` (preserving the raw Windows
  status) from `UNAVAILABLE`, `ACCESS_DENIED` and `FILE_MISSING`; an
  unreadable signature is never reported as invalid, and an oversized file is
  skipped explicitly instead of partially hashed.
- Results are validated, sorted deterministically, deduplicated per
  installation + relative path, and persisted in
  `scan_emulator_file_evidence` (separate from process evidence). They are
  served from
  `GET /api/scanner/scans/:scanId/emulator-files` and never alter process
  counts, findings or the risk score. The capability
  `emulatorFileIntegrity` is advertised only when a collector is registered.

## Trusted baseline comparison (Phase 2B.3)

A pure, deterministic engine compares the files collected by 2B.2 with
version-aware baseline references. It never calls AI, reads additional files,
or turns a difference into a cheating verdict.

- **No invented vendor data.** The built-in catalog is intentionally empty:
  the scanner reports `NO_VERIFIED_BASELINE_AVAILABLE` and explains that no
  trusted match or mismatch can be established. No official hashes,
  publishers or expected-file lists are bundled.
- **Optional local import, never auto-trusted.** An optional JSON catalog is
  read from `DYNIX_TRACE_BASELINE_PATH` or
  `.data/emulator-baselines.json` (next to the SQLite database). It is
  validated against schema version 1 (family, version, relative path, SHA-256,
  signature/publisher expectations, provenance, verification method, trust
  state). Every imported entry is downgraded to
  `USER_IMPORTED_UNVERIFIED` / `administrator-import` with `verifiedAt: null`
  and confidence capped at `LOW`; labelling a file "verified" cannot escalate
  trust. Malformed JSON, schema errors, duplicate IDs and invalid entries are
  rejected or ignored with warnings. The provider is read-only and never
  overwrites a trusted reference.
- **Comparison rules.** Only the same emulator family, the same relative path
  and the same major/minor installation version are compared. Complete
  SHA-256 hashes produce an explicit match or mismatch; incomplete hashes are
  inconclusive; unsafe/inaccessible paths are never treated as missing files;
  conflicting verified references stay visible as a conflict; an imported but
  unverified reference is informational only. A newer observed file version
  turns a hash difference into `LEGITIMATE_UPDATE_MISMATCH`, never a
  malicious verdict. Duplicate evidence is normalized once.
- **Findings.** Deterministic categories (`INTEGRITY_MISMATCH`,
  `UNVERIFIED_FILE`, `SIGNATURE_ANOMALY`, `MISSING_EXPECTED_FILE`,
  `BASELINE_CONFLICT`, `INSUFFICIENT_EVIDENCE`, `COLLECTION_WARNING`,
  `INTEGRITY_MATCH`) carry severity, verification strength, observed facts,
  reference facts, evidence IDs, baseline reference IDs, alternative
  explanations, limitations and a recommended next step. Signature anomalies
  are independent findings, including when the hash matches. No "cheater
  detected" label exists.
- **Persistence + API.** Baseline provenance is stored in
  `scan_baseline_states`; per-file assessments are stored in
  `scan_file_integrity_assessments`, separate from process/file evidence and
  idempotent by assessment ID. They survive restart and are exposed through
  `GET /api/scanner/scans/:scanId/integrity`. The `baselineComparison`
  capability is advertised only when a provider and file collector exist.
- **Frontend.** The evidence browser adds a Baseline integrity panel
  (availability, summary counts, per-assessment facts/alternatives/next step)
  and expands findings with their integrity context. When no verified
  reference exists, the UI says so instead of presenting "zero findings" as
  proof of a clean system.

## Windows security posture (Phase 2C.1)

- **Fixed, read-only providers.** Three compile-time PowerShell queries run
  with the existing bounded runner: `Get-MpComputerStatus` (Defender
  availability, real-time/antivirus/antispyware/tamper flags, signature
  version/timestamp, engine/platform version), `Get-MpPreference` (path,
  process and extension exclusions) and `Get-CimInstance` for
  `root/SecurityCenter2:AntiVirusProduct`. There is no user input, arbitrary
  command execution, elevation, service control or setting mutation. Each
  query has a 20 s bound and honors scan cancellation.
- **Honest status vocabulary.** The posture is `COMPLETED`, `PARTIAL`,
  `UNAVAILABLE`, `FAILED` or `CANCELLED`; each provider is `AVAILABLE`,
  `UNAVAILABLE`, `ACCESS_DENIED`, `NOT_SUPPORTED` or `FAILED`. A missing field
  becomes an `UNKNOWN` observation, and a failed/denied query never becomes a
  false "protection disabled" value. An alternative antivirus product is
  reported distinctly from Microsoft Defender.
- **Exclusions are untrusted metadata.** Values are bounded and persisted;
  personal profile prefixes are redacted to `%USERPROFILE%`. Excluded files
  and directories are never opened, scanned or executed. An exclusion never
  creates a cheating or malicious finding.
- **Persistence and API.** The additive tables `scan_security_posture` and
  `scan_security_observations` (plus a scan index) survive restart; observation
  IDs are deterministic and duplicate appends are idempotent. The dedicated
  endpoint is `GET /api/scanner/scans/:scanId/security`; process/emulator
  failure containment is unchanged and no AI call occurs during collection.
- **Frontend.** The evidence browser adds a Security posture panel with
  inspection/provider status, protection observations, exclusions, collection
  time, warnings and limits. It distinguishes completed, partial, unavailable
  and failed inspection; it never hardcodes Defender as enabled or disabled.
- **Real Windows result (2026-10-20).** All three sources were available;
  26 observations and 16 path exclusions were collected in 8.1 s for scan
  `scan-mvgap1wd-469d60` (209 processes, 0 findings). The values were persisted
  and returned after a backend restart. The real integration test and mocked
  tests are labelled separately.

## Windows startup & persistence evidence (Phase 2C.2)

- **Bounded fixed sources.** Three compile-time PowerShell queries use the
  existing 20 s bounded, abort-aware runner. Registry: HKCU/HKLM Run and
  RunOnce plus the 32-bit HKLM view (six keys). Startup folders: the documented
  per-user and common folders, direct children only (200-item cap,
  `desktop.ini` skipped), with `.lnk` target/arguments/working-directory
  metadata read through `WScript.Shell`. Tasks: `Get-ScheduledTask` metadata
  for executable actions outside the Windows directory, capped at 100. No
  task definitions/XML, recursive traversal, elevation or user input.
- **Untrusted command handling.** Collected commands are never executed,
  evaluated, shell-expanded or used to open a file. Parsing is conservative:
  quoted paths are parsed; unquoted paths with spaces are marked
  `UNRESOLVED` instead of guessed. Credential-like flags, bearer tokens,
  URL user-info and the personal profile prefix are redacted. Shortcut
  targets outside the approved local path scope are recorded but never
  followed.
- **Honest status vocabulary.** Inspection status is `COMPLETED`, `PARTIAL`,
  `UNAVAILABLE`, `FAILED` or `CANCELLED`; each of the nine sources is
  `AVAILABLE`, `UNAVAILABLE`, `ACCESS_DENIED`, `NOT_SUPPORTED`,
  `NOT_CHECKED` or `FAILED`. Entry collection/parse states and target scope
  are separate fields. Caps, denied sources, broken shortcuts, unresolved
  commands and redaction are explicit warnings. A missing key is not treated
  as full-system coverage.
- **Persistence and API.** Additive tables `scan_startup_inspections` and
  `scan_startup_entries` survive restart; entry IDs are deterministic and
  appends are idempotent. `GET /api/scanner/scans/:scanId/startup` returns
  `{ inspection, entries, count, limit, offset }`. Startup evidence is stored
  separately from process/file evidence and never creates a cheating finding.
- **Frontend.** The evidence browser adds a Startup & persistence panel with
  inspection status, all source states, bounded entries, unresolved commands,
  warnings and scope limits. Entry presence uses neutral states, not red
  warning indicators; no startup data is hardcoded.
- **Real Windows result (2026-10-20).** Scan `scan-mvgcssuv-cae46b` collected
  108 entries from all nine available sources: 94 parsed, 1 unresolved and 13
  unsafe/outside-scope, 107 collected and 1 partial. Inspection was `PARTIAL`
  because the 100-action task cap and an unresolved command were explicitly
  warned; 226 processes and 0 findings. The `/startup` endpoint returned the
  same 108 entries after a backend restart. Direct collection took ~8.2 s and
  no personal profile path remained in commands/paths.

## Historical evidence comparison (Phase 2C.3)

- **Scope.** Completed scans are compared with the newest earlier scan that is
  `COMPLETED` or `COMPLETED_WITH_WARNINGS` and shares platform, collector
  provenance and a compatible scanner version. Failed, cancelled, running or
  incompatible scans are never used as a baseline. Process presence is
  excluded because it is ephemeral.
- **Domains and identities.** Installations match by family + normalized
  install path (registry-key fallback); files by installation + relative path
  with human-readable-only intersection; startup entries by source, category,
  entry type, name and location; security observations by category, source and
  label. Ambiguous identities emit `AMBIGUOUS_MATCH` and suppress
  appeared/disappeared claims rather than guessing.
- **Honest states.** Overall status is `NO_HISTORY`, `COMPLETE`, `PARTIAL`,
  `INCOMPLETE` or `INCOMPATIBLE`. Domain statuses add `AMBIGUOUS` and
  `NOT_COLLECTED`. Source availability, collection caps, missing inspection
  sides and differing file selections downgrade coverage and are explicit as
  limitations. First observations, unavailable hashes/signatures,
  `COLLECTION_SCOPE_CHANGED` and ambiguous matches are not treated as
  tampering.
- **Persistence.** Additive tables `scan_history_comparisons` and
  `scan_history_changes` plus scan indexes survive restart. A comparison ID is
  deterministic per scan; saving is idempotent and replaces that scan's change
  snapshot inside one transaction. At most 1,000 changes are stored; truncation
  is explicit and downgrades a complete comparison to `PARTIAL`.
- **Orchestration and API.** Comparison runs after evidence persistence during
  `FINALIZING`, without changing the scan lifecycle. Failures are isolated as
  the `HISTORY_COMPARISON_FAILED` warning and the scan evidence is retained.
  `GET /api/scanner/scans/:scanId/history` returns the persisted comparison and
  paginated changes. Historical changes never create findings and never call
  AI.
- **Frontend.** The evidence browser adds a Historical changes panel with
  comparison/domain status, previous scan metadata, change cards
  (previous/current values, explanation, alternatives, limitations, evidence
  IDs), honest first-scan/incompatible/no-change states, load-more paging and
  links back to the relevant evidence panels.
- **Real Windows result (2026-10-20).** Scan `scan-mvgh8te4-b51963` compared
  with `scan-mvgh4l7o-99e80c`: `PARTIAL`, 2 matched installations, 105 startup
  entries and 26 security observations compared, 1 `AMBIGUOUS_MATCH` change
  (three same-named scheduled-task records), 0 findings. The task cap
  prevented add/remove claims. The comparison and one change survived a
  backend restart. Full scans took ~162–168 s on this machine, consistent with
  the known sequential metadata cost.

## Investigator prompt + AI analysis contract

- `prompts/freefire-investigator.md` — versioned prompt (front-matter `id`,
  `version`, `updated`) for evidence analysis. It forbids inventing evidence,
  requires finding-ID references, separates facts from hypotheses, and
  forbids declaring cheating from a filename match, modified file, unsigned
  file, or Defender exclusion alone.
- `src/ai/prompts.ts` — prompt loader with explicit errors
  (`INVALID_PROMPT_ID`, `PROMPT_NOT_FOUND`, `PROMPT_INVALID`).
- `src/ai/analysis-contract.ts` — zod schemas + parsers for `ScanContext`
  and `AIAnalysisResult` with runtime validation
  (`INVALID_SCAN_CONTEXT` / `INVALID_AI_RESPONSE`).
- `src/ai/analysis-pipeline.ts`, `evidence-context.ts` and
  `src/scanner/analysis/investigation-report.ts` — the implemented advisory
  pipeline: completed scans select bounded/redacted evidence, requests are
  contract-validated, invented evidence/finding references are removed,
  analyses are stored separately from deterministic findings, and reports
  export as JSON or escaped Markdown.

## Security model (this phase)

- Binds to `127.0.0.1`; every admin route checks the client is loopback.
- API keys stay on the server in `.data/ai-config.json`; never in the
  frontend bundle, `localStorage`, or API responses.
- SSRF protection: `http`/`https` only, no embedded credentials; loopback,
  private, reserved, and link-local ranges are blocked (cloud metadata
  addresses `169.254.169.254` / `metadata.google.internal` are *always*
  blocked). Loopback/private targets are allowed only for the Ollama
  provider or when `DYNIX_ALLOW_LOCAL_AI=true`. Hostnames are re-resolved
  and re-checked at test time; redirects are rejected; 8 s timeout.
  Known limitation: a DNS-rebinding race between the check and the request
  is not fully mitigated at this phase.
- Authentication is available (Argon2id email/password + Google OIDC + GitHub
  OAuth) with opaque `HttpOnly` session cookies. `AUTH_ENFORCE_SESSIONS`
  defaults to off outside production, so a trusted local machine can still use
  the API without signing in; enable it to require a session everywhere.
  Authenticated accounts are not yet authorized per-scan (no ownership
  checks), so this phase provides identity and session security, not
  multi-tenant isolation.

## Authentication (Phase 6)

Accounts and OAuth live in `src/auth/` and `src/routes/auth.ts`. There is no
external auth service and no client-side token storage: the browser holds only
an opaque, `HttpOnly` cookie. All auth state is server-side SQLite.

Step-by-step provider setup and troubleshooting: [`docs/oauth-setup.md`](../docs/oauth-setup.md).

### Endpoints

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/auth/register` | Email + password (min 8 chars). Returns 201 without revealing whether the email exists. Local accounts are usable immediately; there is no email verification step (`emailVerified: true`). |
| `POST` | `/api/auth/login` | Generic `INVALID_CREDENTIALS` for unknown email or wrong password. |
| `POST` | `/api/auth/logout` | Revokes the session and clears the cookie. |
| `GET` | `/api/auth/me` | Current user, or `401 UNAUTHENTICATED`. |
| `GET` | `/api/auth/providers` | Which providers are configured (never exposes secrets). |
| `POST` | `/api/auth/password/forgot` | Single-use reset token, 1 h TTL; always `202 { status: "accepted", emailDelivered }` (no account enumeration). |
| `POST` | `/api/auth/password/reset` | Revokes every session for the account. |
| `GET` | `/api/auth/google/start` / `callback` | OIDC + PKCE S256 + nonce; state bound to a second cookie. |
| `GET` | `/api/auth/github/start` / `callback` | OAuth 2.0; requires a verified email. |

### Google setup

1. Google Cloud Console -> **APIs & Services -> Credentials -> Create
   credentials -> OAuth client ID -> Web application**.
2. Authorized redirect URI:
   `http://127.0.0.1:3001/api/auth/google/callback`.
3. Put `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in `server/.env` and restart.

### GitHub setup

1. GitHub -> **Settings -> Developer settings -> OAuth Apps -> New OAuth App**.
2. Homepage URL: `http://127.0.0.1:5175`.
3. Authorization callback URL:
   `http://127.0.0.1:3001/api/auth/github/callback`.
4. Put `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` in `server/.env` and restart.

Both callbacks redirect to `APP_ORIGIN/?auth=success` or
`APP_ORIGIN/?auth_error=<code>`; the SPA turns that into a notice and strips
the query string.

Live Google and GitHub OAuth consent round trips were verified on 2026-12-27 in
an isolated temp DB with the configured provider credentials: both callbacks
returned 302, `/api/auth/me` returned 200, both temp users and OAuth identities
were created with `email_verified=1`, and both sessions were issued. Live SMTP
password-reset delivery through the configured Gmail account was also verified
the same day in a separate isolated temp DB (see Email delivery below).

### Email delivery

Local password accounts need no email verification at all: registration
returns an immediately usable account and the API reports `emailVerified: true`.
The email transport is used only for password-reset links. `EMAIL_PROVIDER=none`
(default) is honest about the limitation: the reset request is accepted, the
UI says the email could not be sent, and the token is never logged or returned.
Set `EMAIL_PROVIDER=file` to append messages to
`server/.data/dev-mail/outbox.jsonl` (mode 0600, refused in production) and
copy the link from there.

Set `EMAIL_PROVIDER=smtp` for live delivery through a submission server
(`SMTP_HOST`, `EMAIL_FROM` and, optionally, `SMTP_PORT`, `SMTP_USER` /
`SMTP_PASS`). Choosing `smtp` without a host or sender fails at startup
instead of silently downgrading to `none`. The transport requires STARTTLS
when `SMTP_SECURE=false` and never authenticates on a plaintext connection;
`SMTP_SECURE=true` uses implicit TLS (default port 465). `SMTP_ALLOW_INSECURE=true`
is only for a local relay or test harness. A send reports
`emailDelivered: true` only after the server accepts `DATA`; connection, TLS
or authentication failures return `emailDelivered: false`. The transport is
implemented with Node's `net`/`tls` modules - no extra mail dependency, no
credentials in responses or logs. `/api/auth/providers` reports
`emailDelivery: "smtp"` once configured. Live delivery was verified on
2026-12-27 with the configured Gmail account in an isolated temp DB:
`EMAIL_PROVIDER=smtp`, `smtp.gmail.com:587` STARTTLS, `POST
/api/auth/password/forgot` returned `202 {"status":"accepted","emailDelivered":true}`
in about 5.0 s, the reset email arrived in the Gmail inbox, the emailed token
completed `POST /api/auth/password/reset` (`200`) and login with the new
password (`200`), and token reuse was rejected (`400`); the real local database
was untouched. Earlier live probes against `smtp.gmail.com:587`,
`smtp.gmail.com:465`, `smtp-mail.outlook.com:587` and `smtp.zoho.com:587` also
verified the fail-closed `535` path (`emailDelivered: false`, no crash, no
leaked values).

### Security notes

- Argon2id (m=19456, t=2, p=1) with timing equalization for unknown emails.
- Opaque 32-byte session tokens, only SHA-256 digests stored, new token on
  every login; `SameSite=Lax`, `HttpOnly`, `Secure` in production.
- Login/registration/reset limit: 10 attempts per 15 minutes per email+IP.
- OAuth state rows expire after 10 minutes and are single-use.
- A provider-verified OAuth email (Google `email_verified`, GitHub verified
  primary email) links to an existing account with the same verified email,
  including a local password account, so Google/GitHub sign-in keeps the same
  user id and history. Unverified provider emails never link and receive
  `ACCOUNT_LINK_REQUIRED` instead.
- Local password accounts have no verification gate. `ensureAuthSchema` stamps
  `email_verified_at = COALESCE(created_at, updated_at)` on any legacy local
  row that still had `NULL`; Google/GitHub accounts and their provider-verified
  identities are untouched.

## Tests

```powershell
npm test        # node:test - 631 tests (630 passed, 1 skipped on this host)
npm run typecheck
```

Coverage: health + CORS, config save/read/reset, secret redaction (the key
never appears in a response), URL validation, SSRF blocks (loopback/private/
link-local/metadata), provider connection failures against a local mock
server (200/401/500/closed port), error classification from provider bodies
(model-not-found on 404/400/422, URL-confirming 404, ambiguous 404 hedging,
permission-aware 403, stable 401/429 handling), live chat-reply tests incl.
the Groq OpenAI-compatible path, rate-limit handling (Retry-After honored
and capped at 60s, reset-header fallback, daily-quota detection, bounded
backoff, retry limits, no-retry on auth errors, in-flight de-duplication,
key-free retry logs), scan-data preservation when AI fails, DB schema
round-trips (scan jobs, findings, AI analyses) + cascade + enum constraints,
prompt loading (+ traversal rejection), analysis-contract validation with
labelled fixtures, the frontend API client's error mapping, scanner
lifecycle transitions, scanner contract validation (no value without a
status, no fabricated percentage, honest signature semantics, no
command/path requests), and evidence normalization from mocked collectors
(inaccessible processes, invalid raw values, provenance separation,
deterministic evidence IDs). The Windows engine has unit tests against a
mocked PowerShell runner (tolerant query parsing, honest Authenticode
mapping, real-file SHA-256, missing-file access statuses, abort behaviour)
and real-Windows integration tests that collect this machine's live process
inventory, hash a real file, and verify a real system binary's signature
(integration tests skip automatically off Windows). Part 3 adds persistence
round-trips (additive schema, contract-validated writes, idempotent appends,
ordered pagination, corrupted-row errors), orchestrator behaviour (queue
capacity, cancellation of queued and running scans, warning-aware terminal
states, per-path executable dedupe, rule-driven findings, invalid-rule
failure, restart recovery with `SCAN_INTERRUPTED`), and scanner API tests
over HTTP (202 start, strict empty request body, validated query params,
404/409/415 handling, loopback-only access, restart recovery on a real
file-backed database). Part 4 adds the analysis layer (R1–R3 rule behaviour
including grouping and no-double-reporting, the capped risk score and bands,
report statistics from evidence only, event-feed ordering with red risk /
warning / error / cancellation events) and API coverage for the events
cursor (incl. the pinned empty-batch `nextAfter`) and the report endpoint.
Phase 2B.1 adds emulator discovery tests: strict version/path normalization,
family classification (including tampered display names + key fallback),
registry parser tolerances, partial/failed/conflict status derivation,
location-hint deduplication, collector abort semantics, persistence
round-trips, API containment when the discovery step fails, and a real
Windows integration read of this machine's uninstall registry.
Phase 2B.2 adds file-integrity tests: relative-selection validation
(traversal/absolute/UNC/ADS/device names/whitespace), root and file reparse
containment, size/timeout/cancellation/change-during-hash semantics, honest
signature status mapping, soft access-denied and missing-file handling,
single-flight deduplication, contract enforcement (no hash value without
`COMPUTED`, no certificate on rejected paths), normalizer association/dedupe,
persistence + API exposure + failure containment, and real-Windows integration
tests for a signed executable copy, a real installed core file, and a
discovery-to-file-inspection run that never invents files for unlocated
installations.
Phase 2B.3 adds baseline tests: empty built-in catalog + explicit limitation,
optional local import (valid/duplicate/malformed/malformed-hash/unreadable),
trust-escalation rejection, exact match, mismatch, no-reference, unverified
comparison, incomplete hash, missing expected file, inaccessible path, unsigned
and invalid signatures, legitimate-update mismatch, conflicting references,
multiple installations/versions, duplicate evidence, finding dedupe,
persistence across restart, baseline-provider failure containment, API
validation, and a real-Windows end-to-end file → baseline engine run.
Phase 2B.4 adds complete-workflow API tests: no emulator installed (file
collection skipped, zero invented evidence), two installations through
discovery → file inspection → verified matches/mismatches/missing/denied
files → linked findings → report, conflicting verified references, and an
empty verified-baseline set that is reported as unverified rather than clean.
It also enforces a 2 MB bound on imported baseline files.
Phase 2C.1 adds read-only security-posture tests: successful Defender status,
unavailable Defender, alternative antivirus products, missing real-time fields,
exclusions (including empty and access-denied), unsupported platforms,
malformed payloads, timeouts, cancellation, partial provider failure, duplicate
suppression, profile-path redaction, no Defender-derived finding, no setting
mutation, AI-unavailable independence, persistence/idempotency/restart, API
containment and a real-Windows read-only collection.
Phase 2C.2 adds startup/persistence tests: empty result, valid Run and RunOnce,
per-user/machine-wide attribution, unsupported and access-denied sources,
malformed values, quoted/unquoted paths, arguments, environment references,
credential redaction, Startup-folder metadata, broken/outside-scope shortcuts,
path traversal, task unavailable/denied, task cap, cancellation, duplicate
normalization, entry caps, profile-path redaction, source-failure isolation,
no startup-derived finding, read-only fixed scripts, persistence/API
validation and a real-Windows read-only collection.
Phase 2C.3 adds historical-comparison tests: first scan `NO_HISTORY`, identical
observations, installation version/appearance/disappearance and ambiguity,
file hash/first-observation/unavailable/scope/signature transitions, startup
add/change/removal with source and cap safeguards, security configuration and
exclusion changes, incompatible platform/provenance/version/failed/cancelled
baselines, `COMPLETED_WITH_WARNINGS` baselines, redaction of the comparison
store, deterministic 1,000-change capping, idempotent persistence across a
reopened database, previous-scan selection, failure isolation and the full
automatic API flow with paging/validation. Real-Windows history was verified
by two consecutive scans and a backend restart.
Phase 2C.4 adds the module-status model and the integration/regression audit:
contract validation (a skipped module must state its reason), idempotent
per-(scan, module) persistence that survives a reopen, the
`GET /api/scanner/scans/:scanId/modules` endpoint with a status summary, an
honest status for every module in a scan (skipped prerequisites, isolated
module failures, cancelled and failed scans closing unfinished modules), and
a consolidated 20-scenario end-to-end suite covering the specification's
testing requirements (complete scan, no emulator, partial file inspection, no
baseline, baseline match/mismatch, unavailable Defender, denied startup source,
first-scan history, detected change, incompatible scope, cancellation, module
failure isolation, restart, evidence-link resolution, AI-provider independence,
duplicate-scan prevention, incomplete scans and the absence of any cheating
verdict).
Phase 2D.1 adds evidence-to-AI pipeline tests: a completed scan produces a
valid evidence request, partial scans keep their limitations, failed and
cancelled scans are refused before any provider call, evidence selection
excludes unrelated records, oversized evidence is bounded, omitted evidence is
reported, duplicates are removed, secrets and profile paths are redacted,
prompt-injection text stays untrusted data, the API key never reaches the
payload, the model may only cite supplied evidence IDs, malformed replies and
invented references are handled safely, provider failures (unreachable,
timeout, 429 with Retry-After, model-not-found) are classified without
breaking the deterministic scan, analyses persist across a restart and
duplicate concurrent analyses are refused.
Phase 2D.2 adds evidence-grounded finding analysis: the deterministic
situation engine (hash mismatch, no verified baseline, unsigned file, Defender
exclusion, startup entry, historical change, incomplete scan, no findings,
conflicting evidence), the four-category response contract (fact /
deterministic classification / AI interpretation / unresolved question), the
interpretation-certainty scale with an explicit `INSUFFICIENT_EVIDENCE`
result, removal of invented evidence and finding references, disagreement
reporting that never rewrites a finding, and the frontend interpretation
panel with honest failure states.
Phase 2D.3 adds investigation-report tests: a report from a completed,
partial, failed or cancelled scan, a machine without an emulator, a missing
baseline, a trusted-baseline mismatch, incomplete evidence, missing and
compatible history, an incompatible scope, an unavailable AI analysis, a
stored AI analysis, unchanged deterministic facts, schema validation, the JSON
round trip, Markdown escaping, the absence of secret material, persistence
across a restart, duplicate-report prevention, the API errors and the
unsupported export format.
Phase 2D.4 and 2E add the audit suites: provider configuration and secret
handling, SSRF rejection, the connection test, timeout/malformed/401/403
handling, 429 with and without `Retry-After`, daily quota exhaustion, the
maximum retry budget, analysis cancellation, prompt-injection evidence,
evidence-id validation, deterministic-finding preservation, historical
integrity, database restart, API validation, the module inventory, the
scan-to-report consistency, locked-database handling, duplicate writes and
export escaping.

## Structure

```
server/
  src/
    index.ts               entry — loads .env, builds app, listens, graceful shutdown
    app.ts                 Fastify instance, CORS, error handler, route registration
    env.ts                 environment parsing with defaults
    errors.ts              AppError + error body helper
    db.ts                  SQLite open + schema
    domain.ts              types/enums: scan jobs, findings, evidence refs
    repositories.ts        insert/read helpers for scan jobs + findings
    ai/
      adapters.ts          provider catalog + connectivity probes (incl. Groq)
      service.ts           config persistence + test orchestration + de-dup
      rate-limit.ts        Retry-After parsing + bounded retry decisions
      url-guard.ts         SSRF validation + DNS re-check
      prompts.ts           versioned prompt loading with explicit errors
      analysis-contract.ts ScanContext / AIAnalysisResult schemas + parsers
    auth/local-admin.ts    loopback-only preHandler for local admin routes
    scanner/
      contracts.ts         ScanJob / evidence / security / finding contracts
      lifecycle.ts         status vocabulary + enforced transitions
      ports.ts             collector / capability / findings / orchestrator boundaries
      capabilities.ts      honest availability reporting for this machine
      normalize.ts         raw collector output -> validated evidence
      emulator-normalize.ts version parsing + installation/conflict merging
      emulator-file-normalize.ts file evidence validation/dedupe + warning rollup
      security-normalize.ts bounded security observations + path redaction
      startup-normalize.ts  bounded startup entries, command parsing + redaction
      baseline.ts          trusted-baseline loader + import trust downgrade
      engine-error.ts      ScannerEngineError with explicit engine codes
      events.ts            console event contract + store-assigned sequences
      persistence.ts       additive scanner tables + transactional port implementation
      orchestrator.ts      background queue, capacity, cancel, restart recovery
      analysis/
        rules.ts           deterministic finding rules R1-R3 over evidence
        integrity.ts       pure file/baseline comparison + integrity findings
        risk.ts            capped heuristic risk score + bands
        report.ts          report aggregation + evidence-only statistics
        history.ts         pure historical comparison of compatible scans
        investigation-report.ts  versioned report schema + deterministic builder
        investigation-report-markdown.ts  escaped Markdown renderer
      ai/                 (see the AI section above)
      windows/
        powershell.ts      fixed-flag PS runner (timeout/abort/env-only values)
        processes.ts       Win32_Process query + tolerant parser
        collector.ts       Windows-native process inventory collector
        executable.ts      stat + streaming SHA-256 + Authenticode signature
        registry.ts        uninstall registry query + tolerant parser
        emulator-discovery.ts product classification, location probe, collector
        emulator-files.ts  bounded read-only file hash + Authenticode + version
        security-posture.ts fixed read-only Defender/Security Center collector
        startup.ts         fixed Run/RunOnce, Startup-folder and task collector
    routes/                health.ts, ai-config.ts, scans.ts, scanner.ts
  prompts/
    freefire-investigator.md   versioned evidence-analysis prompt (v1)
  tests/                   node:test suites (mocked OS adapters in tests/support)
```
