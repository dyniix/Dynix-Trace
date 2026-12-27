# DYNIX TRACE

**Scan the signal. Trace the evidence. Reveal the truth.**

DYNIX TRACE is a read-only Windows integrity console for competitive gaming.
It collects real local evidence (process inventory, emulator installations and
files, startup persistence, Defender/Security Center posture and compatible
scan history), computes deterministic findings and a transparent heuristic
risk score, and presents the evidence in a desktop-style React UI packaged as a
native Electron application.

An optional advisory AI layer can explain persisted evidence by reference
only. It never changes recorded evidence, never invents evidence IDs and never
declares cheating.

> **Release status:** source is public under the MIT License. The Windows
> installer is an **unsigned controlled-demo build** and is **not published as
> a public release** until Authenticode code signing is arranged. Installer
> legal documents are explicitly marked drafts
> (`1.0.0-draft`, "Counsel Review Required").

## Safety and scope

- **Read-only.** DYNIX TRACE never terminates processes, edits or deletes
  scanned files, modifies security settings or touches any game process.
- **Evidence, not verdicts.** File names, unsigned binaries, hash changes,
  startup entries and Defender exclusions are observations to inspect, never
  proof of cheating. No rule or AI answer declares that someone cheated.
- **Local-only by default.** The Fastify backend binds to `127.0.0.1`; there is
  no telemetry or cloud sync. API keys and OAuth/SMTP secrets live only in the
  gitignored `server/.env` / `server/.data/` on your machine.
- **Honest states.** Checks that are unsupported, skipped, denied, partial or
  unavailable say so explicitly with reasons instead of inventing results.

## What is included

| Workspace | Purpose |
|---|---|
| `src/` | React 19 + Vite 8 + TypeScript + Tailwind CSS v4 frontend: loading/sign-in gate, hero, console, evidence browser, Docs and investigation reports. |
| `server/` | Fastify 5 + `node:sqlite` backend: scanner orchestration, read-only Windows collectors, deterministic rules, evidence persistence, advisory AI pipeline, accounts/sessions and OAuth, local admin API. |
| `desktop/` | Native Windows packaging: Electron app host, setup installer host/engine and React setup-wizard UI. Builds a per-user installed application and `DYNIX TRACE Setup.exe`. |
| `desktop/installer/` | Setup wizard UI (native IPC only when the real installer host bridge is connected; browser preview stays simulated). |
| `docs/` | Architecture, phase audits, verification reports and OAuth setup guide. |
| `dist/` | Current production frontend build output. |

### Scan and evidence workflow

1. **Start a scan** from the hero (**INITIATE SCAN**), choosing one of the
   target game profiles. Scans run in the background with real progress and
   cancellation; only one home-initiated scan can be active at a time.
2. **Collect read-only evidence** on Windows: process inventory, emulator
   discovery, bounded emulator file hashing/signature inspection, trusted
   baseline comparison, startup persistence, security posture and compatible
   historical comparison. Every module reports `COMPLETED`, `PARTIAL`,
   `SKIPPED`, `UNAVAILABLE`, `FAILED` or `CANCELLED` with timing and reason.
3. **Review deterministic results**: three transparent detection rules,
   capped heuristic risk bands (`LOW` to `HIGH`), findings with evidence
   references, coverage/statistics and module status.
4. **Investigate**: Evidence panels for emulator files, baseline integrity,
   startup persistence, security posture, historical changes, advisory AI
   interpretations and a per-scan investigation report exported as JSON or
   escaped Markdown.
5. **Account gate**: email/password (Argon2id) and Google/GitHub OAuth are
   available; local password accounts sign in immediately with no email
   verification step, and the browser holds only an opaque `HttpOnly` session
   cookie. Scans identify the signed-in user but are not ownership-scoped.

### Native desktop app and setup installer

- Installed app (`DYNIX TRACE.exe`) launches the existing frontend and backend
  on loopback, with production session enforcement on and local AI disabled by
  default.
- Setup wizard validates the target path, verifies payload SHA-256 hashes,
  stages and atomically installs, supports shortcuts (optional), writes a
  per-user HKCU uninstall entry, generates an embedded SHA-256 payload manifest
  and ships with `--self-test` diagnostics.
- The installer uses an edge-to-edge 860x560 frameless window with a 44 px
  header and native minimize/close controls only when the host bridge is
  connected.
- Verified on 2026-12-26 on Windows 11: frontend **149/149**, server **600
  passed + 1 skipped / 601**, desktop **15/15**, root/server typechecks and
  installer lint clean, production build clean, packaged self-test **24/24 +
  embedded app 22/22**, 21-step interactive E2E passed (`ok: true`, 70.2 s), and
  Electron Docs/Evidence UI harness passed. See
  [`docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md`](docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md).

## Requirements

- **Node.js >= 23.6** (verified with Node v26.13.1 / npm 11.x). The server runs
  TypeScript directly through Node's built-in type stripping, so no backend
  build step is required for development.
- **Windows 10/11** for the real scanner collectors and native desktop build.
  Non-Windows hosts can run the frontend/backend test suites, but scanner
  capabilities honestly report unavailable.
- A Chromium-family browser for frontend development.

## Quick start

```powershell
# from the repository root
npm install
cd server
npm install
cd ..

# frontend (http://127.0.0.1:5175) + backend (http://127.0.0.1:3001)
npm run dev:all
```

Or run each workspace separately:

```powershell
npm run dev        # frontend only
npm run dev:server # backend only (equivalent: cd server; npm run dev)
```

The frontend dev server binds to `127.0.0.1:5175`; the backend binds to
`127.0.0.1:3001` by default. The browser app's startup gate uses real
server-backed sessions; the backend ships with `AUTH_ENFORCE_SESSIONS=false`
outside production so local demo usage stays possible. The packaged desktop app
sets `AUTH_ENFORCE_SESSIONS=true` and `DYNIX_ALLOW_LOCAL_AI=false`.

Copy `server/.env.example` to `server/.env` to customize configuration. Never
commit `server/.env`, `server/.data/`, the SQLite database, or any API keys.
See [`server/README.md`](server/README.md) for all environment variables, API
endpoints, storage layout and security notes, and
[`docs/oauth-setup.md`](docs/oauth-setup.md) for Google/GitHub OAuth setup.

### Configuration highlights

| Variable | Default | Purpose |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `3001` | Backend bind address and port. Keep loopback-only. |
| `CORS_ORIGINS` | `http://localhost:5175,http://127.0.0.1:5175` | Allowed dev browser origins. |
| `DATA_DIR` | `.data` under `server/` | SQLite database, AI config and local data. |
| `DYNIX_ALLOW_LOCAL_AI` | `false` | Allow local/private AI provider URLs (e.g. Ollama); desktop app keeps this `false`. |
| `AUTH_ENFORCE_SESSIONS` | `false` dev (`true` in production) | Require a signed-in session for API requests. |
| `EMAIL_PROVIDER` | `none` | `none`, `file` (local dev outbox) or `smtp` (live submission; see `SMTP_*` in `server/.env.example`). |
| `GOOGLE_CLIENT_*` / `GITHUB_CLIENT_*` | empty | OAuth credentials; providers stay disabled until configured. |

## Tests and builds

Run commands from the repository root unless noted otherwise:

```powershell
# frontend
npm test               # Vitest + Testing Library (17 files / 149 tests)
npm run typecheck      # tsc --noEmit
npm run build          # tsc --noEmit + vite build -> dist/

# backend
npm --prefix server test       # node:test (628 tests: 627 pass, 1 skipped on this host)
npm --prefix server run typecheck

# desktop engine/helper tests
npm --prefix desktop test      # 15 tests

# setup wizard UI lint
npm --prefix desktop/installer run lint
```

### Build the native Windows app and setup installer

Install all workspaces first (`npm install` at root, `server/`,
`desktop/` and `desktop/installer/`), then from the repository root:

```powershell
npm --prefix desktop run build
```

Outputs (gitignored):

- `desktop/build/` — staged frontend, compiled backend, packaging metadata,
  `build-info.json` and the installer UI bundle.
- `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64/` — `DYNIX TRACE Setup.exe`
  plus `SHA256SUMS.txt`.

The build is explicitly **unsigned** (`signed: false` in `build-info.json`).
Run the packaged self-test from `desktop/` after building:

```powershell
$env:DYNIX_INSTALLER_SELF_TEST_OUT = "$env:TEMP\dynix-packaged-selftest.json"
& ".\release\DYNIX-TRACE-Setup-1.0.0-win-x64\DYNIX TRACE Setup.exe" --self-test
```

### Setup wizard preview

```powershell
cd desktop/installer
npm install
npm run dev     # http://127.0.0.1:3000 browser preview (native controls hidden)
```

## Architecture

```
src/                 React frontend (hash router; persistent WebGL scene)
  components/        ui/ (hero, gate, loading, AI panel), console/,
                     evidence/ (readings + panels), docs/
  lib/               scanner-api, auth-api, session, active-scan,
                     use-scan-polling, use-scan-events, use-section-nav
server/
  src/
    scanner/         contracts, lifecycle, orchestrator, capabilities,
                     read-only Windows collectors (processes, emulator
                     discovery/files, baselines, startup, security, history),
                     normalization, deterministic rules, module status
    ai/              provider adapters/config, SSRF guard, prompts,
                     evidence selection, analysis pipeline/contracts,
                     finding analysis, investigation report
    auth/            password hashing, sessions, OAuth (Google/GitHub),
                     email outbox, rate limiting, loopback/guard helpers
    routes/          scanner, auth, admin/AI routes
  tests/             node:test unit/integration/API suites
desktop/
  app-host/          installed-app Electron host + loopback static server
  installer-host/    setup host, install engine, payload verification
  installer/         setup wizard React UI
  tests/             desktop engine/helper tests
  scripts/build.mjs  packaging pipeline + manifest/SHA256SUMS generation
docs/                audits, phase reports, OAuth guide, verification report
```

The backend uses `server/src/scanner/windows/` collectors that are read-only
PowerShell/CIM/registry queries with bounded timeouts and output caps. No
anti-cheat bypass, kernel driver, process injection or game modification is
included. See [`server/README.md`](server/README.md) for the full phase-by-phase
technical detail and API table.

## Known limitations and external verification gaps

- **Code signing:** both `DYNIX TRACE Setup.exe` and the embedded
  `DYNIX TRACE.exe` report `NotSigned`; no public installer release is
  published until an Authenticode certificate is available. SmartScreen may
  warn.
- **Legal documents:** setup-wizard legal copy is a draft
  (`LEGAL_DOCUMENT_SUITE_VERSION = '1.0.0-draft'`) with entity, jurisdiction,
  contact, address, date and license placeholders awaiting counsel review.
- **Live OAuth / SMTP verification:** Google and GitHub OAuth consent round
  trips were verified end to end on 2026-12-27 in an isolated temporary DB with
  real provider credentials (not committed). Live SMTP delivery to a real
  mailbox still awaits valid provider credentials (the transport ships, is
  tested against a local mock server, and its STARTTLS / implicit TLS and
  AUTH-rejection paths were verified against live Gmail, Outlook and Zoho
  submission endpoints with a probe address). Not live-verified: a verified
  vendor hash baseline (none exists in the repo; comparisons stay
  informational); genuine live installations of all four supported emulator
  families also remain unverified (only the owner's MSI 5-family EveStacks
  install exists on this machine). Discovery recognises the real-world
  installer variants (`BlueStacks_bgp64` / "BlueStacks (64-bit)" for
  BlueStacks 4, `BlueStacks_msi2` for MSI App Player 4, `BlueStacks_nxt`
  for BlueStacks 5, `BlueStacks_msi5` for MSI App Player 5), but fixtures
  are not a substitute for a genuine install from each family.
- **Scanner coverage:** process metadata collection is sequential and can be
  slow on large process lists; baseline comparisons are informational until a
  trusted reference set is supplied. Scan modules honestly report skipped,
  unavailable or partial states.
- **Ownership scope:** accounts/sessions exist, but scans are not isolated per
  user in the local single-user database.

## License

[MIT](LICENSE) © 2026 dyniix. Third-party dependencies remain under their own
licenses.
