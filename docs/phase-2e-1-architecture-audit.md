# Phase 2E.1 — Complete Architecture & Implementation Audit

Date: 2026-10-20
Branch `main` · Commit `87c441d` · working tree uncommitted (2A→2D.4 preserved)
Status: **COMPLETE — architecture verified, no structural defect blocking release**

---

## 1. Real project state (verified, not assumed)

| Item | Actual value |
|---|---|
| Repository root | `dynix-trace` |
| Branch / commit | `main` / `87c441d` (uncommitted work preserved) |
| Root scripts | `npm run dev`, `npm run build`, `npm run typecheck`, `npm test` (vitest) |
| Server scripts | `npm start` (`node src/index.ts`), `npm run typecheck`, `npm test` (node:test) |
| Backend entry | `server/src/index.ts` → `server/src/app.ts` (Fastify 5) |
| Frontend entry | `src/App.tsx` (React 19 + Vite 8, hash router) |
| Database | `server/.data/dynix-trace.sqlite` (node:sqlite, WAL) |
| AI configuration | `server/.data/ai-config.json` (provider `custom`, Groq, `qwen/qwen3.8-27b`) |
| Ports | backend `3001` (host `127.0.0.1`), frontend dev `5175` |
| Tests | 490 server (node:test), 109 frontend (vitest + Testing Library) |
| Type checking | `tsc --noEmit` in both packages, strict mode |
| Build | `tsc --noEmit && vite build` |

## 2. Complete module inventory

**Frontend** — `src/App.tsx` (hash router, persistent scene), `src/data.ts`
(all copy), `src/index.css` (glass theme), `src/components/ui/*` (terminal,
scan dropdown, monogram, module status), `src/components/console/*` (viewer-only
console, terminal, findings list, scan status), `src/components/evidence/*`
(evidence view, emulator evidence, integrity overview, startup persistence,
security posture, history changes, AI interpretation, investigation report),
`src/components/docs/*`, `src/lib/*` (typed client, polling, event cursor,
active-scan lock, formatting).

**Backend** — `server/src/app.ts` (Fastify, CORS, error handler),
`server/src/routes/*` (health, ai-config, scans, scanner),
`server/src/scanner/*` (contracts, ports, persistence, orchestrator,
lifecycle, events, capabilities, baseline, normalizers, `analysis/*`
rules, integrity, risk, report, history, investigation-report),
`server/src/scanner/windows/*` (processes, executable, registry, emulator
discovery, emulator files, security posture, startup, powershell),
`server/src/ai/*` (service, adapters, analysis-contract, analysis-pipeline,
evidence-context, case-guidance, prompts, rate-limit, url-guard),
`server/src/auth/local-admin.ts`, `server/src/db.ts`, `server/src/env.ts`.

## 3. Architecture assessment

| Concern | Assessment |
|---|---|
| Layering | Clean: collectors (OS boundary) → normalizers → contracts → analysis → persistence → routes → client → UI. No layer reaches around another. |
| Contracts | Every persisted record has a zod contract and a parse helper; stored rows are re-validated on read. |
| Determinism | Rules, risk, integrity, history and the report are pure functions of persisted state; the AI is the only non-deterministic part and it is quarantined. |
| State | One `ScanJob` lifecycle; one SQLite file; additive `CREATE TABLE IF NOT EXISTS` migrations only. |
| Error handling | `AppError` + a single error handler; every route returns structured `{ error: { code, message, details } }`. |
| AI boundary | Separate tables, separate contracts, reference validation, advisory labelling, no write path into scanner records. |
| Frontend | Typed client with response validation, StrictMode-safe request de-duplication, one scan at a time (active-scan lock), honest loading/empty/error states. |
| Concurrency | One concurrent scan, bounded queue, `AbortController` cancellation, per-path executable metadata cache, in-flight AI de-duplication. |
| Security posture | Loopback-only admin guard, SSRF-guarded provider URLs, redacted secrets, no destructive operations anywhere. |

**No structural defect was found that requires re-architecting.** The five
defects found during this audit were behavioural and are fixed (see
`docs/phase-2d4-ai-integration-audit-report.md`, section D).

## 4. Detection coverage and its honest limits

| Area | Covered | Not covered (and stated) |
|---|---|---|
| Processes | inventory, path, signer, SHA-256, size, timestamps | kernel drivers, memory inspection, network connections |
| Emulators | BlueStacks 5 / MSI App Player discovery, version, install path | no 5.4 install exists on this machine; other brands are out of scope |
| Files | configured core files, root-confined, reparse-safe | whole-drive hashing, arbitrary user files |
| Baselines | deterministic version-aware comparison | **no verified vendor reference exists** → comparisons stay informational |
| Security | Defender status, preferences, exclusions, Security Center | third-party AV internals, EDR telemetry |
| Startup | Run/RunOnce (6 keys), Startup folders, bounded task actions | services, drivers, Winlogon, AppInit, IFEO, WMI subscriptions |
| History | compatible-scan comparison over 4 domains | processes (ephemeral, intentionally excluded) |
| AI | explanation, correlation, next steps | it never decides, never reclassifies |

## 5. Tests, typecheck, build (actual)

- Server **490/490**, frontend **109/109**, both typechecks clean, production
  build successful (JS 659.14 kB / 195.52 kB gzip; CSS 105.18 kB / 17.76 kB
  gzip).
- New in this phase: 23 BDD scenarios for the AI integration/security audit
  (`server/tests/ai-integration-bdd.test.ts`) and 9 for architecture,
  end-to-end and hardening (`server/tests/phase-2e-bdd.test.ts`).

## 6. Findings

- No placeholder or mock in a production path.
- No duplicated implementation of an existing module.
- No unbounded loop, queue or retry.
- The AI analysis is optional everywhere; removing it would leave a complete
  deterministic product.

## 7. Status

**COMPLETE.** The architecture matches the specification, every module is
implemented and integrated, and the remaining work is verification and
documentation.
