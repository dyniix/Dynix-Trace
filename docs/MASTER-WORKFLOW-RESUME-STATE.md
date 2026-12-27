# DYNIX TRACE - Master Workflow Resume State

- **Master Workflow File**: local prompt reference (not distributed in the public repository; 7,607 lines; phase markers verified).
- **Current Branch**: `main`
- **Working Tree Status**: Public source release prepared under the MIT License. Phases 2A-6E, the V1-V4 verification, audits, Phases 3A-3E, 4A-4F, 5 / 5b, Phase 6 authentication and native desktop packaging are committed and pushed to `main`. `dist/` contains a clean production build. Desktop build/release output lives in `desktop/build/` and `desktop/release/` (gitignored, not published while unsigned).
- **Provider Connection Test**: **PASSED** on 2026-10-21 (`custom` / Groq `qwen/qwen3.8-27b`, live reply "OK", **432 ms**, 1 attempt, 0 wait; stored API key used, never displayed, config hash unchanged).

- **Latest Verified Completed Task (2026-12-27, branded icon rebuild + BlueStacks 5 uninstall)**: **DYNIX logo baked into app and installer exes; Discord share zip refreshed; genuine BlueStacks 5 removed with EveStacks untouched** — `desktop/assets/dynix-trace.ico` (38,245 B; PNG-in-ICO 16/24/32/48/64/128/256 rendered from `public/icon.svg`) added; `desktop/scripts/build.mjs` asserts the icon exists and passes `icon` to both `packager()` calls. Rebuild (`npm --prefix desktop run build`): 47.5 s, 3,229 payload files / 374.6 MB, manifest SHA-256 `8fad301a3205cb7153679f68fb711224a4faec2588d69fb1620d41e1601a87ab`; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac` (239.3 MB); extracted icons from installed app and setup exe both show the DYNIX "D" tile. Packaged self-test exit 0, **24/24 + embedded app 22/22** (`%TEMP%\opencode\dynix-packaged-selftest-20261227-164036.json`). Refreshed Discord zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: 394.83 MB, 3,731 entries, 0 `.env`/`.data`/`.sqlite` entries, SHA-256 `9e023087fcc07248342f59738e9e71d0f7d1439aa88b7bbbf74e3883f43de4d1`, includes `READ-ME-FIRST.txt` and `dynix-trace-logo/`. Official BlueStacks 5.22.166.1003 uninstalled via its elevated uninstaller: `C:\Program Files\BlueStacks_nxt`, uninstall key `BlueStacks_nxt`, `C:\ProgramData\BlueStacks_nxt` and `BlueStacksDrv_nxt` all gone; owner's EveStacks `C:\Program Files\BlueStacks_msi5`, its uninstall key and running `BlueStacksDrv_msi5` verified intact. Section 18 of `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md`.
- **Previous Verified Completed Task (2026-12-27, genuine BlueStacks 5 live scan + Discord share build)**: **Official BlueStacks 5.22.166.1003 installed alongside EveStacks and detected as CONFIRMED on a real isolated scan; installer rebuilt and zipped for private Discord sharing** — official full installer (`BlueStacksFullInstaller_5.22.166.1003_amd64_native.exe`, 3,563.42 MB, SHA-256 `dbe8b99d…dcab7` matching the winget manifest) installed silently (elevated once) to `C:\Program Files\BlueStacks_nxt`; the existing EveStacks `C:\Program Files\BlueStacks_msi5` install was not uninstalled/modified (only its running HD-Player was closed). `HD-Player.exe` 5.22.166.1003 (`Nougat32`) was live during the scan. Desktop rebuilt (`npm --prefix desktop run build`): 3,229 payload files / 374.6 MB, manifest SHA-256 `2888c90f84d5210675000a9d919ae64424a0d62473ca299feb0044c689bc5c4a`; packaged self-test exit 0, **24/24 + embedded app 22/22**. Isolated scan `scan-my5qlxll-5a2b2f` (`free_fire`, temp DATA_DIR `%TEMP%\opencode\dynix-bs5-scan-20261227`, port 3199): `COMPLETED_WITH_WARNINGS`, 243 processes, 2 findings, 55.2 s; `bluestacks-5` **CONFIRMED** (`5.22.166.1003`, major 5 `MATCH`, `C:\Program Files\BlueStacks_nxt`), all 6 BlueStacks 5 files `VALID` Authenticode (`CN="Now.gg, INC"`); untouched EveStacks `msi-5` remains `VERSION_MISMATCH` (6.99.99.999, 4 VALID + 2 UNSIGNED files); `bluestacks-4`/`msi-4` NOT_DETECTED. Real DB untouched (LastWriteTime 14:01:17, SHA-256 `a5fb639a…4b8173`); temp backend stopped. Discord friend zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip` (394.8 MB, SHA-256 `6cbd09b4…adc32`) contains the rebuilt setup folder + `READ-ME-FIRST.txt` and 0 `.env`/`.data`/`.sqlite` entries; friends sign up with a local email+password account (no verification mail) and no server secrets ship. Section 18 of `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md`.
- **Previous Verified Completed Task (2026-12-27, live SMTP password-reset delivery)**: **Gmail SMTP password-reset delivery verified end to end in an isolated temp database** — temp backend on `127.0.0.1:3001` with `DATA_DIR=%TEMP%\opencode\dynix-smtp-live-20261227` loading the real `server/.env` (`EMAIL_PROVIDER=smtp`, `smtp.gmail.com:587` STARTTLS; credentials never printed); real `server/.data/dynix-trace.sqlite` untouched (SHA-256 unchanged). `/api/auth/providers` returned `{"google":true,"github":true,"email":true,"emailDelivery":"smtp"}`. Temp local account `dynixprime@gmail.com` registered (`201`); `POST /api/auth/password/forgot` returned `202 {"status":"accepted","emailDelivered":true}` in about 5.0 s after Gmail accepted `DATA`. The reset email arrived in the `dynixprime@gmail.com` Gmail inbox (TLS IMAP read): subject `Reset your DYNIX TRACE password`, link `http://127.0.0.1:5175/#reset/<token>` (token never printed). `POST /api/auth/password/reset` with the emailed token returned `200 {"ok":true}`, login with the new password returned `200`, the temp DB token row had `consumed_at` set, and reusing the token returned `400`. Temp server stopped and temp DB removed after capture; server log clean. Gmail app password remains only in gitignored `server/.env` (not committed). Per-scan ownership remains open. Full detail under "Completed Verification: Live SMTP Password-Reset Delivery (2026-12-27)".
- **Previous Verified Completed Task (2026-12-27, live Google + GitHub OAuth round trips)**: **Both real OAuth consent round trips succeeded end to end in an isolated temp database** — temp backend on `127.0.0.1:3001` with `DATA_DIR=%TEMP%\opencode\dynix-live-auth-20261227` and Vite frontend on `127.0.0.1:5175`, using the real OAuth client credentials already in `server/.env` (values never printed); real `server/.data/dynix-trace.sqlite` and its identities untouched. `/api/auth/providers` returned `{"google":true,"github":true,"email":true,"emailDelivery":"file"}`. Google: browser consent -> `GET /api/auth/google/callback` 302 in 779 ms -> `/api/auth/me` 200; temp DB user `dynixprime@gmail.com` (`email_verified_at` set), `oauth_identities` row provider `google`, `email_verified=1`; session expiring 2027-01-26. GitHub: browser consent -> `GET /api/auth/github/callback` 302 in 1581 ms -> `/api/auth/me` 200; temp DB user `playwithnik11@gmail.com` (`email_verified_at` set), `oauth_identities` row provider `github`, `email_verified=1`; OAuth state consumed at 08:55:10.621Z; session expiring 2027-01-26; browser `/api/auth/me` returned that email. Temp servers stopped, tabs closed, temp DB removed after capture. Live mailbox SMTP delivery was verified later the same day in an isolated temp DB; per-scan ownership remains open. Full detail under "Completed Verification: Live Google + GitHub OAuth Round Trips (2026-12-27)".
- **Previous Verified Completed Task (2026-12-27, real-world emulator installer variants)**: **Emulator discovery now recognises real BlueStacks 4 64-bit and MSI App Player 4 installer variants** — web research against real uninstall snapshots found two gaps in the four-family classifier: BlueStacks 4's 64-bit build uses directory/key `BlueStacks_bgp64` and display name `BlueStacks (64-bit)`, and MSI App Player 4 uses directory/key `BlueStacks_msi2` (the `2` is an installer lineage ID, not the product major) even though it reports version 4.x. `server/src/scanner/windows/emulator-discovery.ts` now classifies both aliases (`bluestacks-4`, `msi-4`), probes `BlueStacks_bgp64` and `BlueStacks_msi2` under `%ProgramFiles%` / `%ProgramFiles(x86)%` (12 bounded marker checks), and picks the inferred default directory matching the uninstall key when a family has multiple default directories. `server/tests/windows-emulator.test.ts` adds alias classification, ambiguity/conflict rejection, real-directory probe coverage and key-matched inference tests. Verified: server **631 tests (630 pass, 1 skip)**, server typecheck clean, root typecheck clean, frontend **18 files / 158 tests** pass. Genuine BlueStacks 4, BlueStacks 5 and MSI App Player 4 installs remain absent on this machine; only the owner's modified MSI 5-family EveStacks install exists, so real-install confidence is high but not a substitute for hardware coverage.
- **Previous Verified Completed Task (2026-12-27, local-account no-verification cleanup)**: **Local password accounts have zero verification, legacy unverified rows backfilled, Google/GitHub sign-in untouched** - removed the last unused verification code: dropped `verificationMessage` from `server/src/auth/email.ts`, dropped `markEmailVerified` from `server/src/auth/repository.ts`, narrowed `AuthTokenKind` to `"password_reset"` and fresh-DB `auth_tokens.kind` CHECK to `('password_reset')` (existing DBs stay compatible). `ensureAuthSchema` in `server/src/auth/schema.ts` now idempotently runs `UPDATE users SET email_verified_at = COALESCE(created_at, updated_at) WHERE password_hash IS NOT NULL AND email_verified_at IS NULL`. Applied the same backfill directly to the real `server/.data/dynix-trace.sqlite` (1 row: `dynixprime@gmail.com` now `email_verified_at = 2026-10-21T08:12:03.923Z`); all 3 OAuth identities (`paljasvant30@gmail.com` Google, `playwithnik11@gmail.com` Google+GitHub) and the 1 active session were untouched; backup at `%TEMP%\opencode\dynix-show\dynix-trace.sqlite.bak-20261227-140117`. Added regression test for legacy LOCAL password account backfill and immediate `emailVerified: true` assertions on register/login/`/me` with empty outbox (`server/tests/auth.test.ts`, now 19 tests). Verification: server **629 tests (628 pass, 1 skip)**, server typecheck clean, root typecheck clean, frontend **18 files / 158 tests** pass. Repo-wide search confirms no active `#verify` / `email_verification` / `verificationMessage` / `AUTH_REQUIRE_EMAIL_VERIFICATION` / resend code remains; password reset remains token-based over `EMAIL_PROVIDER` (`none|file|smtp`).
- **Previous Verified Completed Task (2026-12-27, live SMTP provider handshake)**: **Real submission endpoints verified with a probe address; live delivery still blocked on credentials** — `sendSmtpMail` from `server/src/auth/smtp.ts` was run against real providers with an `.invalid` probe account: `smtp.gmail.com:587` STARTTLS → TLS/EHLO/AUTH PLAIN → `535` in 1721 ms; `smtp.gmail.com:465` implicit TLS → AUTH PLAIN → `535` in 1010 ms; `smtp-mail.outlook.com:587` STARTTLS → AUTH LOGIN → `535` in 6601 ms; `smtp.zoho.com:587` STARTTLS → AUTH PLAIN → `535` in 7060 ms. All failed closed as `{delivered:false, reason:"failed"}`; no credentials or body leaked. Isolated server (`PORT=3202`, temp `DATA_DIR`, `EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com:587`, probe creds): `/api/auth/providers` returned `emailDelivery:"smtp"`, register `201`, forgot `202 {"status":"accepted","emailDelivered":false}` in 1780 ms. At that time real mailbox delivery still needed valid provider credentials (resolved later the same day; see "Completed Verification: Live SMTP Password-Reset Delivery (2026-12-27)"). Full detail under "Completed Verification Attempt: Live SMTP Provider Handshake (2026-12-27)".
- **Previous Verified Completed Task (2026-12-27, launcher show + SMTP transport)**: **Packaged launcher + installed app shown on screen again; SMTP email transport implemented and verified against a local mock server** — the unsigned packaged `DYNIX TRACE Setup.exe` was driven through consent, permissions, preferences and install into `%TEMP%\opencode\dynix-show\install-show\DYNIX TRACE` (install 75.6 s), then Launch DYNIX TRACE started the installed app. Both windows were left open on screen and captured: Setup PID 12416 on "DYNIX TRACE Is Ready" ("DYNIX TRACE has been launched.") and app PID 12200 titled `DYNIX TRACE - Scan - Trace - Reveal` on the sign-in screen. After an interruption killed that pair, the show was re-run: stale temp uninstall key (pointing only at `%TEMP%\\opencode\\dynix-show`) removed, show driven again (install 67.9 s), both windows tiled and left topmost on screen: Setup PID 18172 and app PID 9884 (same temp path). SMTP work committed and pushed as `bbc9a0c`. Screenshots: `%TEMP%\opencode\dynix-show\01-launcher-legal.png` through `07-launcher-launched.png` and `08-desktop-app.png`; temp install only (no desktop/Start Menu/Startup shortcuts, no real LOCALAPPDATA install). SMTP: new `server/src/auth/smtp.ts` (Node `net`/`tls` only, no new dependency) supports implicit TLS (`SMTP_SECURE=true`, default port 465), STARTTLS required by default (port 587), AUTH PLAIN/LOGIN from `SMTP_USER`/`SMTP_PASS`, bounded timeouts, reply-size cap, dot-stuffing, base64 UTF-8 body, RFC 2047 subjects, header/envelope injection rejection, fail-closed on missing/rejected STARTTLS or auth failure, best-effort QUIT. `EMAIL_PROVIDER=smtp` wired fail-fast through `server/src/env.ts` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_ALLOW_INSECURE`, `EMAIL_FROM`), `email.ts`, `service.ts` (`/api/auth/providers` reports `emailDelivery:"smtp"`) and the frontend type. New `server/tests/smtp.test.ts`: 16 tests covering AUTH PLAIN/LOGIN against a mock SMTP server, STARTTLS fail-closed cases, auth rejection, silent-server timeout, unreachable server, injection rejection, env parsing, end-to-end forgot/reset link flow, and `emailDelivered:false` reporting. Verification: server **628 tests (627 pass, 1 skipped)**, server typecheck clean, frontend **18 files / 158 tests**, root typecheck clean. Live delivery to a real mail provider still needs provider credentials.
- **Previous Verified Completed Task (2026-12-27, live auth/baseline verification)**: **OAuth credentials + endpoints live-checked; email outbox verified; SMTP and vendor baseline remain blocked** — isolated server on port 3201 (`DATA_DIR` temp, `AUTH_ENFORCE_SESSIONS=true`): `/api/auth/providers` returned `{google:true, github:true, email:true, emailDelivery:"file"}`. `/api/auth/google/start` returned 302 to `accounts.google.com/o/oauth2/v2/auth` with matching client_id/redirect_uri, state, nonce, PKCE `S256`, scope `openid email profile`, and `dynix_oauth_state` cookie; `/api/auth/github/start` returned 302 to `github.com/login/oauth/authorize` with matching client_id/redirect_uri, state, scope `read:user user:email`, and state cookie. Both provider authorize endpoints answered 302. Token-endpoint probes with a deliberately invalid code: Google `400 invalid_grant "Malformed auth code."`; GitHub `200 bad_verification_code "The code passed is incorrect or expired."` (client credentials and redirect URI accepted). Bad-state callback rejected `302 /?auth_error=oauth_invalid_state`. Email: `EMAIL_PROVIDER=file` only; register `201`, forgot `202 emailDelivered:true`, local dev outbox row written with reset link. No SMTP transport exists (`none|file` only) and no local mail service; real SMTP delivery remains blocked. Trusted vendor baseline: built-in catalog `dynix-builtin-empty` (zero entries), no local baseline import configured, so baseline stays informational/UNAVAILABLE. Full interactive Google/GitHub login round trips still need a human consent in a browser.
- **Previous Verified Completed Task (2026-12-27, real hardware check)**: **Live real-machine emulator discovery + full scan on isolated DB** — only `C:\Program Files\BlueStacks_msi5` exists on this machine; it is the owner's MSI 5 install running under the modified "EveStacks" name (`?V? Stacks` / `ΞVΞ Stacks`, registry version `6.99.99.999`, `HD-Player.exe` product `EveStacks` 6.99.99.9999 by `Dev by Float`, unsigned) in the MSI 5-family slot. During the scan it was live: `HD-Player.exe` PID 5640 listening `127.0.0.1:5555`, `BstkSVC.exe` PID 5920, `HD-Adb.exe` PID 10488 (`C:\Program Files\BlueStacks_msi5\HD-Adb.exe`). No BlueStacks 5 (`BlueStacks_nxt`), BlueStacks 4, or MSI App Player 4 install exists. Real isolated scan `scan-my5j5ahg-db5365` (`free_fire`, temp DATA_DIR, port 3199): `COMPLETED_WITH_WARNINGS`, 239 processes, 3 findings, 80.6 s. Discovery: `bluestacks-5` NOT_DETECTED, `bluestacks-4` NOT_DETECTED, `msi-4` NOT_DETECTED, `msi-5` VERSION_MISMATCH (1); all 5 sources available, no warnings. Installation: `msi-5`, product `MSI App Player 5`, observed `6.99.99.999`, target `5`, versionMatch `MISMATCH`, category `VERSION_MISMATCH`, confidence `OBSERVED`, path inferred from vendor default + marker file, registry key `BlueStacks_msi5`; coverage `emulator-installation:msi-5` PARTIAL with that reason. Six emulator files hashed: 4 VALID signatures (`BstkRT.dll`, `BstkSVC.exe`, `BstkVMMgr.exe`, `HD-Common.dll` 5.22.75.6322 MSI App Player Engine), 2 UNSIGNED (`BlueStacksHelper.exe` 1.80, `HD-Player.exe` 6.99.99.9999 EveStacks). Trusted baseline UNAVAILABLE (informational finding only). Scan warning `STARTUP_PARSE_UNRESOLVED` x1. Real BS4 / MSI 4 / genuine BS5 / genuine MSI 5 hardware checks remain blocked on absent installations.
- **Previous Verified Completed Task (2026-12-27, desktop)**: **Unsigned desktop installer rebuilt with the simplified Evidence UI and four-family copy** — `npm --prefix desktop run build` exit 0 in 76.3 s; release folder `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64/`, build `2026-12-27T12:54:35.762Z`, **3,228 payload files / 392,748,573 bytes**, payload manifest SHA-256 `70604c58daea36932830abcddb892d81225501fc7aacc52138fe8c04fa05cf53`, unsigned (`NotSigned`). Packaged setup `--self-test`: exit 0, **24/24 checks + installed app 22/22**. Interactive CDP E2E on the new build: **`ok: true`, 21 steps**, install 16.3 s (16 progress samples), sign-up -> authenticated home -> Console passed, cleanup/registry/data isolation verified, 0 leftover processes. Desktop tests **15/15**, installer lint clean.
- **Previous Verified Completed Task (2026-12-27)**: **UI polish, low-end perf tier, and simplified Evidence verdict** — Evidence now opens on a plain "hacker hai ya nahi" verdict card (clean / suspicious / danger / running + band chip, four quick stats, top signals) with all 13 detailed panels collapsed under `Technical details` and lazily mounted only when opened. Low-end tier (`src/lib/device-perf.ts`) stamps `html[data-perf="low"]` from `prefers-reduced-motion`, `saveData`, `hardwareConcurrency <= 4`, `deviceMemory <= 4`, or `?perf=low` / `?perf=full`; CSS strips every `backdrop-filter`, grain/scanlines, scan sweep, auth orbs, glass shadow/shimmer/spin animations, and opaque surfaces replace them. `SceneBackground` mounts the two WebGL shaders, sparks, and seal only on full tier with an active window; otherwise static CSS gradient. Glitch fixes: clamped signature coverage 0–100, visible thin `.reading-scroll` for Evidence/Docs, sign-in heading wrap + scrollable short-viewport layout. Verification: frontend **18 files / 158 tests passed**, typecheck clean, production build clean.
- **Previous Verified Completed Task (2026-12-27)**: **Four-family major-line emulator model** — BlueStacks 5, BlueStacks 4, MSI App Player 5, MSI App Player 4 replace the old product-level / `5.4` / `any` targeting. Major-line matching (`5.x` / `4.x`) for both vendors, explicit-key-wins MSI classification, read-time legacy normalization for all stored emulator payloads (rows are not rewritten), migration 7 metadata-only no-op, and a junction path-validation fix in emulator file collection. Verification: frontend **17 files / 149 tests passed**, server **611 passed + 1 skipped / 612** (10 new legacy tests), desktop **15/15**, root + server typechecks clean, installer lint clean, production build clean. Full detail in "Completed Task: Four-Family Emulator Major-Line Model (2026-12-27)" below and section 14 of `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md`.
- **Previous Verified Completed Task (2026-12-26)**: **Native Windows desktop app + setup installer, frameless installer chrome fix, and redesigned Docs/Evidence views** (Electron host around the existing Fastify backend and React frontend; unsigned controlled-demo build). Release folder `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64/` (final build `2026-12-26T15:59:49.009Z`, 3,227 payload files / 392,700,902 bytes, Setup exe SHA-256 `859ddbb32a4ae278fe7e2959465f0d038dbcc5845d9e42a97234317b30545ccf`). Final suites at that time: frontend **149/149**, server **600 passed + 1 skipped / 601**, desktop **15/15**, typechecks + installer lint clean, Electron UI harness on final Docs/Evidence **passed**. Final 15:59 build passed packaged self-test **24/24 + embedded app 22/22** (37.4 s, bridge 7/7) and interactive E2E **ok: true** (21 steps, 70.2 s, including `setup.frameless-chrome`, cleanup and data isolation). Earlier 15:59 rerun attempts failed only under host commit exhaustion; the rerun passed after memory recovered with no source changes. Full detail in "Completed Task: Native Windows Desktop App + Setup Installer" below and section 13 of `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md`.
- **Public Source Publication (2026-12-26)**: source pushed to the public GitHub repository `dyniix/Dynix-Trace` under the MIT License (see `LICENSE`). Installer binaries are NOT published yet; release waits for an Authenticode code-signing certificate. Legal documents remain explicitly marked drafts (`1.0.0-draft`, counsel review required).
- **Previous Last Verified Completed Task**: **Phase 6A-6E - real authentication (email/password + Google OIDC + GitHub OAuth + server sessions)**. Server **585/585**, frontend **140/140**, both typechecks clean, production build clean, real-browser gate check passed. Full detail in "Completed Task: Phase 6A-6E" below and `docs/phase-6/authentication.md`.

- **Phase 5b (superseded by Phase 6E)**: **Google sign-in / sign-up screen (reference replica)**
  - New `src/components/ui/sign-up.tsx`: the sign-in screen that **gates the application** between the startup splash and the home screen � email step (Google + GitHub buttons, `OR` divider), password step, confirm step, the onboarding modal and the confetti celebration. The design is the **reference design** (`sign up page prompt.txt` + the reference screenshots): the floating gradient background, the glass pill inputs with the rotating conic border, the glass buttons, the press tilt and the travelling highlight.
  - Rebuilt on the project's own stack: `motion/react` instead of `framer-motion`, a DOM confetti burst instead of `canvas-confetti`, no `cva`, the project's `cn` and dark surface values instead of the shadcn CSS variables, the DYNIX monogram + wordmark instead of the placeholder logo, and **Playfair Display** as the display serif (`--font-display`).
  - New `src/lib/session.ts`: the local session in `sessionStorage` (`dynix.session`) with a blocked-storage fallback; `hasSession()` is the lazy initializer of the `signedIn` state, so there is no flash of the sign-in screen for a returning user.
  - Integrated in `App.tsx` as an **overlay** (`fixed inset-0 z-50`), not as a router branch: the route chunks keep loading during the splash, so the home screen is already in memory when the user signs in. The splash (`z-[100]`) stays above it.
  - **Real bug found and fixed**: the boot gate could keep the splash up for tens of seconds when a font request or a route chunk was slow. Both signals now have a deadline (fonts 1.2 s, route 3 s) and the 2.2 s cinematic floor is measured from the first paint.
  - The Google and GitHub buttons are **local placeholders** � no OAuth library, no client id, no token, no backend endpoint. The real identity provider round trip is the next phase and was deliberately not faked.
  - No new dependency (`motion`, `lucide-react` were already used); no backend change; the password is validated in the browser and discarded.
  - Server **568/568**, frontend **133/133** (6 new sign-up + 4 new session tests), typechecks clean, production build clean (JS 438.80 kB / 139.58 kB gzip, CSS 121.15 kB). The three steps were **rendered and captured in a real browser** (headless Edge) and match the reference screenshots.
  - Report: `docs/phase-5/PHASE_5_SIGN_IN_SCREEN.md`.
- **Previous milestone (Phase 5b, superseded by Phase 6):** **Phase 5 � Minimal Cinematic Loading Screen**
  - New `src/components/ui/loading-screen.tsx`: the **full "DYNIX" wordmark** on a **black** background (the separate "D" monogram is not shown) plus a thin **indeterminate** progress bar � nothing else (no heading, percentage, status text, card or button).
  - Integrated into `App.tsx`: the route views are now **code-split** (`React.lazy` + `Suspense`), so their chunks load **while the splash is up**; the splash steps aside only when the route chunk is resolved **and** `document.fonts.ready` resolves, with a **2.2 s** cinematic minimum. The web fonts are preloaded.
  - The splash is **unmounted** after its fade (no invisible overlay can swallow a click).
  - **Measured**: entry bundle 678.30 kB ? **427.39 kB** (136.33 kB gzip); the views became separate chunks (evidence 129.63 kB, hero 63.44 kB, console 33.36 kB, docs 8.77 kB).
  - CSS-only animation (`dynix-load-logo`, `dynix-load-sweep`); the project's global `prefers-reduced-motion` rule neutralises it automatically.
  - Server **568/568**, frontend **132/132**, typechecks clean, production build clean. No backend authentication was implemented.
  - Report: `docs/phase-5/PHASE_5_LOADING_SCREEN.md`.
- **Previous milestones:** **Phase 2E.4 � Final Verification & Release Readiness (with V1�V4)**
  - 2D.4 audit fixed five real defects: unrecorded malformed AI replies, report references to non-existent evidence, personal data in exports, missing AI-analysis cancellation, and immediate locked-database failures.
  - 2E.1�2E.4: architecture audit, end-to-end integration, hardening (report redaction, evidence-id validation, `BEGIN IMMEDIATE` + bounded busy timeout, analysis cancel route) and the release-readiness verdict.
  - Server: **490 / 490 tests passing** (23 AI-audit BDD + 9 2E BDD scenarios added); typecheck clean. Frontend: **109 / 109 passing**; typecheck clean; production build successful.
  - Real scan `scan-mvgpippi-6d38b8`: 226 processes, 0 findings, 175.8 s; report 32 ms; live AI analysis 3.96 s (52 evidence ids, certainty `INSUFFICIENT_EVIDENCE`); everything retrievable after a backend restart.
  - Reports: `docs/phase-2d4-ai-integration-audit-report.md`, `docs/phase-2e-1-architecture-audit.md`, `docs/phase-2e-2-e2e-integration.md`, `docs/phase-2e-3-hardening-report.md`, `docs/phase-2e-4-final-release-readiness.md`, `docs/final-verification-v1-architecture.md`, `docs/final-verification-v2-detection-security.md`, `docs/final-verification-v3-e2e-ai.md`, `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md`.
- **Verdict**: **READY FOR CONTROLLED DEMO** (not "limited release": no trusted vendor baseline, no real 5.4 hardware, no browser-E2E).
- **Remaining workflow**: Phases 1-6 are complete and verified. Live Google and GitHub OAuth round trips and Gmail SMTP password-reset delivery are now verified (2026-12-27, isolated temp DBs). Code/verification follow-ups: add per-scan ownership authorization, add a browser-E2E harness, and source a trusted vendor baseline. Owner-manual release prerequisites remain: Authenticode code-signing certificate, final legal inputs plus counsel review, trusted vendor baseline, and genuine emulator hardware coverage (BlueStacks 4/5 and MSI App Player 4).
- **Phase 4A ? 4F (2026-07-20) � COMPLETE**, reports in `docs/phase-4/`:
  - 4A: profile registry v2 (platform, required/optional evidence sources, applicable collectors, discovery methods, limitations, implementation status, expected scope, compatibility checks) + the per-source **evidence coverage** model (`scan_evidence_coverage`, migration v5, `GET �/coverage`) + profile-gated collectors.
  - 4B: finding **classifications**, evidence-driven **confidence** (separate from severity), and the structured explanation (observed / rule / rationale / evidence / not-concluded / next step); the findings API returns the deterministic rows *and* the explained view.
  - 4C: **user baseline lifecycle** (explicit confirmation, coverage gate, no silent replacement, retire) + deterministic **change classification** (`UNCHANGED`, `MODIFIED`, `NEWLY_OBSERVED`, `NO_LONGER_OBSERVABLE`, `UNABLE_TO_COMPARE`, `COLLECTOR_OR_SCHEMA_CHANGED`); migration v6.
  - 4D: **investigation dashboard** (latest status, profile, duration, coverage, incomplete checks, collection failures, findings, baseline comparison, recent scans) + filtered/paginated **scan history** + coverage and baseline-comparison views.
  - 4E: 1 MiB **body limit**, **Host-header (DNS-rebinding) guard**, verified error hygiene, resource-limit table, SQLite transaction/migration review, `npm audit` 0.
  - Server **568/568**, frontend **119/119**, both typechecks clean, production build clean.
  - Real Windows scan `scan-mvh18tx4-e36952` (`free_fire`, 291 processes, 0 findings, 110.7 s): coverage 3/8 complete with honest per-emulator reasons ("not the supported target (5.4)"); the baseline gate refused the first attempt (`INSUFFICIENT_COVERAGE`) and the comparison returned 2 � `UNCHANGED`.
  - **Release assessment: CONDITIONALLY_READY** (not READY_FOR_RELEASE_REVIEW: no game-specific detector, no browser E2E, no trusted reference).
- **Full application audit (2026-07-20)**: `docs/testing/FULL_APPLICATION_TEST_REPORT.md`.
  - Real Windows scan `scan-mvgqeq0r-8df2a2` (231 processes, 2 emulators, 108 startup entries, 26 security observations, 0 findings, 212 s) with **independent** `Get-FileHash` / `Get-AuthenticodeSignature` verification (3/3 hashes, 2/2 signatures matched).
  - 26 API routes exercised (20+ negative cases, all structured 4xx); backend and frontend started and left running; CORS handshake verified; backend restart verified.
  - Fixed: the Vite dev server now binds `127.0.0.1` (was IPv6-only, so `127.0.0.1:5175` was refused) and one flaky evidence-view test was de-flaked.
  - **Main gap for the next phase**: the game target chosen in the UI never reaches the backend � the scan body is strictly empty and there is no persisted per-game profile or game-scoped rule. DYNIX TRACE is currently a game-agnostic Windows integrity scanner.
- **Phase 3A � persisted game profiles (COMPLETE)**: `docs/testing/PHASE_3A_GAME_PROFILE_REPORT.md`.
  - The game target now reaches the backend: `POST /api/scanner/scans` requires `{ gameProfile }` from the strict allowlist (`minecraft_java`, `call_of_duty_mobile`, `free_fire`, `bgmi`, `valorant`); missing/malformed/unsupported identifiers are rejected with `VALIDATION_ERROR`.
  - Additive versioned migration (`scanner_schema_migrations`, v3 adds `scanner_jobs.game_profile`); the real database migrated with all 26 historical scans keeping `gameProfile = null` (unknown, never guessed).
  - The profile is returned by scan creation, scan detail, history, cancel and the investigation report; the UI shows it in the console footer and the report metadata.
  - Server **502/502**, frontend **113/113**, typechecks clean, build clean. Live: real scan with `free_fire` ? `COMPLETED_WITH_WARNINGS`, 232 processes, profile persisted and reported.
  - Still game-agnostic by design: the collectors and rules R1�R3 are unchanged, and the report says so explicitly.
- **Phase 3B � game-specific rule architecture (COMPLETE)**: `docs/testing/PHASE_3B_GAME_SPECIFIC_RULE_ENGINE_REPORT.md`.
  - Centralized versioned profile registry (5 profiles: display name, category, environment, required/optional evidence categories, applicable + not-implemented rule ids, capability statuses `IMPLEMENTED|NOT_IMPLEMENTED|NOT_INSPECTED|BLOCKED`, false-positive risks, unsupported detection categories).
  - Versioned game-scoped rule registry: a rule runs only when it applies to the scan's profile **and** its required evidence was collected; skipped rules are reported.
  - Findings now carry `gameProfile` + `ruleSetVersion` (migration v4, additive columns on `scanner_findings`); the investigation report gained a `gameCoverage` section.
  - **No new detection rule was invented**: every game-specific detector is registered as `NOT_IMPLEMENTED`/`BLOCKED` with its reason, because no trustworthy reference exists to state it against.
  - Server **517/517**, frontend **113/113**, typechecks clean, build clean; live scan with `minecraft_java` verified the coverage output.
- **Phase 3C � game-aware AI analysis (COMPLETE)**: `docs/testing/PHASE_3C_AI_GAME_ANALYSIS_REPORT.md`.
  - The AI request now carries a game context built from the persisted scan + the versioned registry (profile, applicable/not-implemented rules, implemented vs `NOT_IMPLEMENTED`/`NOT_INSPECTED`/`BLOCKED` capabilities, false-positive considerations, unsupported categories).
  - The response contract was extended (optional `gameProfile`, `potentialFalsePositives`); an answer for a *different* profile is rejected with `INVALID_AI_RESPONSE`.
  - New **adaptive request budget**: the pipeline measures the serialized request and shrinks the evidence selection deterministically until it fits the provider limit (fixes a live HTTP 413 at 26 kB).
  - Two real defects fixed: non-deterministic emulator-file evidence order (concurrent push ? indexed collection) and non-hermetic tests (a partial scanner override silently ran the real Windows collectors).
  - Server **526/526**, frontend **113/113**, typechecks clean, build clean.
  - Live provider result on scan `scan-mvgvz5c4-09e78b` (`minecraft_java`): COMPLETED in 4.2 s, certainty `INSUFFICIENT_EVIDENCE`, the model applied the registry's false-positive guidance ("unsigned wallpaper plugin is legitimate software") and named the missing coverage � no cheating verdict.
- **Phase 3D � detection validation (COMPLETE)**: `docs/testing/PHASE_3D_DETECTION_VALIDATION_REPORT.md`.
  - Per-game capability matrix (all five profiles: shared rules only, every game-specific detector `NOT_IMPLEMENTED`/`BLOCKED`), synthetic fixtures, positive/negative/incomplete rule results, false-positive checks, evidence traceability, game isolation, live scan results and performance numbers.
  - Server **534/534**, frontend **113/113**, typechecks clean, build clean.
- **Phase 3E � performance & production readiness (COMPLETE)**: `docs/performance/PHASE_3E_BASELINE.md` + `docs/performance/PHASE_3E_FINAL_REPORT.md`.
  - **Measured optimization**: the executable metadata stage now runs with bounded concurrency (4 workers). Process inventory **137.1 s ? 83.6 s**, total scan **150.8 s ? 109.5 s** (with *more* processes: 249 vs 231). The collected values and the evidence order are unchanged; concurrency 8 showed no further gain, so 4 was kept.
  - Also fixed: non-deterministic emulator-file evidence order (indexed collection instead of a shared array).
  - Verdict: **READY FOR CONTROLLED DEMO**; remaining gaps (no game-specific detector, no false-positive dataset, no browser E2E) are documented.

---

## Workflow Status Overview

| Phase | Description | Status | Verification |
|---|---|---|---|
| **2A** | Windows process inventory, orchestration, risk & report | **COMPLETED** | Server + frontend suites, live console |
| **2B.1** | Read-only emulator discovery (BlueStacks 5.4 / MSI 5.4) | **COMPLETED** | Unit, API and real-Windows integration tests |
| **2B.2** | Emulator file integrity & metadata engine | **COMPLETED** | Unit, API and real-Windows integration tests |
| **2B.3** | Trusted baseline & evidence-based detection | **COMPLETED** | Unit/API/real-Windows tests |
| **2B.4** | Full integration, E2E and security audit | **COMPLETED** | 277 server / 67 frontend, real scan + restart |
| **2C.1** | Windows security posture & Defender inspection | **COMPLETED** | 301 server / 74 frontend, real scan + restart |
| **2C.2** | Windows startup & persistence evidence | **COMPLETED** | 335 server / 80 frontend, real scan + restart |
| **2C.3** | Historical evidence correlation & change tracking | **COMPLETED** | 366 server / 90 frontend, two real scans + restart |
| **2C.4** | Advanced detection integration & regression audit | **COMPLETED** | 393 server / 95 frontend, real scan + restart |
| **2D.1** | Secure evidence-to-AI analysis pipeline | **COMPLETED** | 415 server / 95 frontend, live provider run |
| **2D.2** | Intelligent finding analysis & evidence reasoning | **COMPLETED** | 436 server / 103 frontend, live provider run |
| **2D.3** | Intelligent investigation reports & historical summaries | **COMPLETED** | 458 server / 109 frontend, real report + export |
| **2D.4** | Complete AI integration, security & regression audit | **COMPLETED** | 481 server, 5 defects fixed |
| **2E.1�2E.4** | Architecture, end-to-end, hardening, release readiness | **COMPLETED** | 490 server / 109 frontend, real scan + restart |
| **V1�V4** | Final verification reports | **COMPLETED** | 4 reports + master report |
| **3A�3E** | Game profiles, rule registry, game-aware AI, validation, performance | **COMPLETED** | 568 server / 119 frontend, live scans |
| **4A�4F** | Coverage, explainable findings, baselines, dashboard, hardening, validation | **COMPLETED** | 568 server / 119 frontend, real scan + restart |
| **5** | Minimal cinematic loading screen (code-split, unmounted splash) | **COMPLETED** | 568 server / 132 frontend, build clean |
| **5b** | Google sign-in / sign-up gate (reference replica, UI + local session) | **COMPLETED** | 568 server / 133 frontend, real-browser render |
| **6A–6E** | Real authentication: Google OIDC, GitHub OAuth, email+password, sessions | **COMPLETED (code + tests + live OAuth + live SMTP)** | Latest run 631 server tests / 158 frontend tests, typecheck + build clean; local email/password verified, Google + GitHub live OAuth consent round trips and Gmail SMTP password-reset delivery verified 2026-12-27 in isolated temp DBs (inbox receipt, reset, new-password login, token reuse rejected) |
| **Desktop** | Native Windows app + setup installer (Electron host, loopback backend, unsigned) + frameless installer chrome fix + Docs/Evidence redesign | **COMPLETED (unsigned)** | Final rebuild `2026-12-26T15:59:49.009Z`; frontend 149/149, server 601 (600 pass, 1 skipped), desktop tests 15/15, typechecks + installer lint clean, Electron Docs/Evidence UI harness passed; final-build packaged self-test 24/24 + app 22/22 (37.4 s), E2E ok:true 21 steps 70.2 s with frameless assertions (install 22.213 s, 15 progress samples), cleanup + data isolation verified; earlier memory-pressure failures cleared on rerun |

> Feature-level caveat (also in `docs/phase-2e-4-final-release-readiness.md`):
> **2B.2** (emulator file integrity) and **2B.3** (trusted baseline) are fully
> implemented and tested, but only *partially verifiable on this machine* �
> no installation has a confirmed path and no verified vendor baseline exists,
> so both run in an honest "no evidence / informational" state.

---

## Completed Task: Phase 2B.3

### Final implementation
- Version-aware baseline contracts. Built-in catalog ships **zero** entries (`NO_VERIFIED_BASELINE_AVAILABLE`); no vendor hashes, publishers or expected-file lists invented.
- Optional local JSON import (`DYNIX_TRACE_BASELINE_PATH` or `.data/emulator-baselines.json`) is schema-validated and every imported entry is downgraded to `USER_IMPORTED_UNVERIFIED` / `administrator-import` / `verifiedAt: null`, confidence capped at LOW. Imports can never escalate trust.
- Pure engine compares only same family + relative path + same major.minor version. Handles match/mismatch/no-reference/incomplete/missing/inaccessible/conflict/legitimate-update/unverified/invalid-signature cases without a cheating verdict.
- Assessments persist separately (`scan_baseline_states`, `scan_file_integrity_assessments`), survive restart, and are exposed via `GET /api/scanner/scans/:scanId/integrity` with summary + pagination.
- Consequential states become deterministic findings; aggregate informational findings state when no verified baseline exists or files remain unverified. Signature anomalies are independent findings. Baseline failures are contained as scan warnings.
- Frontend: typed client `getIntegrity`, evidence-page `IntegrityOverview` panel, finding integrity details, capability row, docs API/limits copy.

### Verification (actual)
- Server typecheck clean; **272 / 272** tests pass (full suite, including real-Windows integration).
- Frontend **61 / 61** tests pass; typecheck clean; production build clean (only chunk-size warning).
- READMEs updated (root + server) with 2B.3 behavior, API, structure and test counts.
- No commits created.

## Completed Task: Phase 2B.4

### Final implementation
- Added complete-workflow integration tests through the real orchestrator, SQLite and HTTP API: no emulator, multiple installations, verified match/mismatch/missing/denied files, conflicting references, no verified baseline.
- Frontend now consumes `/emulators` and `/emulator-files` with validated clients and shows emulator discovery, installations, file hash/signature/version facts and a complete/partial coverage row inside the evidence window. Discovery and file failures are isolated with retry.
- Imported baseline files above 2 MB are refused before parsing (security bound).
- READMEs, docs and UI copy updated; no hardcoded scan results.
- Full report: `docs/phase-2b4-integration-report.md`.

### Real verification
- Real Windows scan `scan-mvg90fue-1750e7`: 208 processes, 2 VERSION_MISMATCH installations, 0 confirmed 5.4 paths, 0 files, `baseline: null`, 0 findings, COMPLETED. Survived a backend restart with history and endpoints intact.
- Performance: discovery 2.83 s, process inventory 2.77 s, sequential metadata 165.1 s for 72 unique files, total 170.8 s.
- Server **277/277**, frontend **67/67**, typechecks clean, build clean.

## Completed Task: Phase 2C.1

### Final implementation
- Added the read-only `SecurityPostureCollector` using the existing bounded PowerShell runner. Fixed queries: `Get-MpComputerStatus`, `Get-MpPreference` and SecurityCenter2 `AntiVirusProduct`; 20 s per-source bound and abort propagation.
- Added validated security posture/source/observation contracts, bounded normalization (500 observations / 250 exclusions), duplicate suppression, `%USERPROFILE%` redaction and honest `COMPLETED` / `PARTIAL` / `UNAVAILABLE` / `FAILED` / `CANCELLED` vocabulary.
- Added additive SQLite tables `scan_security_posture`, `scan_security_observations` and a scan index. Appends are idempotent; posture and observations survive restart.
- Integrated a failure-isolated security stage after baseline comparison. Defender state and exclusions never create findings. `GET /api/scanner/scans/:scanId/security` exposes the persisted posture and observations.
- Added the evidence-window Security posture panel (source states, protection observations, exclusions, warnings, limits, no-inspection and retry states), capability row and typed client.
- No AI call, setting mutation, elevation, arbitrary command execution or excluded-file access was introduced.
- Full report: `docs/phase-2c1-security-posture-report.md`.

### Real verification
- Real API/orchestrator/SQLite scan `scan-mvgap1wd-469d60`: **COMPLETED**, 209 processes, 0 findings, 0 warnings; all three security sources `AVAILABLE`; 26 observations, 16 path exclusions; Defender, real-time, antivirus, antispyware and tamper observed enabled; signature `1.461.112.0`; direct collection 8.1 s.
- The security endpoint returned the same posture and 26 observations after a backend restart. Personal profile segments were redacted; no excluded file was opened.
- Mocked provider tests cover unavailable, denied, unsupported, malformed, timeout, partial, cancellation and alternative-antivirus cases. A separate real-Windows integration test passed.
- Server **301/301**, frontend **74/74**, both typechecks clean; production build successful (595.20 kB JS / 184.26 kB gzip, 96.12 kB CSS / 16.85 kB gzip; existing chunk-size advisory only).

## Completed Task: Phase 2C.2

### Final implementation
- Added the read-only `StartupPersistenceCollector` using the existing bounded, abort-aware PowerShell runner. Fixed sources: six HKCU/HKLM Run/RunOnce keys (including WOW6432Node), two Startup folders and bounded scheduled-task metadata; 20 s per script.
- Added validated startup inspection/source/entry contracts, deterministic IDs, 500-entry bound, duplicate suppression, conservative command parsing, profile/credential/bearer/URL-userinfo redaction and honest `COMPLETED` / `PARTIAL` / `UNAVAILABLE` / `FAILED` / `CANCELLED` vocabulary.
- Startup folders inspect direct children only (200-item cap, `desktop.ini` skipped). Shortcut targets are read but never followed; outside-scope/malformed targets are unresolved/unsafe.
- Task inspection keeps only non-Windows executable actions, caps at 100 and stores metadata rather than full definitions/XML. The cap is an explicit warning and forces the inspection `PARTIAL`.
- Added additive SQLite tables `scan_startup_inspections`, `scan_startup_entries` and a scan index. Appends are idempotent; evidence survives restart.
- Integrated a failure-isolated startup stage before security. Startup entries never create findings. `GET /api/scanner/scans/:scanId/startup` exposes the persisted inspection and paginated entries.
- Added the evidence-window Startup & persistence panel (inspection status, source states, entries, unresolved parsing, warnings, limits, no-inspection and retry states), capability row and typed client.
- No command execution, setting/task mutation, elevation, unbounded traversal or AI call was introduced.
- Full report: `docs/phase-2c2-startup-persistence-report.md`.

### Real verification
- Real API/orchestrator/SQLite scan `scan-mvgcssuv-cae46b` on a temporary database: **COMPLETED_WITH_WARNINGS**, 226 processes, 108 startup entries, 9/9 sources `AVAILABLE`, 0 findings.
- States: inspection `PARTIAL`; 107 `COLLECTED` / 1 `PARTIAL`; 94 `PARSED` / 1 `UNRESOLVED` / 13 `UNSAFE`; warnings `STARTUP_TASK_LIMIT` and `STARTUP_PARSE_UNRESOLVED`; direct collection ~8.2 s.
- The `/startup` endpoint returned the same `PARTIAL` inspection and 108 entries after a backend restart. No personal profile path remained in commands/paths.
- The real-Windows read-only integration test passed (~8.6 s); mocked collectors/providers cover empty, partial, denied, unsupported, malformed, broken, outside-scope, capped, cancellation and failure-isolation cases.
- Server **335/335**, frontend **80/80**, both typechecks clean; production build successful (607.02 kB JS / 185.98 kB gzip, 96.67 kB CSS / 16.89 kB gzip; existing chunk-size advisory only).

## Completed Task: Phase 2C.3

### Final implementation
- Compatible-baseline selection: newest earlier `COMPLETED` / `COMPLETED_WITH_WARNINGS` scan; exact platform/provenance and major.minor scanner-version compatibility. Failed, cancelled and running scans are skipped.
- Deterministic comparator for emulator installations (path/registry identity, ambiguity), emulator files (relative-path intersection, hash/signature/first-observation/scope handling), startup entries (source-aware add/change/remove with cap guards) and security observations (source-aware value/exclusion changes).
- Honest `NO_HISTORY` / `COMPLETE` / `PARTIAL` / `INCOMPLETE` / `INCOMPATIBLE` statuses, per-domain status/counts, deduped limitations, deterministic sorting/IDs and a 1,000-change cap.
- Additive `scan_history_comparisons` and `scan_history_changes` tables with indexes; transactional idempotent replace; restart-safe reads.
- Orchestrator comparison during `FINALIZING`; no lifecycle stage; failures isolated as `HISTORY_COMPARISON_FAILED`.
- `GET /api/scanner/scans/:scanId/history` with bounded paging; typed client and evidence-window History panel with honest first-scan/incompatible/no-change states, change details, caveats, evidence links and load-more paging.
- No AI call, finding, verdict, process termination, mutation or evidence execution was introduced.
- Full report: `docs/phase-2c3-historical-evidence-report.md`.

### Real verification
- Baseline `scan-mvgh4l7o-99e80c`; compared `scan-mvgh8te4-b51963`: both `COMPLETED_WITH_WARNINGS`, ~162�168 s, 0 findings.
- History result `PARTIAL`: 2 installations matched, 105 startup entries evaluated, 26 security observations compared, one `AMBIGUOUS_MATCH` (three same-named task records), task cap prevented add/remove claims.
- The comparison and one change were returned unchanged after a backend restart.
- Server **366/366**, frontend **90/90**, both typechecks clean; production build successful (625.24 kB JS / 189.23 kB gzip, 100.59 kB CSS / 17.29 kB gzip; existing chunk-size advisory only).

## Completed Task: Phase 2C.4

### Final implementation
- Audited the repository first (`docs/phase-2c4-gap-report.md`): all 2A/2B/2C modules exist and run in the single scan lifecycle; the real gaps were the missing module-status model, missing per-module timing, missing module API/UI, and a missing consolidated e2e matrix.
- Added the typed module-status contract (`SCAN_MODULE_NAMES`, `SCAN_MODULE_STATUSES`, `scanModuleStatusSchema`; a skipped module must state its reason) plus the additive `scan_module_status` table with idempotent upserts and a foreign key to `scanner_jobs`.
- Instrumented the orchestrator: every module records `PENDING` at scan start, `RUNNING` while it runs, and one honest terminal status with measured duration, observed/checked counts, skip reason, detail, limitations and warnings. Cancelled/failed scans close unfinished modules as cancelled/failed or "not performed".
- Added `GET /api/scanner/scans/:scanId/modules` (`{ modules, summary }`, 404 for unknown scans).
- Frontend: shared `src/components/ui/module-status.tsx` � compact status strip in the console, full panel in the evidence page (status, duration, counts, reason, limitations, warnings, "Unavailable checks"); findings list now shows the finding category.
- Added `server/tests/scanner-modules.test.ts` (8 tests) and `server/tests/phase-2c4-e2e.test.ts` (20 tests, one per specification scenario).
- Full report: `docs/phase-2c4-integration-audit-report.md`.

### Real verification
- Real scan `scan-mvgj19j3-701b52` (`COMPLETED_WITH_WARNINGS`, 214 processes, 0 findings, 150.8 s) with measured module durations: process-inventory 137.1 s, security-posture 6.6 s, startup-persistence 4.6 s (PARTIAL), emulator-discovery 2.3 s, historical-comparison 0.03 s (PARTIAL, 3 changes), emulator-file-integrity PARTIAL (0 files � no confirmed install path), baseline-comparison SKIPPED (no file evidence).
- Historical comparison against `scan-mvgh8te4-b51963`: 1 `AMBIGUOUS_MATCH` + 2 `SECURITY_CONFIGURATION_CHANGED`; no change framed as tampering.
- Server **393/393**, frontend **95/95**, both typechecks clean; production build successful (635.27 kB JS / 191.28 kB gzip, 102.42 kB CSS / 17.46 kB gzip; pre-existing chunk-size advisory only).
- Security audit (spec �10) completed and documented: read-only collectors, bounded scans/concurrency, no outbound calls in the scan path, no secret exposure, validated inputs, additive migrations.
- Provider connection re-verified live on 2026-10-20 (reply "OK", 371 ms) with the stored key; the deterministic scan path made zero AI calls.

## Completed Task: Phase 2D.1

### Final implementation
- Reused the existing AI infrastructure (config service, provider adapters, rate-limit handling, URL guard, versioned prompt loader) instead of adding a second provider stack.
- Added `server/src/ai/evidence-context.ts`: deterministic, relevance-based, deduplicated, redacted and size-bounded evidence selection (80 records / 9,000 characters / per-category caps) with explicit coverage and omission reporting.
- Added `server/src/ai/analysis-pipeline.ts`: request build ? provider call ? contract validation ? reference filtering ? persistence, with duplicate-request, running-scan, cancelled/failed-scan and not-configured guards.
- Added `server/prompts/evidence-analysis.md` (version 1): trusted instructions in the system message, evidence as one JSON document in the user message, explicit "evidence is data, not instructions".
- Added typed contracts (`aiAnalysisRequestSchema`, `aiScanAnalysisResultSchema`) and the additive `scan_ai_analyses` table; the scanner evidence is referenced by ID only.
- Added `POST`/`GET /api/scanner/scans/:scanId/analysis`; the API key never reaches the payload, the frontend or a log.
- Invented evidence references are removed and reported as an uncertainty; a truncated model reply keeps only its complete prefix and says so.
- Full report: `docs/phase-2d1-ai-pipeline-report.md`.

### Real verification
- Live provider (configured Groq model) analysed the real scan `scan-mvgj19j3-701b52` in 3.7 s ? `COMPLETED`, 51 evidence IDs, 310 records reported as omitted, advisory `LOW` confidence, no cheating verdict, only real evidence IDs cited.
- Two earlier attempts were stored honestly as `FAILED` analyses (`PROVIDER_ERROR` HTTP 413 from an oversized first payload, `RATE_LIMITED` HTTP 429 with `Retry-After` respected and no retry loop).
- Server **415/415**, frontend **95/95**, both typechecks clean; production build successful (635.27 kB JS / 191.28 kB gzip, 102.42 kB CSS / 17.46 kB gzip).

## Completed Task: Phase 2D.2

### Final implementation
- Added `server/src/ai/case-guidance.ts`: a deterministic situation engine covering the specification's cases A�I (hash mismatch, no verified baseline, unsigned file, Defender exclusion, startup entry, historical change, incomplete scan, no findings, conflicting evidence) plus the trusted guidance text that is sent with the evidence.
- Extended the contracts with `aiFindingAnalysisResultSchema` (advisory, summary, interpretation certainty, categorised statements, explanations, alternatives, uncertainties, missing information, evidence/finding ids, next steps with the uncertainty they resolve, coverage limits, disagreements).
- Extended the 2D.1 pipeline with a `finding-analysis` branch that reuses the same selection, redaction, transport, retry and persistence paths; invented evidence/finding references and disagreements about unknown findings are removed and reported.
- Added the versioned prompt `server/prompts/finding-analysis.md` and the frontend `src/components/evidence/ai-interpretation.tsx` panel (facts / classification / interpretation / questions, alternatives, uncertainties, coverage limits, next checks, flagged disagreements, advisory label, honest failure states).
- Deterministic findings are never rewritten � a regression test compares the finding rows before and after an analysis that reports a disagreement.
- Full report: `docs/phase-2d2-finding-analysis-report.md`.

### Real verification
- Live provider analysed the real scan `scan-mvgj19j3-701b52` in 4.3 s ? `COMPLETED`, 51 evidence IDs, certainty `INSUFFICIENT_EVIDENCE`, statements correctly separated into FACT / CLASSIFICATION / INTERPRETATION / QUESTION with real evidence IDs, honest coverage limits and read-only next steps, no cheating verdict and no attribution.
- Server **436/436**, frontend **103/103**, both typechecks clean; production build successful (647.24 kB JS / 193.67 kB gzip, 104.99 kB CSS / 17.74 kB gzip).

## Completed Task: Phase 2D.3

### Final implementation
- Added `server/src/scanner/analysis/investigation-report.ts`: a versioned (schema v1), runtime-validated report with the ten required sections (metadata, executive summary, coverage, deterministic findings, integrity, historical changes, advisory AI interpretations, unresolved questions, methodology, final summary), built read-only from persisted state.
- Added `server/src/scanner/analysis/investigation-report-markdown.ts`: a deterministic renderer that escapes every collected string, plus JSON export of the validated report.
- Added the additive `scan_investigation_reports` table (one row per scan + schema version) and `GET /api/scanner/scans/:scanId/investigation?format=json|markdown`.
- The AI contribution is composed from the already validated Phase 2D.1/2D.2 analyses, so report generation never calls the provider and can never fail because of it; the AI section is explicitly advisory.
- Added the frontend report panel with the ten sections and JSON/Markdown export.
- Full report: `docs/phase-2d3-investigation-report-report.md`.

### Real verification
- Real report for the real scan `scan-mvgj19j3-701b52`: 759 ms, `report:scan-mvgj19j3-701b52:v1`, status `PARTIAL` � 4 of 7 modules completed, 18 limitations, baseline unavailable, 3 historical changes vs `scan-mvgh8te4-b51963`, 2 advisory AI interpretations, 13 unresolved questions, 6 next steps.
- Markdown export: 9,998 characters, escaped, and free of API-key/secret material.
- Server **458/458**, frontend **109/109**, both typechecks clean; production build successful (659.14 kB JS / 195.52 kB gzip, 105.18 kB CSS / 17.76 kB gzip).

## Next Task

Phases 1 ? 6 are implemented and verified, including live Google/GitHub OAuth
and live Gmail SMTP password-reset delivery (2026-12-27, isolated temp DBs).
Remaining owner-manual release prerequisites: Authenticode code-signing
certificate, final legal inputs plus counsel review, a trusted vendor baseline,
and genuine BlueStacks 4/5 and MSI App Player 4 installations. Optional code
follow-up: per-user scan ownership/authorization and a browser-E2E harness.

## Completed Task: Phase 6A�6E � real authentication

> **Product change (2026-10-21, finished 2026-12-27):** email verification was
> removed at the user's request and the leftover verification helpers were
> deleted (`verificationMessage`, `markEmailVerified`, `email_verification`
> token kind). Local accounts are usable immediately after registration
> (emailVerifiedAt is set on creation and legacy local NULL rows are
> backfilled on schema init); the `#verify` deep link, resend endpoint and
> `AUTH_REQUIRE_EMAIL_VERIFICATION` setting are gone. Google/GitHub OAuth
> sign-in and its provider-verified identities are unchanged. Password reset
> remains token-based as before. Tests are now 19 auth tests / 629 server
> tests (628 pass, 1 skip) and 158 frontend tests.

### Final implementation
- Server `src/auth/`: `password.ts` (Argon2id m=19456,t=2,p=1 + timing
  equalizer), `tokens.ts` (32-byte tokens, SHA-256 at rest), `session.ts`
  (opaque cookie sessions, rotation), `attempt-limiter.ts`, `email.ts`
  (`none` / `file` providers), `oauth.ts` (state/PKCE helpers), `google.ts`
  (OIDC + PKCE + nonce via `jose` JWKS, `email_verified` required),
  `github.ts` (verified primary email required), `service.ts` (transactions,
  account linking rules, token lifecycle), `repository.ts`, `schema.ts`
  (additive tables: `users`, `oauth_identities`, `auth_tokens`, `sessions`,
  `oauth_states`), `guard.ts`.
- `routes/auth.ts`: register, login, logout, me, providers, password forgot / reset, Google and GitHub start/callback.
- `env.ts` auth settings; `app.ts` registers `@fastify/cookie`, CORS
  credentials, auth routes, optional session enforcement, `AuthOverrides`.
- Frontend: `src/lib/auth-api.ts` (typed client), `src/lib/session.ts`
  (server-backed), `src/App.tsx` (real session gate, OAuth query notices,
  `completeSignIn` / `signOut`), `src/components/ui/sign-up.tsx` wired to the
  API in both modes (sign-up and sign-in), password reset deep link,
  provider buttons, notice + mode toggle + forgot link, minimum password
  length 8. Scanner client now sends cookies.
- OAuth return polish: `?auth=success` skips the startup splash and keeps the
  sign-in gate mounted; the established session is handed to `sign-up.tsx`,
  which plays the same welcome sequence as email sign-in (~2 s loading →
  success → `Enter DYNIX`, auto-open after 2.2 s). Sign-up layout stability:
  fixed icon/action slots (no width animation), `popLayout` step swaps,
  reserved fieldset height, and a memoised gradient/vignette so typing no
  longer re-rasterises the blurred SVG.
- `server/.env.example` + `server/README.md` document every auth variable and
  the Google / GitHub console setup.

### Verification (actual)
- `server`: `npm test` ? **585/585** (17 auth tests), `npx tsc --noEmit`
  clean.
- root: `npx vitest run --maxWorkers=2 --no-file-parallelism` ?
  **140/140** (10 sign-up + 4 session tests), `npx tsc --noEmit` clean,
  `npm run build` successful (458.49 kB JS / 144.65 kB gzip).
- Manual end-to-end smoke against the real backend (temporary script, deleted):
  register 201 ? login 200 + HttpOnly cookie ? `/me` 200 ? enforced
  `/api/scans` 401 without / 200 with session ? logout ? `/me` 401. No token
  appeared in any response.

### Honest limitations
- Live Google/GitHub round trips were **not** exercised: no client
  credentials exist in this environment. Provider logic is covered by
  injected transport fakes (URL/PKCE/state, create, reuse, link-conflict,
  unverified email, provider error).
- No SMTP transport is included. With `EMAIL_PROVIDER=none` the UI states the
  message could not be sent; with `file` the link lands in
  `server/.data/dev-mail/outbox.jsonl`.
- Sessions identify users but scans are not yet ownership-scoped; enforcement
  is a global gate (`AUTH_ENFORCE_SESSIONS`), off by default outside
  production so the existing local workflow is unchanged.


## Completed Task: Phases 2D.4 ? 2E.4 and V1�V4

### Fixed defects (all with regression tests)
1. A malformed model reply was not stored ? it is now persisted as a `FAILED`
   analysis with its error code.
2. The report could reference evidence that no longer existed ? AI and
   current-change evidence ids are now validated against the persisted stores.
3. Exported reports kept personal path segments and credential-shaped
   arguments ? `redactReportText` now scrubs them before storage and export.
4. A running AI analysis could not be cancelled ? the transport and the retry
   wait accept an `AbortSignal` and `POST �/analysis/cancel` aborts the
   analysis (`ANALYSIS_CANCELLED` is recorded).
5. A locked database could fail a write immediately ? write transactions use
   `BEGIN IMMEDIATE` and the connection sets `PRAGMA busy_timeout = 2000`.

### Verification (actual)
- Server **490/490** (23 AI-audit BDD + 9 2E BDD scenarios added), frontend
  **109/109**, both typechecks clean, production build successful (659.14 kB JS
  / 195.52 kB gzip, 105.18 kB CSS / 17.76 kB gzip).
- Real scan `scan-mvgpippi-6d38b8`: 226 processes, 0 findings, 175.8 s;
  report 32 ms; live AI analysis 3.96 s (52 evidence ids, certainty
  `INSUFFICIENT_EVIDENCE`); after a backend restart the scan, analysis,
  history and report are retrievable unchanged.
- Security: no key in the frontend bundle, no `apiKey` field in `dist/`, no
  database or config file bundled, backend bound to `127.0.0.1`.
- Verdict: **READY FOR CONTROLLED DEMO**.

---

## Verification Commands (actual)
```powershell
# server
npm run typecheck
npm test
# root
npm run typecheck
npm test
npm run build
# desktop packaging
cd desktop
npm test
node scripts/build.mjs
# packaged setup self-test (run from desktop/)
$env:DYNIX_INSTALLER_SELF_TEST_OUT = "$env:TEMP\dynix-installer-selftest.json"
Start-Process -FilePath '.\release\DYNIX-TRACE-Setup-1.0.0-win-x64\DYNIX TRACE Setup.exe' -ArgumentList '--self-test' -Wait -PassThru
Get-Content -LiteralPath $env:DYNIX_INSTALLER_SELF_TEST_OUT -Raw
```

## Known limitations / blockers
- No blocker.
- No independently verified vendor baseline exists in the repository or in any approved source inspected so far. Real scans report `NO_VERIFIED_BASELINE_AVAILABLE` / no comparison and do not fabricate trusted comparisons.
- Baseline entries for files outside the 2B.2 configured file rules are not inspected; missing-expected-file detection is limited to selected paths.
- Sequential executable metadata inspection took ~165 s for 72 unique files on the real machine; correctness is preserved but this is a known performance cost.
- No supported 5.4 emulator is installed on this machine; installation-specific behavior is fixture-tested and real 5.22/decoy entries are correctly reported as VERSION_MISMATCH.
- AI is not part of the deterministic comparison path and scan AI analysis remains future Phase 2D work.
- Security posture is best-effort and provider-dependent. A denied, unsupported or malformed query is not a negative protection result; Security Center product state is advisory and its numeric bitmask is not decoded into a verdict.
- Cancelling during security collection records the scan as `CANCELLED` and persists no security posture, so its security endpoint returns `posture: null`.
- Exclusions are configuration strings, not proof of malicious intent. Only the personal-profile segment is redacted; excluded content is never opened or scanned by 2C.1.
- Startup coverage is bounded: six Run/RunOnce keys, two Startup folders and non-Windows executable task actions only. Services, drivers, Winlogon, Explorer extensions, AppInit, IFEO, WMI subscriptions and other autoruns are not inspected.
- Scheduled tasks are metadata-only and capped at 100 actions; trigger detail is a class-name summary. Shortcut targets are never followed, and unquoted commands containing spaces remain unresolved.
- Startup redaction is pattern-based; an unrecognized secret format may remain in preserved evidence. Cancelling during startup collection records `CANCELLED` and persists no inspection.
- Historical comparison covers only the four persistent domains; processes are intentionally excluded. Startup add/remove claims are suppressed by caps or unavailable sources, file comparison uses only inspected-path intersection, and unstable installation identities remain ambiguous rather than guessed.
- The local database does not cryptographically prove both historical scans came from the same physical machine; this limitation is stored with each comparison. Historical changes are not findings and never imply cheating.
- Module status is measured per module: the process inventory dominates real scan time (~137 s of ~151 s on this machine) because executable metadata is collected sequentially; the file and baseline modules are skipped or partial when no installation has a confirmed path, and that is stated instead of simulated.
- No verified vendor baseline exists, so real file-integrity comparisons stay informational; the baseline module reports `SKIPPED`/`UNAVAILABLE` rather than a clean result.
- Phase 6 authentication is implemented and tested; Google and GitHub live OAuth consent round trips and Gmail SMTP password-reset delivery were verified on 2026-12-27 in isolated temp databases using real credentials from `server/.env` (inbox receipt, reset, new-password login, token reuse rejection). The UI states delivery status honestly; the `file` email provider writes to a local dev outbox only.
- Sessions identify users but scans are not ownership-scoped; `AUTH_ENFORCE_SESSIONS` is a global gate and defaults to off outside production to preserve the trusted local workflow.
- The auth rate limiter is in-process, so it resets with the server and is not shared across instances (the deployment is a single local process).
- GUI verification now combines component tests, a temporary Electron UI harness (1184x781; final Docs/Evidence views, 0 console errors) and a temporary interactive CDP-driven E2E walkthrough of the packaged setup and installed app; neither driver is a committed multi-page browser-E2E harness.
- Native Windows desktop app + setup installer are built and verified on the 2026-12-27 12:54 rebuild (packaged self-test 24/24 + embedded app 22/22, interactive E2E `ok: true`, 21 steps) and previously on the final 15:59 build, but **unsigned** (`Get-AuthenticodeSignature` reports `NotSigned` for both Setup and embedded app executables); public distribution requires an Authenticode code-signing certificate. Earlier final-build rerun attempts failed only while unrelated host applications kept commit-free memory near zero; after memory recovered the identical binaries passed with no source changes.
- Setup-wizard legal documents are drafts (`LEGAL_DOCUMENT_SUITE_VERSION = '1.0.0-draft'`, marked "Draft - Counsel Review Required") and retain entity/jurisdiction/contact/address/date/license placeholders pending legal counsel review.
- Desktop verification on 2026-12-26: (a) 15:39 build (historical; installer chrome/host code identical to final) - packaged setup self-test 24/24 + embedded app self-test 22/22 + bridge 7/7, and interactive normal-mode UI walkthrough (**ok: true**, 21 steps, 50.7 s, 0 unexpected console errors); (b) final 15:59 build - root/frontend/server/desktop suites, typechecks, installer lint, Electron Docs/Evidence UI harness all passed; packaged setup self-test **exit 0 in 37.4 s, 24/24 + embedded app 22/22** (33 progress events); interactive normal-mode E2E **ok: true**, 21 steps, 70.2 s, install 22.213 s with 15 monotonic progress samples, `setup.frameless-chrome` passed (frame 860x560 at 0,0; 0px borders/radius; no shadow; 44px header; 32px pill with 6px top/bottom and 12px right inset; 26x24 buttons; no-drag), zero unexpected console errors, cleanup + data isolation verified; (c) earlier 15:59 attempts failed under host low-memory (backend exit `3221226505` / `renderer.app-mounted` wait), cleared on rerun with no code changes. Temporary CDP drivers (`%TEMP%\opencode\dynix-e2e\e2e-full.mjs`, `%TEMP%\opencode\dynix-ui-check\ui-check.mjs`) and raw evidence are not committed test harnesses.

---

## Completed Task: Native Windows Desktop App + Setup Installer (2026-12-26)

### Final implementation
- `desktop/` packaging workspace: Electron app host (`app-host/`), setup host (`installer-host/`), wizard renderer (`installer/`, existing UI wired to native IPC only when `window.dynixInstaller.isNativeConnected === true`), and `scripts/build.mjs`.
- Build stages the existing Vite frontend + compiled Fastify backend (`server/tsconfig.build.json`, production-only dependencies, prompts) and the setup UI (including its existing public assets); packages the app and setup with `@electron/packager` / Electron 45.8.2; generates the SHA-256 payload manifest and `SHA256SUMS.txt`.
- Installed app host serves the frontend on an ephemeral `127.0.0.1` static server, spawns the backend on another loopback port via `ELECTRON_RUN_AS_NODE`, enforces sessions (`AUTH_ENFORCE_SESSIONS=true`), keeps AI unconfigured (`DYNIX_ALLOW_LOCAL_AI=false`), and exposes only the loopback API origin to the renderer.
- Setup host validates target paths, verifies payload hashes before writing, stages and atomically swaps the install, writes shortcuts and the HKCU uninstall registration through injected capabilities, supports rollback/cancel, and runs `--self-test`.
- Setup installer chrome fix: `.glass-window-frame` is full-bleed edge-to-edge (no border, radius, shadow or outer padding), the header is fixed at 44 px, and the native minimize/close pill is centered in an `absolute right-3 top-0 h-11` wrapper (6 px vertical inset, 12 px right-edge inset) with `no-drag`; native controls render only when the real host bridge is connected.
- Docs/Evidence redesign: Docs `Bands` and `Runtime` sections are stacked vertically (no shared vertical start) and the shared scroll-spy reading line is `min(72 px, 18% of viewport height)`; Evidence uses flattened hairline-separated reading panels (15 `.reading-panel` sections, no nested `.glass-inset`/`.liquid-glass`, existing test ids and copy preserved) with a 13-row Report index whose active row auto-reveals inside the rail's own scroll area; ambient background video/WebGL shaders pause when hidden/unfocused/minimized or reduced motion is active, with shader pixel caps.

### Verification (actual)
- Final desktop build: `npm --prefix desktop run build` at `BelowNormal` priority, exit 0 in 92.7 s (`Done in 91.1 s`), `builtAtIso 2026-12-26T15:59:49.009Z`; **3,227 payload files / 392,700,902 bytes**, `resourcesBytes 484,441,800`, `signed: false`. The build retried once after two host-memory allocation failures while unrelated applications were running (no source changes needed).
- Final suites after all source edits: frontend **17 files / 149 tests passed**; root + server typecheck clean; server **601 tests (600 passed, 1 skipped, 0 failed)**; desktop **15/15**; installer UI lint clean; root production build clean.
- Final Docs + Evidence Electron UI harness (`%TEMP%\opencode\dynix-ui-check`, Electron 45.8.2 at 1184x781 serving final `dist/`, real Fastify with isolated temp data dir, real auth cookie, deterministic mock scan fixture `scan-my4ljz5l-f6bedc` - 5 processes, `COMPLETED`, 0 findings): **`ok: true`**, 0 console errors, 0 uncaught errors. Docs: 7-entry Contents rail/scroll-spy rendered; clicking `04 · Bands` scrolled to `scrollTop 1231` and made `04 · Bands` active; scrollHeight 2227/clientHeight 541; no horizontal overflow. Evidence: 13-entry Report index rendered beside 15 reading panels with **0 nested `.glass-inset` and 0 nested `.liquid-glass`**; initial `01 · Summary`; clicking `13 · Inventory` scrolled to `scrollTop 5026`, selected it and auto-revealed the active row (`activeVisible: true`); clicking `01 · Summary` returned to `scrollTop 4`; no horizontal overflow. Viewport hash `#evidence/scan-my4ljz5l-f6bedc`.
- Packaged setup self-test and interactive E2E passed on the **final 15:59 build**:
  - Packaged setup `--self-test`: **exit 0 in 37.4 s, 24/24 checks passed**, embedded installed-app self-test **22/22 passed**, preload bridge **7/7**, 33 native progress events; raw JSON `%TEMP%\opencode\dynix-packaged-selftest.json`.
  - Interactive normal-mode E2E (packaged setup + installed app, real pointer/keyboard via CDP, temporary install target, shortcuts disabled, isolated `DYNIX_TRACE_USER_DATA_DIR`): **`ok: true`, 21 steps, 70.2 s** total; native install completed in 22.213 s with 15 monotonic progress samples; shortcuts disabled and no `.lnk` created; cleanup removed target/registry/userData with no leftover processes; installed-app sign-up -> authenticated home -> Console passed (`/api/auth/me` 200, capabilities 200, scans 200), zero unexpected console errors (two expected anonymous 401 logs); data isolation `db: true`, `backendLog: true`, `realAppDataUntouched: true`; `window.close()` exit 0. `setup.frameless-chrome` assertions: frame and environment at x=0/y=0 860x560; borders `0px`; radius `0px`; box-shadow `none`; header 44 px; controls wrapper 44 px; pill 32 px high with top 6 px, bottom 6 px and right-edge 12 px inset; controls `no-drag`; buttons 26x24; centered step indicator clear of the pill. Regenerated `01-legal-top.png` and `06-completion.png` confirmed no outer border ring and clean minimize/close controls.
  - Earlier same-workstream suites: server **601 tests (600 passed, 1 skipped, 0 failed)**; targeted frontend runtime-bridge tests **39/39**; setup-wizard logic tests **10/10**.
  - Raw temporary evidence: `%TEMP%\opencode\dynix-e2e\e2e-full-result.json`, screenshots `01-legal-top.png` ... `10-app-console.png` and driver `e2e-full.mjs`; `%TEMP%\opencode\dynix-ui-check\ui-check-result.json`, four screenshots and driver `ui-check.mjs`. None are committed.
- **Memory-pressure note (resolved):** earlier attempts on the final 15:59 build failed inside the embedded backend/app startup only because unrelated host applications left commit-free memory near zero (backend exit `3221226505`; `renderer.app-mounted` fixed 700 ms wait). After host free commit memory recovered to ~1.2 GB, the identical final binaries passed the self-test and E2E with no source changes.

### Defects fixed during verification
- Electron's asar-patched `fs` made the installer treat payload `resources/app.asar` as a directory and made `fsp.rm` hang on folders containing `.asar`; engine and setup host now use `original-fs` under Electron.
- Self-test/uninstall flows could quit via `window-all-closed` before writing diagnostics; fixed in both hosts.
- Native setup IPC self-test needed the hidden window registered as `mainWindow`; fixed.
- Frontend backend origin resolution now prefers `window.dynixTrace.apiBaseUrl` only for normalized HTTP loopback origins, else the browser default `http://127.0.0.1:3001`.
- Installer chrome: removed the visible outer border ring and fixed the misaligned minimize/close pill (full-bleed frame, fixed 44 px header, centered controls pill; native controls only with the real host bridge).
- Docs scroll-spy skipped short/side-by-side sections: stacked `docs-bands`/`docs-stack` vertically, reduced the reading line to `min(72px, 18%)`, and added scroll-end handling.
- Evidence Report index clipped its last row and did not follow the active section: rail rows tightened to `py-1` and the active row auto-reveals inside the rail's own scroll area; all 13 rows fit at 1184x781.
- Ambient background video/WebGL shaders now pause when hidden/unfocused/minimized or reduced motion is active, with shader pixel caps; Docs/Evidence were flattened into hairline-separated reading surfaces without nested blur/glass cards.
- No new product defect was found in the final suites, packaged self-test/E2E rerun and UI harness; the earlier memory-pressure failures cleared on rerun.

### Release artifacts (unsigned)
- Release folder: `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64/`
- `DYNIX TRACE Setup.exe`: 250,923,008 bytes, SHA-256 `859ddbb32a4ae278fe7e2959465f0d038dbcc5845d9e42a97234317b30545ccf`
- `resources/app.asar` (setup host): SHA-256 `6973c68363ac0ee247e0f51a7a0e7d3da53a80f95c31546753b442297244d5e1`
- `resources/payload/payload-manifest.json`: SHA-256 `95208c966cee48a38a6cffdc5428322a455ef68792f0497215324e8a9ca4589c`
- Installer UI assets (unchanged from 15:39): `index-Bd0i3LlK.js` (283,006 bytes, SHA-256 `e08ec969e62294f662e349326c072e885f5cc82d25a9613f2f48bc260a975ac1`) and `index-BrONN_n5.css` (51,226 bytes, SHA-256 `0e5e5116ab35aee7ae72a5f53292a268ffb91ab16a6433aa18fff400f4778fff`)
- Payload installed-app `DYNIX TRACE.exe`: 250,922,496 bytes, SHA-256 `b4361ba60f121dab436043f7afabc50691b45dbef27161263981922d840f303a`
- Payload installed-app `resources/app.asar`: 38,499 bytes, SHA-256 `d8b5e9a5b38006f8d72510a83e4eb4323eb4c92e8094efec7bbfd5f77ab9ef99`
- `desktop/build/build-info.json`: builtAtIso `2026-12-26T15:59:49.009Z`, Electron 45.8.2, Node v26.13.1, `signed: false`, `resourcesBytes 484,441,800`.
- `desktop/build/` and `desktop/release/` are ignored via `desktop/.gitignore`; no secrets or local data are staged. Both Setup and embedded app executables report `NotSigned` via `Get-AuthenticodeSignature`.

### Related local fix (MSI App Player)
- HD-Player crash dumps faulted in ReShade's `C:\Program Files\BlueStacks_msi5\opengl32.dll`; replaced with the Microsoft system `opengl32.dll` (983,040 bytes, SHA-256 `14c23c6c39e68ed25f7e74a002566165e636ed2b545a77605d1f7909d2e0654a`). Backup of ReShade files + restore script: `%USERPROFILE%\DynixFixBackup\BlueStacks-ReShade-20261226-190916\`. Do not copy ReShade's `opengl32.dll` back.
- Evidence: stable 7m14s run 19:10:59–19:18:13 after the first fix; after re-applying the fix (~19:47), a new HD-Player run started 20:06:36 with no crash dumps after 19:43:32 (checked 20:09).

### Honest release limits
- Binaries are unsigned; Windows SmartScreen may warn. Signing requires a real Authenticode certificate.
- Legal documents are drafts pending counsel review and retain placeholders.
- Live Google and GitHub OAuth round trips and Gmail SMTP password-reset delivery were verified on 2026-12-27 in isolated temp DBs; a trusted vendor baseline and genuine emulator hardware (BlueStacks 4/5 and MSI App Player 4) remain external/unverified; the 2026-12-27 live check confirmed only a modified MSI-5-slot "EveStacks" install reporting `6.99.99.999`, which correctly classifies as `msi-5` / `VERSION_MISMATCH`.

---

## Completed Task: Four-Family Emulator Major-Line Model (2026-12-27)

### Model
- `EMULATOR_FAMILIES = ["bluestacks-5", "bluestacks-4", "msi-5", "msi-4"]` with target majors `5`, `4`, `5`, `4` and display labels BlueStacks 5, BlueStacks 4, MSI App Player 5, MSI App Player 4. Removed the `msi-app-player` and `"any"` product-level target.
- Version match is major-line (`5.x` / `4.x`) for both vendors; `"5.4"` is no longer a target string.
- MSI classifier: `BlueStacks_msi5` / name starting `MSI App Player 5` -> `msi-5`; `BlueStacks_msi4` or `BlueStacks_msi2` / `MSI App Player 4` -> `msi-4`; generic `MSI App Player` resolves its major from key/name/version evidence, otherwise unresolved (`null`); conflicting evidence stays `null`. Explicit key evidence beats a decoy version (`BlueStacks_msi5` with `6.99.99.999` -> `msi-5`, `VERSION_MISMATCH`). BlueStacks 4's 64-bit alias `BlueStacks_bgp64` / `BlueStacks (64-bit)` -> `bluestacks-4` (added later the same day).
- `classifyUninstallProduct(displayName, keyName, displayVersion = null)` — collectors pass `entry.displayVersion`; two-argument calls stay compatible.
- Default emulator file rules now cover `msi-5` and `msi-4` separately alongside BlueStacks 5/4.

### Legacy data (read-time only)
- `server/src/scanner/legacy-emulator.ts` normalizes stored installations, discovery results, file evidence, integrity assessments, coverage records, baseline entries/comparisons, history changes and investigation reports. SQLite rows are never rewritten; evidence IDs, change IDs, baseline `changeId` and report evidence references keep their historical values.
- `normalizeLegacyItemKey` rewrites only the leading `path:`/`registry:`/`emulator:` family token so literal `msi-app-player` path segments stay untouched.
- Legacy environment copy has two historical variants replaced at read time with the current four-family sentence.
- Migration 7 is a metadata-only no-op documenting the four-family model.
- `normalizeStoredInvestigationReport(input, installations, currentInstallations = installations)` refreshes coverage `discoveredProducts` from the current scan only.

### Verification (actual)
- Frontend **17 files / 149 tests passed** (`npm test -- --run`); root typecheck clean.
- Server **611 passed + 1 skipped / 612** (`npm --prefix server test`), including 10 new tests in `server/tests/legacy-emulator.test.ts`; server typecheck clean.
- Desktop **15/15** (`npm --prefix desktop test`); installer UI lint clean (`npm --prefix desktop/installer run lint`).
- Production build clean: `dist/assets/index-BByefwe5.js` 462.52 kB / 145.77 kB gzip; `dist/assets/index-DtlFU3vJ.css` 124.35 kB / 20.61 kB gzip.
- Real-DB check on `server/.data/dynix-trace.sqlite`: BS 5.22 -> `bluestacks-5`/MATCH/CONFIRMED; decoy MSI `BlueStacks_msi5` 6.99 -> `msi-5`/MISMATCH/VERSION_MISMATCH; discovery outcomes, coverage (`Emulator MSI App Player 5`, target `5`), baseline entries/comparisons (evidence IDs and `changeId` preserved), history changes (`emulator-discovery/msi-5`, `path:msi-5:...`) and five stored reports normalize correctly; `discoveredProducts` = `BlueStacks 5, MSI App Player 5`.
- Four pre-existing old-schema report rows still fail to parse (missing `gameProfile`, `gameCoverage`/`coverage`); pre-existing schema evolution, not a normalization regression; endpoint rebuilds reports.

### Defect fixed
- Intermediate junction under the installation root made Node v26.13.1 `lstat`/`realpath` throw `UNKNOWN`; the collector left the path labelled `WITHIN_ROOT`. Non-access resolution failures now record `OUTSIDE_ROOT`, `path: null`, failed hash; both junction tests pass.

### Changed files
- Server: `contracts.ts`, `emulator-normalize.ts`, `emulator-file-normalize.ts`, `windows/emulator-discovery.ts`, `windows/registry.ts`, `windows/emulator-files.ts`, `analysis/coverage.ts`, `game-profiles.ts`, `persistence.ts`, new `legacy-emulator.ts`; tests `emulator-files.test.ts`, `integrity.test.ts`, `scanner-emulator-api.test.ts`, `scanner-emulator.test.ts`, `windows-emulator-files.test.ts`, `windows-emulator.test.ts`, `windows-integration.test.ts`, `support/baseline-fixtures.ts`, new `legacy-emulator.test.ts`.
- Frontend: `src/lib/scanner-api.ts`, `src/lib/scanner-api.test.ts`, `src/components/evidence/emulator-evidence.tsx`, `src/components/evidence/evidence-view.test.tsx`, `src/data.ts`.
- Copy: `README.md`, `server/README.md`, `desktop/installer/src/installer/installerLogic.ts`, `desktop/installer/src/legal/legalDocuments.ts`.
- Docs: this file, `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md` (section 14).

### Notes
- Public installer remains held pending Authenticode signing/legal finalization; legal documents stay `1.0.0-draft`.
- No live BlueStacks 4 / MSI App Player 4/5 installation exists on this machine; family detection is fixture-tested and real-DB evidence covers BlueStacks 5.x plus the MSI 6.99 decoy.

---

## Completed Task: Real-World Emulator Installer Variant Hardening (2026-12-27)

### Gaps found
- **BlueStacks 4 64-bit**: real installer snapshots (4.150.7.4010, 4.260 era) use `C:\Program Files\BlueStacks_bgp64`, uninstall key `BlueStacks_bgp64` and DisplayName `BlueStacks (64-bit)`. The classifier previously required a `BlueStacks 4` name or a `BlueStacks`/`BlueStacks4` key, and the default-directory probe did not include `BlueStacks_bgp64`.
- **MSI App Player 4**: real installer snapshots (4.80.5.1004, 4.280.1.6309, 4.31/4.240 era) use `C:\Program Files\BlueStacks_msi2`, uninstall key `BlueStacks_msi2`, DisplayName `MSI App Player`, DisplayVersion 4.x and contain `HD-Player.exe`. `msi2` is an installer lineage ID, not a major version. The classifier previously resolved this entry only when `DisplayVersion` was present and the default-directory probe did not include `BlueStacks_msi2`.
- **Already covered, confirmed against snapshots**: BlueStacks 5 (`BlueStacks_nxt`, DisplayName `BlueStacks`, version 5.22.x, empty `InstallLocation`, `HD-Player.exe` in `C:\Program Files\BlueStacks_nxt`) and MSI App Player 5 (`BlueStacks_msi5`, DisplayName `MSI App Player` / `MSI App Player Engine`, `HD-Player.exe`).

### Changes
- `server/src/scanner/windows/emulator-discovery.ts`: `BlueStacks_bgp64` key and "BlueStacks (64-bit)" name classify as `bluestacks-4`; `BlueStacks_msi2` key classifies as `msi-4`; conflicting BlueStacks/MSI family evidence still returns `null`. Known-location candidates add `BlueStacks_bgp64` (BlueStacks 4) and `BlueStacks_msi2` (MSI App Player 4) under both program-file roots. When an unlocated registry entry has multiple default-directory hints for its family, the hint whose directory name matches the uninstall key is preferred.
- `server/tests/windows-emulator.test.ts`: added real-alias classification and conflict assertions, a probe test for `BlueStacks_bgp64`/`BlueStacks_msi2`, and a key-matched inferred-path test (2 new tests, 58 targeted emulator tests pass).
- Docs: `README.md`, `server/README.md`, this file and `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md` updated.

### Verification
- Targeted emulator tests: **58/58 passed** (`windows-emulator`, `windows-emulator-files`, `scanner-emulator`).
- Full server suite: **631 tests, 630 pass, 1 skip** (was 629 tests). Server typecheck clean; root typecheck clean; frontend **18 files / 158 tests** passed.
- Real installs on this machine: still only `C:\Program Files\BlueStacks_msi5` (modified EveStacks `6.99.99.999`). No genuine BlueStacks 4, BlueStacks 5 or MSI App Player 4 installation exists, so the new aliases are verified against real-world snapshots and fixtures, not a live install.

### Confidence and remaining need
- High confidence for default-location installations of BlueStacks 4 (32-bit and 64-bit), BlueStacks 5, MSI App Player 4 and MSI App Player 5: all four families are matched by uninstall key first, with display-name/version fallback, and the default directories include the real `bgp64` / `msi2` / `nxt` / `msi5` names. The owner's modified MSI 5 install was also scanned end-to-end.
- Not a guarantee: custom install directories are not discovered when the uninstall entry has no `InstallLocation` (the registry normally leaves it empty), vendor key/name strings can change in future installers, and genuine BlueStacks 4 / BlueStacks 5 / MSI App Player 4 installs have not been exercised. Downloading one official installer per missing family (or at least BlueStacks 5 and BlueStacks 4 64-bit) and scanning it on a test machine is the only way to close that gap. For a controlled demo, not required; for a public launch claim of "detects all four families," recommended.

### Hard blockers unchanged
- Authenticode certificate, final legal entity/jurisdiction/contact/address/retention inputs plus counsel review, and a trusted vendor baseline still require owner-provided inputs or an interactive human step; live Google/GitHub OAuth consent and Gmail SMTP password-reset delivery were completed 2026-12-27 in isolated temp DBs. None of the remaining items can be fabricated in code.

---

## Completed Task: Real Hardware Emulator Checks (2026-12-27)

### Inventory on this machine
- Present: `C:\Program Files\BlueStacks_msi5` and `C:\ProgramData\BlueStacks_msi5` only.
- Absent: `C:\Program Files\BlueStacks_nxt`, `C:\Program Files\BlueStacks`, `C:\Program Files\BlueStacks_bgp64`, `C:\Program Files\BlueStacks_msi2`, `C:\Program Files\BlueStacks_msi4`, `C:\Program Files (x86)\BlueStacks`, Microvirt/MEmu/LDPlayer/Nox/MSI App Player roots.
- Uninstall key `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\BlueStacks_msi5`: DisplayName `?V? Stacks`, DisplayVersion `6.99.99.999`, Publisher `floatz.gg`, UninstallString `C:\Program Files\BlueStacks_msi5\BlueStacksUninstaller.exe -tmp`, no `InstallLocation`.
- Binary metadata: `HD-Player.exe` product `EveStacks`, version `6.99.99.9999`, company `Dev by Float`, unsigned; `HD-ComRegistrar.exe` still reports `5.22.75.6322`. Registry discovery reports the display name as `ΞVΞ Stacks`. Owner clarified this is his MSI 5 install running under the EveStacks name; DYNIX TRACE records it in the `msi-5` family slot and flags the observed `6.99.99.999` as `VERSION_MISMATCH` against target `5`.

### Running state observed
- During the scan the emulator was running: `HD-Player.exe` PID 5640 (started 2026-12-27 11:47:40, listening `127.0.0.1:5555`), `BstkSVC.exe` PID 5920, and `HD-Adb.exe` PID 10488 with path `C:\Program Files\BlueStacks_msi5\HD-Adb.exe`. The non-admin scan recorded `HD-Player.exe` and `BstkSVC.exe` process names as OBSERVED with path status `ACCESS_DENIED`; the emulator file collector still read the install directory directly and hashed/signature-checked all 6 files.

### Live discovery result (direct collector)
- `createWindowsEmulatorDiscoveryCollector().discoverEmulators({})` returned 1 observation: family `msi-5`, source `registry-hklm-64`, displayName `ΞVΞ Stacks`, observedVersion `6.99.99.999`, installPath `C:\Program Files\BlueStacks_msi5` (inferred), registryKey `BlueStacks_msi5`.
- Source statuses: `registry-hklm-64`, `registry-hklm-32`, `registry-hkcu`, `registry-hkcu-32`, `known-install-location` all available; 0 warnings.

### Live end-to-end scan (isolated temp DB)
- Server launched with `DATA_DIR=%TEMP%\opencode\dynix-hw-scan-20261227`, `PORT=3199`, `HOST=127.0.0.1`, `AUTH_ENFORCE_SESSIONS=false`; real DB `server/.data` untouched and server stopped after capture.
- Scan `scan-my5j5ahg-db5365`, `gameProfile=free_fire`: `COMPLETED_WITH_WARNINGS`, started `2026-12-27T07:31:39.997Z`, completed `2026-12-27T07:32:59.160Z` (80.6 s), 239 processes, 3 findings.
- Discovery targets: `bluestacks-5` NOT_DETECTED, `bluestacks-4` NOT_DETECTED, `msi-4` NOT_DETECTED, `msi-5` VERSION_MISMATCH (1 installation). `installationsFound=1`, 0 unresolved versions, 0 conflicts, 5/5 sources checked, 0 warnings.
- Installation `scan-my5j5ahg-db5365:emulator:msi-5:0`: family `msi-5`, productName `MSI App Player 5`, observedVersion `6.99.99.999`, normalized `6.99.99.999`, versionMatch `MISMATCH`, targetVersion `5`, category `VERSION_MISMATCH`, confidence `OBSERVED`, source `windows-native`, installPath `C:\Program Files\BlueStacks_msi5`, registryKey `BlueStacks_msi5`. Limitations recorded honestly: inferred install path (registry had none; marker file confirmed); registry display name did not identify the product (classification relied on the uninstall key).
- Emulator files (6) all `WITHIN_ROOT`, hashes `COMPUTED`, signatures `windows-authenticode`:
  - `BlueStacksHelper.exe` 476,080 B, SHA-256 `ea4b38f5...1d7c72`, UNSIGNED (`NotSigned`), 1.80 BlueStacks
  - `BstkRT.dll` 6,441,840 B, SHA-256 `8c349d93...0dd88c`, VALID, 6.1.36.156792 Bluestack Hypervisor
  - `BstkSVC.exe` 4,604,784 B, SHA-256 `2856466c...b18adf`, VALID, 6.1.36.156792 Bluestack Hypervisor
  - `BstkVMMgr.exe` 1,699,696 B, SHA-256 `e804efce...a9b9ca`, VALID, 6.1.36.156792 Bluestack Hypervisor
  - `HD-Common.dll` 957,872 B, SHA-256 `e4354c6b...578c1417`, VALID, 5.22.75.6322 MSI App Player Engine (now.gg, Inc.)
  - `HD-Player.exe` 24,041,904 B, SHA-256 `56319395...a89075e`, UNSIGNED (`NotSigned`), 6.99.99.9999 EveStacks (Dev by Float)
- Coverage: `emulator-file-integrity` COMPLETE (6), `emulator-installation` COMPLETE (1), `emulator-installation:msi-5` PARTIAL (`The installed version (6.99.99.999) is not the supported target (5).`), `process-inventory` COMPLETE, `security-posture` COMPLETE, `startup-inventory` COMPLETE, `trusted-baseline` UNAVAILABLE (`No verified baseline reference is available; the comparison stays informational.`).
- Findings: info `integrity-baseline-unavailable` (No verified baseline is available); high `unsigned-executable-user-location` for `browse.exe` and `opencode-pty.exe` (host dev tools, not emulator files). Risk heuristic score 24 / MODERATE.
- Job warning: `STARTUP_PARSE_UNRESOLVED` x1.
- Evidence JSON: `%TEMP%\opencode\dynix-hw-scan-20261227\scan-evidence.json` (temp only, not committed).

### Blocked / not verified
- The owner's EveStacks (MSI 5 slot) was verified running and scanned end-to-end. No BlueStacks 4, no MSI App Player 4, and no separate BlueStacks 5 installation exists on this machine, so real-hardware checks for those remaining families were not possible. No source changes were made in this step.
- The MSI 5-family install is not flagged as a finding by itself; the only effect of the modified version string is `emulator-installation:msi-5` coverage PARTIAL and informational baseline unavailability for its files.

---

## Completed Verification Attempt: Live OAuth / Email / Vendor Baseline (2026-12-27)

### Setup
- Isolated server `DATA_DIR=%TEMP%\opencode\dynix-auth-check-20261227`, `PORT=3201`, `HOST=127.0.0.1`, `AUTH_ENFORCE_SESSIONS=true`, loading the existing local `server/.env` (values never printed). Server stopped after capture; real `server/.data` untouched.

### OAuth (live network checks)
- `GET /api/auth/providers` -> `{"google":true,"github":true,"email":true,"emailDelivery":"file"}`.
- Google start `GET /api/auth/google/start` -> 302 to `https://accounts.google.com/o/oauth2/v2/auth`; params `client_id`, `redirect_uri` (both matching local env), `response_type=code`, `scope=openid email profile`, `state`, `nonce`, `code_challenge` (`S256`), `prompt=select_account`; `dynix_oauth_state` HttpOnly cookie set. Fetching the authorize URL returned 302 (Google accepted the request).
- GitHub start `GET /api/auth/github/start` -> 302 to `https://github.com/login/oauth/authorize`; params `client_id`, `redirect_uri` (both matching local env), `scope=read:user user:email`, `state`, `allow_signup=true`; `dynix_oauth_state` cookie set. Fetching the authorize URL returned 302 (GitHub accepted the request).
- Server-to-provider token endpoint probes using the configured client credentials with a deliberately invalid authorization code:
  - Google `POST https://oauth2.googleapis.com/token` -> `400 invalid_grant "Malformed auth code."` (client id, secret and redirect URI accepted to the grant stage).
  - GitHub `POST https://github.com/login/oauth/access_token` -> `200 bad_verification_code "The code passed is incorrect or expired."` (client id, secret and redirect URI accepted to the code stage).
- Callback with invalid state `GET /api/auth/google/callback?code=abc&state=invalid...` -> 302 to `/?auth_error=oauth_invalid_state`.
- Not done: full browser consent round trip (requires a human to sign in to Google/GitHub and approve the local callback). No secrets, codes or tokens were printed or committed.

### Email delivery
- Local config uses `EMAIL_PROVIDER=file`, `EMAIL_FROM=no-reply@dynix.local`; only transports in code are `none` and `file` (`server/src/auth/email.ts`). No SMTP transport exists and no local mail service was found.
- Isolated live flow: `POST /api/auth/register` -> 201; `POST /api/auth/password/forgot` -> 202 `{status:"accepted", emailDelivered:true}`; temp `dev-mail/outbox.jsonl` contained 1 reset message with a `/#reset/...` link. This verifies the file transport, not SMTP delivery.
- Blocked: live SMTP delivery cannot be verified without an SMTP transport implementation and provider credentials.

### Vendor baseline
- Built-in baseline catalog is intentionally empty (`catalogId: dynix-builtin-empty`, zero entries); no `server/.data/emulator-baselines.json` and no `DYNIX_TRACE_BASELINE_PATH` configured.
- Live scan already confirms `trusted-baseline: UNAVAILABLE` and informational finding `integrity-baseline-unavailable`. Blocked: no independently verified vendor reference exists to import, so trusted baseline comparison remains unverified.

### Changed files
- Docs only: `docs/MASTER-WORKFLOW-RESUME-STATE.md`. Temp evidence at `%TEMP%\opencode\dynix-auth-check-20261227\` and `%TEMP%\opencode\dynix-auth-live-probe.mjs`.

---

## Completed Task: Launcher Show + SMTP Transport (2026-12-27)

### Launcher and app shown on screen
- Ran the packaged unsigned setup executable (`desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64/DYNIX TRACE Setup.exe`) with isolated user data, walked the legal -> permissions -> preferences screens, installed to `%TEMP%\opencode\dynix-show\install-show\DYNIX TRACE` (75.6 s, shortcuts disabled) and clicked Launch DYNIX TRACE.
- Left running on screen: Setup PID 12416 (completion screen, "DYNIX TRACE Is Ready", "DYNIX TRACE has been launched.") and installed app PID 12200 (`DYNIX TRACE - Scan - Trace - Reveal`, sign-in screen), tiled left/right. Re-run on 2026-12-27 after an interruption closed the first pair: Setup PID 18172 and app PID 9884, tiled left/right and left topmost (`08-desktop-app.png` refreshed). Note: the temp install writes an HKCU uninstall key pointing at the temp path; the re-run removed that stale key before reinstalling.
- Screenshots: `%TEMP%\opencode\dynix-show\01-launcher-legal.png`, `02-launcher-consent.png`, `03-launcher-permissions.png`, `04-launcher-preferences.png`, `05-launcher-install-complete.png`, `06-launcher-ready.png`, `07-launcher-launched.png`, `08-desktop-app.png`; result `show-result.json`.
- No repo source change; no real LOCALAPPDATA install, shortcuts, or HKCU uninstall entry created.

### SMTP transport
- `server/src/auth/smtp.ts` (new): dependency-free SMTP client on `node:net`/`node:tls`. EHLO (HELO fallback), STARTTLS upgrade (required unless `SMTP_ALLOW_INSECURE=true`), implicit TLS when `SMTP_SECURE=true`, AUTH PLAIN preferred / AUTH LOGIN fallback, MAIL FROM / RCPT TO / DATA with dot-stuffing, base64 UTF-8 body, RFC 2047 subject encoding, RFC 5322 Date/Message-ID, per-socket idle timeout, reply size cap, generic error messages with no credentials/body.
- `server/src/env.ts`: `EMAIL_PROVIDER` accepts `none|file|smtp` and rejects unknown values; `smtp` requires `SMTP_HOST` and `EMAIL_FROM`, validates port 1-65535 (default 587; 465 when `SMTP_SECURE=true`), requires `SMTP_USER`/`SMTP_PASS` together, sets `requireTls` from `SMTP_ALLOW_INSECURE` (default required).
- `server/src/auth/email.ts`: third provider `smtp`; returns `{delivered:true,reason:"sent"}` only after DATA acceptance and maps failures to `{delivered:false,reason:"failed"}`. Existing `none`/`file` behavior unchanged.
- `server/src/auth/service.ts` + `src/lib/auth-api.ts`: provider status `emailDelivery` widened to `none|file|smtp`.
- `server/tests/smtp.test.ts` (new): 16 tests, all passing; mock SMTP server covers AUTH PLAIN, AUTH LOGIN + non-ASCII subject, missing STARTTLS, failed TLS handshake, rejected STARTTLS, auth rejection, timeout, unreachable port, injection rejection, env defaults/overrides/validation, API wiring (providers → smtp, forgot → mock delivery → reset token → login, failure → `emailDelivered:false`).
- Docs updated: `server/.env.example`, `server/README.md`, `README.md`, `docs/phase-6/authentication.md`.

### Verification commands
- `npm --prefix server run typecheck` — exit 0.
- `node --test server/tests/smtp.test.ts` — 16/16 passing.
- `npm --prefix server test` — 628 tests: 627 pass, 1 skipped, 0 fail (46.5 s).
- `npm run typecheck` — exit 0.
- `npm test -- --run` — 18 files / 158 tests passed.

---

## Completed Task: Local-Account Verification Cleanup (2026-12-27)

- `server/src/auth/schema.ts`: `ensureAuthSchema` backfills `email_verified_at` on local password rows (`password_hash IS NOT NULL AND email_verified_at IS NULL`) to `COALESCE(created_at, updated_at)`; fresh-DB `auth_tokens.kind` CHECK narrowed to `('password_reset')`.
- `server/src/auth/email.ts`: removed unused `verificationMessage`; file-provider comment names password-reset tokens.
- `server/src/auth/repository.ts`: removed unused `markEmailVerified`; `AuthTokenKind = "password_reset"`.
- `server/tests/auth.test.ts`: register now asserts `emailVerified: true` on register, login and `/api/auth/me`, with an empty dev outbox; added a legacy-backfill test that registers in a temp file DB, clears `email_verified_at`, reopens the app on the same DB, and verifies login/`/me` report verified and the stored value equals `created_at`.
- Real DB: backed up to `%TEMP%\opencode\dynix-show\dynix-trace.sqlite.bak-20261227-140117`; `rows_backfilled: 1` (`dynixprime@gmail.com` local password account now verified). OAuth rows unchanged: Google `paljasvant30@gmail.com`; Google + GitHub `playwithnik11@gmail.com`; 1 active session, 0 auth tokens.
- Verified: server 629 tests (628 pass, 1 skip), server typecheck, root typecheck, frontend 18 files / 158 tests all pass. Docs updated: README, server/README.md, docs/phase-6/authentication.md, this file.
- Isolated live smoke on a temp copy of the real DB with `server/.env` (PORT 3203, real DB untouched): `/api/auth/providers` -> `{"google":true,"github":true,"email":true,"emailDelivery":"file"}`; legacy `dynixprime@gmail.com` row verified; new local register `201`, login `200`, `/api/auth/me` `200` all `emailVerified:true`. Temp DATA_DIR removed after the probe.

---

## Completed Verification Attempt: Live SMTP Provider Handshake (2026-12-27)

- Probe script: `%TEMP%\opencode\dynix-show\smtp-live-probe.mjs` calls the shipped `sendSmtpMail` with user/pass/from on `example.invalid` (no real account, no message delivered).
- `smtp.gmail.com:587` (STARTTLS, required) — 1721 ms, TLS/EHLO/AUTH PLAIN reached, `SMTP AUTH PLAIN failed with status 535`.
- `smtp.gmail.com:465` (implicit TLS) — 1010 ms, `SMTP AUTH PLAIN failed with status 535`.
- `smtp-mail.outlook.com:587` (STARTTLS) — 6601 ms, AUTH LOGIN path, `SMTP AUTH LOGIN password failed with status 535`.
- `smtp.zoho.com:587` (STARTTLS) — 7060 ms, `SMTP AUTH PLAIN failed with status 535`.
- Each call returned `{delivered:false, reason:"failed"}`; no crash, no plaintext fallback, no remote certificate error.
- Isolated server probe (`%TEMP%\opencode\dynix-show\smtp-live-api-probe.mjs`, `PORT=3202`, fresh temp `DATA_DIR`, `EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, probe creds): `GET /api/auth/providers` → `{"google":false,"github":false,"email":true,"emailDelivery":"smtp"}`; `POST /api/auth/register` → `201`; `POST /api/auth/password/forgot` → `202 {"status":"accepted","emailDelivered":false}` in 1780 ms. Temp `DATA_DIR` removed after the probe; real `server/.data` untouched.
- Remaining gap at the time (superseded later the same day): delivery to a real mailbox needed valid provider credentials (`SMTP_HOST`, `EMAIL_FROM`, `SMTP_USER`/`SMTP_PASS`, optional `SMTP_PORT`/`SMTP_SECURE`); none existed then. See "Completed Verification: Live SMTP Password-Reset Delivery (2026-12-27)".

---

## Completed Verification: Live Google + GitHub OAuth Round Trips (2026-12-27)

### Setup
- Isolated backend on `127.0.0.1:3001` with `DATA_DIR=%TEMP%\opencode\dynix-live-auth-20261227` (fresh temp SQLite) and Vite frontend on `127.0.0.1:5175`; real Google/GitHub client credentials loaded from `server/.env` (values never printed). Real `server/.data/dynix-trace.sqlite` was never opened by this environment and its OAuth identities/sessions stayed untouched.
- `GET /api/auth/providers` -> `{"google":true,"github":true,"email":true,"emailDelivery":"file"}`.

### Google
- Browser OAuth consent completed in a dedicated tab; `GET /api/auth/google/callback?...` returned `302` in 779 ms; the follow-up `GET /api/auth/me` returned `200`.
- Temp DB: user `dynixprime@gmail.com` created 08:51:38.100Z with `email_verified_at` set; `oauth_identities` row provider `google`, `provider_subject` 108811242157683603553, `email_verified=1`; session created 08:51:38.100Z, expires 2027-01-26, not revoked.
- OAuth state was single-use and consumed by the callback (the consumed row was later pruned by the next `startOAuth` call).

### GitHub
- Browser OAuth consent completed in a dedicated tab; `GET /api/auth/github/callback?...` returned `302` in 1581 ms; the follow-up `GET /api/auth/me` returned `200`; browser fetch of `/api/auth/me` from the frontend origin returned user email `playwithnik11@gmail.com`.
- Temp DB: user `playwithnik11@gmail.com` created 08:55:12.195Z with `email_verified_at` set; `oauth_identities` row provider `github`, `provider_subject` 245667200, `email_verified=1`; `oauth_states` row provider `github` consumed at 08:55:10.621Z; session created 08:55:12.195Z, expires 2027-01-26, not revoked.

### Cleanup and remaining gap
- Temp backend and Vite dev server stopped; browser tabs closed; temp DB directory `%TEMP%\opencode\dynix-live-auth-20261227` removed after capture.
- No secrets, authorization codes, tokens or cookies were printed or committed.
- Live password-reset delivery to a real mailbox was verified later the same day in a separate isolated temp DB (see "Completed Verification: Live SMTP Password-Reset Delivery (2026-12-27)"); per-scan ownership/authorization remains unimplemented.

---

## Completed Verification: Live SMTP Password-Reset Delivery (2026-12-27)

### Setup
- Isolated backend on `127.0.0.1:3001` with `DATA_DIR=%TEMP%\opencode\dynix-smtp-live-20261227` (fresh temp SQLite), loading the real `server/.env` with `EMAIL_PROVIDER=smtp` and Gmail submission on `smtp.gmail.com:587` (STARTTLS; credentials never printed). Real `server/.data/dynix-trace.sqlite` untouched (SHA-256 unchanged before/after).
- `GET /api/auth/providers` returned `{"google":true,"github":true,"email":true,"emailDelivery":"smtp"}`.

### Delivery and reset flow
- Temp local account `dynixprime@gmail.com` registered (`201`); `POST /api/auth/password/forgot` returned `202 {"status":"accepted","emailDelivered":true}` in about 5.0 s (server response time 5042 ms, client 5047 ms) after Gmail accepted `DATA`.
- Reset email arrived in the `dynixprime@gmail.com` Gmail inbox (verified by TLS IMAP read of the newest matching message, body not logged): subject `Reset your DYNIX TRACE password`, plain-text body with reset link `http://127.0.0.1:5175/#reset/<token>` (token never printed).
- `POST /api/auth/password/reset` with the emailed token returned `200 {"ok":true}`; `POST /api/auth/login` with the new password returned `200` for `dynixprime@gmail.com`; temp DB `auth_tokens` row recorded `consumed_at`; reusing the same token returned `400`.
- Temp server stopped, temp DB directory removed after capture; server log had no errors or credentials. The Gmail app password lives only in gitignored `server/.env` (not committed).

### Changed files
- Docs only: `docs/phase-6/authentication.md`, `docs/MASTER-WORKFLOW-RESUME-STATE.md`, `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md` (section 17), `docs/final-verification-v2-detection-security.md`, `README.md`, `server/README.md`.

---

## Remaining Release Blockers (2026-12-27)

- **Authenticode signing**: no code-signing certificate in `Cert:\CurrentUser\My` or `Cert:\LocalMachine\My`. The rebuilt installer and embedded app remain `NotSigned`; public binary release stays held until a real Authenticode certificate signs both.
- **Legal finalization**: legal suite remains `1.0.0-draft` in `desktop/installer/src/legal/legalDocuments.ts`; owner placeholders (`[LEGAL ENTITY NAME]`, `[JURISDICTION]`, `[CONTACT EMAIL]`, `[OFFICIAL WEBSITE]`, `[PHYSICAL / MAILING ADDRESS]`, `[DATA RETENTION SCHEDULE]`) and counsel review are still pending. No legal text was changed without owner/counsel input.
- **Live OAuth browser round trips (resolved 2026-12-27)**: full Google and GitHub browser consent callbacks succeeded against an isolated temp DB (`dynixprime@gmail.com` via Google, `playwithnik11@gmail.com` via GitHub; both OAuth identities `email_verified=1`; sessions created; temp DB removed after capture). No longer a blocker; earlier start/redirect/state-cookie/PKCE/token-endpoint checks also remain recorded above.
- **SMTP live delivery (resolved 2026-12-27)**: transport implemented and covered against a local mock submission server (`server/src/auth/smtp.ts`, `server/tests/smtp.test.ts`); live delivery to a real Gmail mailbox verified end to end in an isolated temp DB (inbox receipt, token reset `200`, new-password login `200`, token reuse `400`). No longer a blocker; earlier live probe handshake failures (`535`) remain recorded above as history.
- **Trusted vendor baseline**: built-in catalog intentionally empty; no verified vendor reference supplied/imported.
- **Genuine emulator hardware**: owner's MSI 5-family install is the modified EveStacks `6.99.99.999` build (verified running, classified `msi-5` / `VERSION_MISMATCH`); BlueStacks 5 (5.22.166.1003) was installed, live-scanned (`bluestacks-5` CONFIRMED, 6/6 VALID signatures) and then uninstalled; BlueStacks 4, MSI App Player 4 and genuine MSI App Player 5 installs are absent on this machine. Discovery now covers the real `BlueStacks_bgp64` / "BlueStacks (64-bit)" and `BlueStacks_msi2` installer variants in fixture tests, but a genuine install from each family is still the only way to verify registry key, display name, directory and marker-file assumptions against real vendor builds.
- Pre-existing unrelated notes: four old-schema report rows fail parsing (`scan-mvgj19j3-701b52`, `scan-mvgpippi-6d38b8`, `scan-mvgqeq0r-8df2a2`, `scan-mvgvgit0-c7f865`); orphan temp dir `%TEMP%\dynix-installer-selftest-XSq3Rp` remains locked.

---

## Completed Task: Verdict Wording + Locked Preconfigured AI + Refresh Zip (2026-12-27)

- `src/components/evidence/evidence-view.tsx`: "Hacker signs found" now requires a hack-like rule (`masquerading-system-binary`, `integrity-verified-mismatch`, or `masquerading` category) at non-low severity; unsigned executables alone => "Suspicious signs found"; info findings ignored. `src/data.ts` copy updated. Regression tests cover the reported `MODERATE 24/100` baseline-info + unsigned-highs shape.
- Backend AI lock: `server/src/env.ts` (`DYNIX_AI_CONFIG_PATH`, `DYNIX_AI_CONFIG_LOCKED`), `server/src/ai/service.ts` (`AI_CONFIG_LOCKED` 403 on save/reset/test), `server/src/routes/ai-config.ts` (`{config, locked}`), `server/src/routes/health.ts` (`ai.{configured,locked}`), `server/tests/ai-config.test.ts` locked-mode test.
- Packaging lock: `desktop/scripts/build.mjs` whitelists `server/.data/ai-config.json` into staged `resources/server/ai-runtime.json` (required; key never logged; dev config still forbidden), `desktop/app-host/main.cjs` sets the env vars and adds 4 self-test checks (26 total). `src/lib/ai-config.ts` adds runtime base URL + `isDesktopRuntime()`; `src/components/ui/hero.tsx` hides the AI config trigger/panel in the desktop shell; `src/components/ui/hero.test.tsx` covers it.
- Verification: root typecheck + **18 files / 161 tests**; server typecheck + **632 tests (631 pass, 1 skip)**; desktop tests pass; packaged self-test **26/26**; packaged normal-launch verification on port 3001 in isolated temp dirs **17/17 PASS** (health configured+locked, OAuth providers and start redirects, read-only AI metadata without key, PUT/DELETE/test 403 `AI_CONFIG_LOCKED`, register/login, live scan `COMPLETED_WITH_WARNINGS`, live AI analysis `COMPLETED`, persisted count 1). Temp dirs cleaned.
- Release: payload 3,231 files / 392,777,917 bytes; manifest SHA-256 `87f9459f0930b2cb7a9bc349533d468091f87f2f34efbc74476919b8609bdfdf`; setup exe SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac`; refreshed zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip` 402.62 MB / 422,172,840 bytes, SHA-256 `64d24597cd97a6e17e86768bf0d80fbb190f8949ddd9c740ca52eb1f87fcb538`, 3,332 entries, 0 forbidden entries, includes README, logo folder and `resources/payload/app/resources/server/ai-runtime.json`.
- Changed files: `desktop/app-host/main.cjs`, `desktop/scripts/build.mjs`, `server/src/ai/service.ts`, `server/src/env.ts`, `server/src/routes/ai-config.ts`, `server/src/routes/health.ts`, `server/tests/ai-config.test.ts`, `src/components/evidence/evidence-view.tsx`, `src/components/evidence/evidence-view.test.tsx`, `src/components/ui/hero.tsx`, `src/components/ui/hero.test.tsx`, `src/data.ts`, `src/lib/ai-config.ts`, plus docs and untracked release outputs (ignored).
- Remaining: interactive desktop OAuth popup consent still requires owner interaction; genuine BlueStacks 4 / MSI App Player 4 / genuine MSI App Player 5 installs; per-scan ownership; trusted vendor baseline; Authenticode signing; final legal inputs.

---

## Completed Task: Desktop OAuth System-Browser Fix + Unsupported Scan App Popup + Refresh Zip (2026-12-27)

- **Sign-in fix:** replaced the embedded Electron OAuth popup with default-browser sign-in and a one-time nonce bridge. `desktop/app-host/main.cjs` (`beginOAuthSignIn`, `cancelOAuthPolling`) opens `/api/auth/{google,github}/start?desktop_nonce=<32-byte base64url>` via `shell.openExternal`, polls `GET /api/auth/desktop/complete?nonce=...` (202 pending / 200 completed or failed / 404 expired), installs the `dynix_session` cookie into `session.defaultSession` for the backend origin, and reloads the app with `?auth=success` or `?auth_error=<code>`; polling cancels on new attempt, window close, and shutdown. `server/src/routes/auth.ts` stores pending nonce + sha256(state) mapping (2 min TTL), validates nonce format, parks issued desktop sessions under the nonce on callback (static HTML completion page, no browser session cookie), and serves the one-time exchange endpoint.
- **Unsupported scan apps:** `src/data.ts` adds `supported: boolean` (`free_fire` + `bgmi` true; `minecraft_java`, `call_of_duty_mobile`, `valorant` false) and `TARGET_MODAL.unsupported*` copy. `src/components/ui/target-modal.tsx` keeps unsupported options clickable with `aria-disabled="true"` / `data-supported="false"`, grayed via `src/index.css`, "Unsupported" sublabel, and a nested `role="alertdialog"` "Currently unsupported" popup with Close; Escape closes popup first; Continue disabled until BGMI/Free Fire selected. Backend validation unchanged.
- **Tests:** `server/tests/auth.test.ts` desktop OAuth success + failure tests; new `src/components/ui/target-modal.test.tsx` (3 tests). Verified: server **634 tests (633 pass, 1 skip)** + typecheck; root **19 files / 164 tests** + typecheck; desktop tests **15/15**; `node --check` clean; packaged `--self-test` **26/26** (isolated temp dirs); packaged backend desktop-OAuth verification **11/11 PASS** on isolated port 31337 (never printed secrets).
- **Release:** rebuilt unsigned setup. Payload 3,231 files / 374.6 MB; payload manifest SHA-256 `3ea238e7b7900d7cab8612a04c96cf9d7a845ff21b3afd8cd76f3f7b50b3248c`; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac`; `SHA256SUMS.txt` verified. Restored updated `READ-ME-FIRST.txt` (system-browser wording + BGMI/Free Fire support) and `dynix-trace-logo/`. Refreshed zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: 402.62 MB (422,175,202 bytes), SHA-256 `75057f0b7ac8b222d733464e97050894134d65cce9730126b3b327846eeeef4f`, 3,332 entries, 0 forbidden entries.
- **Changed files:** `server/src/routes/auth.ts`, `server/tests/auth.test.ts`, `desktop/app-host/main.cjs`, `src/data.ts`, `src/components/ui/target-modal.tsx`, `src/index.css`, `src/components/ui/target-modal.test.tsx` (new), docs (`docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md` section 20, this file); README template and release outputs untracked/ignored.
- **Remaining:** owner must close the installed app and rerun the rebuilt setup exe to replace `%LOCALAPPDATA%\Programs\DYNIX TRACE`; interactive Google/GitHub consent still requires owner click in default browser; genuine emulator hardware, trusted baseline, Authenticode signing and final legal inputs remain deferred.

---

## Completed Task: Installed-build Google Sign-In `ACCOUNT_LINK_REQUIRED` Fix + Refresh Zip (2026-12-27)

- **Diagnosis:** `%APPDATA%\DYNIX TRACE\logs\backend.log` showed the §20 system-browser/nonce bridge working end-to-end, but the Google callback was rejected with `ACCOUNT_LINK_REQUIRED`. Installed DB had local password accounts `dynixprime@gmail.com` and `ddd@gmail.com` and no `oauth_identities`; `finishOAuth` refused to link verified provider emails to password-backed local accounts.
- **Fix:** `server/src/auth/service.ts` `finishOAuth` now allows linking when `profile.emailVerified && existingUser.emailVerifiedAt !== null` (including local password accounts), preserving user id, password and history; unverified provider emails still return `ACCOUNT_LINK_REQUIRED`. Removed unused `hasVerifiedOAuthIdentity` from `server/src/auth/repository.ts`. Updated error copy in `service.ts` and `src/lib/auth-api.ts`, and docs (`server/README.md`, `docs/oauth-setup.md`, `docs/phase-6/authentication.md`, `docs/final-verification-v2-detection-security.md`).
- **Tests:** `server/tests/auth.test.ts` replaced the old non-merge test with verified-email local-account linking (same user id + password login still works) and added an unverified-email rejection test; desktop failure test uses unverified provider claims. Server **635 tests (634 pass, 1 skip)** + typecheck; root **19 files / 164 tests** + typecheck; desktop **15/15**; `node --check desktop/app-host/main.cjs` clean.
- **Real-DB copy verification:** fresh temp copy of `%APPDATA%\DYNIX TRACE\data\dynix-trace.sqlite` (real DB untouched) + stub Google verifier through the desktop nonce flow: `dynixprime@gmail.com` and `ddd@gmail.com` both linked to their existing local accounts, completion page "Sign-in complete", nonce exchange completed, `/api/auth/me` returned same account with `hasPassword=true`, repeat sign-in reused identity, unverified provider email failed with `account_link_required`.
- **Release:** rebuilt unsigned setup: payload 3,231 files / 374.6 MB; payload manifest SHA-256 `0a9acd4c82a4c481f363b13a0f19a557787db7779537043a52f8a2bc29d64900`; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac` (250,924,032 bytes); `SHA256SUMS.txt` verified. Packaged `--self-test` **26/26**; packaged desktop-OAuth route verification **11/11 PASS**. Restored `READ-ME-FIRST.txt` (with same-email linking note) + `dynix-trace-logo/`. Refreshed zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: 402.62 MB (422,172,649 bytes), SHA-256 `10a5f9f91f4e88195bfec01f663549a7dea021e05eaec49ff5cae4b560d8f8a1`, 3,320 entries, 0 forbidden, 0 missing/extra vs release folder.
- **Changed files:** `server/src/auth/service.ts`, `server/src/auth/repository.ts`, `server/tests/auth.test.ts`, `src/lib/auth-api.ts`, `server/README.md`, `docs/oauth-setup.md`, `docs/phase-6/authentication.md`, `docs/final-verification-v2-detection-security.md`, `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md` (§21), this file. Release outputs/README template untracked/ignored.
- **Remaining:** owner must close the running installed app and rerun the rebuilt `DYNIX TRACE Setup.exe`; next Google sign-in links to the existing local account (`dynixprime@gmail.com` or `ddd@gmail.com`); interactive consent still requires owner click; genuine emulator hardware, trusted baseline, Authenticode signing and final legal inputs deferred.

---

## Completed Task: Self-Flag Fix + Owner Clean Install + Refresh Zip (2026-12-27)

- **Symptom:** scans raised `unsigned-executable-user-location` for `DYNIX TRACE.exe` itself in `%LOCALAPPDATA%\Programs\DYNIX TRACE` (unsigned app, packaged backend runs as `DYNIX TRACE.exe` under `ELECTRON_RUN_AS_NODE=1`). Owner asked for a clean install and for DYNIX TRACE not to flag its own executable.
- **Fix:** `server/src/scanner/analysis/rules.ts` adds `PathOptions.excludedExecutablePaths` / `ResolvedPathOptions.excludedExecutablePaths` + `isExcludedExecutablePath()` (case/slash-normalised exact match); R1/R2/R3 skip excluded paths while keeping process evidence. `server/src/env.ts` adds `ServerEnv.excludedExecutablePaths` from `DYNIX_TRACE_SELF_EXECUTABLE` plus automatic `process.execPath` fallback when basename is `DYNIX TRACE.exe` (dev `node.exe` not excluded). `server/src/app.ts` passes the list to `createDefaultFindingRules`; `desktop/app-host/main.cjs` passes `DYNIX_TRACE_SELF_EXECUTABLE: process.execPath` when packaged. `READ-ME-FIRST.txt` updated.
- **Tests:** `server/tests/scanner-analysis.test.ts` self-exclusion cases; new `server/tests/env-self-exclusion.test.ts`. Server **639 tests (638 pass, 1 skip)** + typecheck; root **19 files / 164 tests** + typecheck; desktop **15/15**; `node --check desktop/app-host/main.cjs` clean.
- **Packaged verification:** rebuilt unsigned release: payload 3,231 files / 374.6 MB (392,787,243 bytes), payload manifest SHA-256 `dd31ed63f9a50fa8c5665cdb42706d2a0f92e36ee84f605f1883bd8c1acf8154`; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac`; payload `resources/app.asar` SHA-256 `a83bc81cf0fd270172452f8316ccb5b8f8feeafcce2c4e534e1fc67c8a51a02d`. Packaged `--self-test` **26/26**; packaged desktop-OAuth route verification **11/11 PASS** (port 31337). `SHA256SUMS.txt` verified.
- **Live self-exclusion scan:** installed exe as `DYNIX_TRACE_SELF_EXECUTABLE`, isolated temp data, port 31339, `scan-my5ug65l-30c32a` (`free_fire`): `COMPLETED_WITH_WARNINGS`, 231 processes, 2 findings (info baseline + high unsigned `opencode-pty.exe`), 0 findings mentioning `DYNIX TRACE.exe`, risk 12 LOW; 6 own-process evidence records still present. **8/8 PASS**.
- **Owner clean install:** closed running installed app; installed release payload through `desktop/installer-host/engine.cjs` (`installDynixTrace`) to `C:\Users\NIKHIIL\AppData\Local\Programs\DYNIX TRACE` (desktop=true, startMenu=true, startWithWindows=false): `native_succeeded`, 6,469 progress events, `installedAt` `2026-12-27T12:46:50.776Z`, 3,231 files / 392,787,243 bytes. Installed `resources\app.asar` matches release payload; shortcuts refreshed; uninstall registry key intact. `%APPDATA%\DYNIX TRACE` preserved; DB SHA-256 unchanged `e8689fb01688474f11a2aa43ed87749718809e5dd9eaa66e383a324c9fb5727d` (1,236,992 bytes). Relaunched installed app: healthy on `127.0.0.1:3001`, AI `configured=true`, `locked=true`.
- **Refreshed Discord zip:** `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: 402.62 MB (422,173,065 bytes), SHA-256 `f633954f55126d3926edf43dc90226c23eb38812e9e30c9f6361d7077f90b6f5`, 3,320 entries (0 missing/extra vs release folder), 0 forbidden entries, includes `READ-ME-FIRST.txt`, 4 logo files and `resources/payload/app/resources/server/ai-runtime.json`.
- **Changed files:** `server/src/scanner/analysis/rules.ts`, `server/src/env.ts`, `server/src/app.ts`, `desktop/app-host/main.cjs`, `server/tests/scanner-analysis.test.ts`, `server/tests/env-self-exclusion.test.ts` (new), `docs/DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md` (22), this file. Release outputs/README template untracked/ignored.
- **Remaining:** interactive Google/GitHub consent still requires owner click in default browser; genuine emulator hardware, trusted baseline, Authenticode signing and final legal inputs deferred.
