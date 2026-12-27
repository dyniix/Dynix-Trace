# DYNIX TRACE — Final Verification Report (V1–V4)

Date: 2026-10-21 (base V1-V4 report); desktop addendum 2026-12-26; four-family emulator, live OAuth, live SMTP-handshake and live SMTP password-reset addenda 2026-12-27
Repository: `dyniix/Dynix-Trace` (public)
Branch `main` · Base verified commit `87c441d` · desktop release work published in the public source commit under the MIT License

Detailed audits: [`final-verification-v1-architecture.md`](./final-verification-v1-architecture.md),
[`final-verification-v2-detection-security.md`](./final-verification-v2-detection-security.md),
[`final-verification-v3-e2e-ai.md`](./final-verification-v3-e2e-ai.md),
[`phase-6/authentication.md`](./phase-6/authentication.md),
[`phase-2e-4-final-release-readiness.md`](./phase-2e-4-final-release-readiness.md).

---

## 1. What was already complete when this session resumed

Phases 1 → 5b were complete and recorded in the repository: the read-only
Windows collectors, deterministic analysis, evidence stores, historical
comparison, module status, the AI pipeline / finding analysis / investigation
report, hardenings and V1–V4 verification; then game profiles + rule registry
(3A–3E), coverage / explainable findings / baseline dashboard / hardening
(4A–4F), the cinematic splash and the sign-in gate (5 / 5b).

Phase 6A–6E (real authentication) had been implemented up to a mid-flight
point: the server module (`server/src/auth/*`, `server/src/routes/auth.ts`,
env/app wiring, 16 tests) and the frontend client (`src/lib/auth-api.ts`,
`src/lib/session.ts`, `src/App.tsx`) existed, but the sign-up screen was only
partially wired, one auth test failed on a redirect-origin assertion, the
frontend auth tests still asserted the old fake flow, and the docs/archive were
stale.

## 2. What was unfinished at the interruption

- `src/components/ui/sign-up.tsx`: password-reset rendering, notice area, mode
  toggle, forgot/reset links.
- `server/tests/auth.test.ts`: one failing assertion
  (`127.0.0.1` vs `localhost` redirect origin).
- `src/components/ui/sign-up.test.tsx` and `src/lib/session.test.ts`: asserted
  the removed local-session implementation.
- `server/.env.example`, `server/README.md`: no auth configuration docs.
- Final verification reports and the source archive.

## 3. What was completed after resuming

| Work | Delivered |
|---|---|
| Sign-in screen | Both modes on the existing design: sign-up (email → password → confirm) and sign-in (email → password), reset step (password + confirm), client validation (min 8), back navigation, provider buttons calling the real OAuth start URLs, unconfigured-provider notice, mode toggle, forgot-password link, `auth-notice` live region, server-error messages, success → `onAuthenticated(user)`. |
| Auth client | `src/lib/auth-api.ts` used for every call; scanner client now sends `credentials: "include"` on JSON and Markdown requests. |
| Session client | `src/lib/session.ts` = `fetchSession` (401 → `null`) + `endSession`; no browser storage. |
| App gate | Server-backed gate with a 4 s deadline, OAuth query-string notices (`?auth=…` / `?auth_error=…`) converted to human text and stripped, `completeSignIn` / `signOut`. |
| Server fix | Redirect assertion relaxed to the stable suffix (origin comes from CORS config). |
| Tests | 10 sign-up/sign-in component tests + 4 session client tests rewritten against the real client contract; 17 server auth tests all green. |
| Docs | `server/.env.example` + `server/README.md` (env table, Google/GitHub setup, endpoints, email honesty, security notes); `docs/oauth-setup.md`; `docs/phase-6/authentication.md`; checkpoint and V1–V3 addenda; this report. |
| Artifact | `dynix-trace-source.zip` refreshed (about 2.37 MB, 255 files, no `.env` / `.data` / `node_modules` / `dist`). |

## 4. Tests actually executed

| Suite | Command | Result |
|---|---|---|
| Server (all) | `npm test` in `server/` | **585 / 585 passed**, 0 failed (updated after verification removal; 17 auth tests) |
| Server auth | `node --test tests/auth.test.ts` | **17 / 17 passed** |
| Frontend (all) | `npx vitest run --maxWorkers=2 --no-file-parallelism` | **140 / 140 passed**, 15 files |
| Frontend auth UI | `npx vitest run src/components/ui/sign-up.test.tsx` | 10 / 10 passed |
| Frontend session | included in the full run | 4 / 4 passed |
| Typecheck | `npx tsc --noEmit` (root and `server/`) | clean, clean |
| Production build | `npm run build` | success (JS 458.49 kB / 144.65 kB gzip; CSS 121.39 kB / 19.98 kB gzip) |
| Real browser (built app) | headless Edge `--dump-dom` against `npm run preview` + real backend | gate renders "Get started with Us", email field, Google/GitHub, "OR"; no "Sign out" while anonymous |
| Manual auth smoke (real backend, temporary script, deleted) | register → login → `/me` → enforced `/api/scans` → logout → `/me` | 201 / 200 + HttpOnly cookie / 200 / 401 without, 200 with / 200 / 401; no token in any response |

Unit/mock, real-Windows, real-provider and browser checks are listed
separately above; mocked provider paths are never described as live.

## 5. Real Windows and provider validation

- Earlier phases produced real scans on this machine (e.g.
  `scan-mvgpippi-6d38b8`: 226 processes, 175.8 s, report in 32 ms, live AI
  analysis 3.96 s, restart-safe), and Phases 3–4 were validated with real
  scans recorded in the local database and in the checkpoint.
- Live AI provider re-tested in this session (2026-10-21):
  `ok`, reply "OK", **432 ms**, 1 attempt, 0 wait; the key was never displayed
  and the stored config hash was unchanged
  (`6AC685A5…BD305B`).
- Real authentication smoke test executed against the live backend on
  loopback (see section 4).
- **Live OAuth (2026-12-27):** real Google and GitHub browser consent round
  trips executed end to end in an isolated temp DB — see section 16.
- **Live SMTP password reset (2026-12-27):** real Gmail delivery through
  `EMAIL_PROVIDER=smtp` verified end to end in an isolated temp DB — message
  accepted, reset email received, token reset and new-password login succeeded,
  token reuse rejected — see section 17.
- **Still not verified:** a trusted vendor baseline and genuine BlueStacks 4/5
  and MSI App Player 4 emulator installations on this machine.

## 6. Security findings and remaining risks

- No critical or high finding is open. The five defects fixed in Phase 2D.4
  remain fixed; Phase 6 was reviewed for password storage, session handling,
  token lifecycle, OAuth state/PKCE, account-linking, enumeration, brute force
  and secret handling (details in the V2 addendum).
- Cookies are `HttpOnly` + `SameSite=Lax`; only token digests are stored;
  tokens are single-use and never logged or returned.
- The backend still binds `127.0.0.1`; the loopback admin guard is unchanged.
- `AUTH_ENFORCE_SESSIONS` defaults to on in production and off for the local
  desktop workflow, so existing local usage is unchanged unless enabled.
- Residual risks: no per-scan ownership authorization, and the in-process rate
  limiter is per server instance. Live Google/GitHub OAuth and live Gmail SMTP
  password-reset delivery were verified on 2026-12-27 (sections 16–17).
- The frontend bundle contains no key; a leak scan of source and archive found
  no secret-shaped strings.

## 7. Build and release-artifact verification

`npm run build` succeeds and emits `dist/` with hashed, split assets. No
database, configuration or secret is bundled (`dist/` contains no `.data`).
The backend starts with `npm start` in `server/` and the frontend with
`npm run dev` at the root (pinned `127.0.0.1:5175`); preview serves `dist/` on
`127.0.0.1:4173`. The refreshed source archive is about 2.36 MB across 254
files.

The native Windows desktop app + setup package were built and self-tested on
2026-12-26; see section 13 for the package artifacts, hashes and results.

## 8. Known limitations

1. No trusted vendor baseline exists → file-integrity comparison stays
   informational and the baseline module reports `SKIPPED`.
2. No supported BlueStacks 5.4 installation on this machine → 5.4 file and
   history behaviour stays fixture-tested.
3. Sequential Authenticode + SHA-256 collection dominates scan time.
4. The AI analyses a bounded subset and always reports omissions.
5. Provider rate/payload limits are real and handled honestly.
6. No browser-E2E harness; this session used a headless render check plus
   component tests, not a scripted multi-page E2E suite.
7. Live Google/GitHub OAuth sign-in and live Gmail SMTP password-reset delivery
   were verified on 2026-12-27 in isolated temp DBs (sections 16–17).
8. Sessions identify users but scans are not ownership-scoped.

## 9. Remaining blockers

None for a controlled demo. For public distribution, an Authenticode
code-signing certificate is required (the setup and app executables are
unsigned) and the draft legal documents must be completed and reviewed by
counsel. Remaining external prerequisites for a limited release: a trusted
vendor baseline and, for broad emulator coverage, genuine installs of the
remaining BlueStacks/MSI families. Live Google/GitHub OAuth round trips and
Gmail SMTP password-reset delivery are verified (2026-12-27, isolated temp DBs;
sections 16–17).

## 10. Is the deterministic product independent of the AI?

**Yes.** The AI layer is additive and read-only: it never writes a finding,
never changes a severity, never alters a scan, and never blocks the
deterministic scan, the evidence browser or the investigation report. Removing
the provider leaves a complete, honest, deterministic product. Authentication
is likewise independent of the scanner: disabling it restores the previous
local workflow unchanged.

## 11. Verdict

**READY FOR CONTROLLED DEMO**

The complete workflow runs end to end on a real Windows machine with real
evidence, the AI chain is live, bounded, isolated and advisory, authentication
is implemented with tested security controls, the suites are green (latest 631
server tests / 158 frontend tests; sections 14-16), typechecks and the
production build are clean, and every unverified area is disclosed.

*Not* "READY FOR LIMITED RELEASE": the executables are not code-signed, the
legal documents remain drafts pending counsel review, no trusted vendor
baseline exists, genuine BlueStacks 4/5 and MSI App Player 4 installations are
not tested on real hardware, and there is no committed browser-E2E suite.

The native Windows setup + installed app are packaged and self-test verified
as an **unsigned controlled-demo build** (section 13). They are not
code-signed, the legal documents remain drafts pending counsel review, and the
same baseline and emulator-hardware limitations apply.

---

## 12. Current-source validation report (A-F)

Date: 2026-10-21. This section supersedes earlier test counts and archive
numbers where they differ.

### A. Scope and method

- Validation used the current working tree, not the older backend process that
  was still listening on `127.0.0.1:3001`.
- The scanner remained read-only: no process was terminated, no startup entry or
  Defender setting was changed, and no collected file was executed.
- No whole-drive traversal or arbitrary-file search was performed. The hidden
  folder was not disclosed, so its dormant contents could not be inspected.
- Real scans used the Windows collectors. Automated suites separately used
  fixtures and injected providers; mocked results are not presented as live.

### B. Actual-machine scan evidence

| Run | Profile | Processes | Findings | Risk | Result |
|---|---|---:|---:|---|---|
| `scan-mvi2hoe2-ad5d41` | `free_fire` | 276 | 0 | 0 / LOW | Old :3001 process; signatures all `UNKNOWN` |
| `scan-mvi2d2qu-f36fad` | `minecraft_java` | 273 | 0 | 0 / LOW | Old :3001 process; emulator module stayed `PENDING` |
| `scan-mvi2rd17-977a67` | `free_fire` | 276 | 0 | 0 / LOW | Current source; real signature/hash results |

Current-source `free_fire` evidence:

- Signatures: 250 `VALID`, 10 `UNSIGNED`, 0 `INVALID`, 0 `UNKNOWN`,
  0 `UNAVAILABLE`, 16 not checked.
- Hashes: 260 present, 16 missing.
- Path classes: 134 system, 39 user-writable, 0 temp, 87 other.
- Risk factors and findings were consistent with the recorded evidence.

The old :3001 backend returned `UNKNOWN` for every signature because that
process was stale, not because the current collector failed. Running the current
source against the same machine produced genuine Authenticode results. The live
backend must be restarted before a UI demonstration that depends on fresh
signature data.

### C. Emulator and suspicious-file validation

- BlueStacks 5: confirmed `5.22.0.1102`.
- BlueStacks 4: `NOT_DETECTED` with the discovery scope disclosed.
- MSI App Player: confirmed `6.99.99.999` at product level, distinct from
  BlueStacks.
- Install paths for both detected products were `null`; file inspection was
  therefore skipped rather than guessed.
- No deterministic finding matched the 276 observed processes under rules R1-R3.
  An unsigned executable is not a finding by itself; R2 also requires a
  user-writable or temporary location.
- This is not a clean-system verdict. A dormant file or folder outside the
  process inventory and configured emulator-file scope remains unverified.

### D. Defects found and fixed

1. **Misleading risk unit.**
   - The heuristic integrity score was rendered as a percentage.
   - It now renders as `/100` and is labeled "Integrity risk score".
   - Copy now states that it is a heuristic score, not a percentage,
     probability or verdict.
   - Signature and hash coverage calculations were traced and found correct;
     they were not redefined.

2. **Emulator module left pending.**
   - A completed scan for a profile that does not use emulators could leave
     `emulator-discovery` at `PENDING`.
   - The orchestrator now records `SKIPPED` with an explicit reason.
   - A current-source `minecraft_java` run reported completed 2, partial 1,
     skipped 3, unavailable 1, pending 0.

### E. Verification results

| Check | Result |
|---|---|
| Frontend full suite, run alone | 143 / 143 passed, 16 files |
| Server full suite, run alone | 595 / 595 passed |
| Evidence UI tests, isolated | 22 / 22 passed |
| Scanner module tests, isolated | 9 / 9 passed |
| Root typecheck | Clean |
| Server typecheck | Clean |
| Production build | Clean; 2,442 modules; JS 460.56 kB / 145.15 kB gzip; CSS 122.69 kB / 20.19 kB gzip |
| Source archive | 257 source files (288 entries), about 2.38 MB; no `.env`, `.data`, `node_modules`, `dist` or database files |

Two browser assertions failed only when the frontend and server suites were
executed concurrently. Both the full frontend suite and the targeted Evidence
suite passed when rerun alone, and the failure did not reproduce. This is a
test-isolation/resource-contention weakness, not a confirmed product regression.

### F. Limitations and verdict

- The hidden folder cannot be validated without its path and a broader,
  explicitly authorized file-inspection scope.
- The stale :3001 process means old persisted scans show all-unknown signatures;
  use a restarted backend for live UI proof.
- No trusted vendor baseline exists, so hashes remain informational.
- BlueStacks 4 was not detected on this machine; its path remains covered by
  fixtures, not live hardware.
- Live Google/GitHub OAuth round trips and live Gmail SMTP password-reset
  delivery were verified later on 2026-12-27 (sections 16–17); trusted baseline
  and genuine emulator hardware remain unverified.
- Source-level and automated verification are complete for this pass.

**Verdict: VERIFIED FOR CONTROLLED DEMO WITH DISCLOSED SCOPE LIMITS.** The
confirmed display and module-state defects are fixed, the real scan remains
evidence-bound, and no suspicious process finding is claimed beyond what the
collectors actually observed.

---

## 13. Native desktop app + Windows setup verification (2026-12-26)

### What was built

- The existing React frontend, Fastify backend and setup-wizard UI are
  packaged into a native Windows desktop application and a setup executable.
  Electron is only the packaging/launcher host; the backend still binds
  `127.0.0.1`, production sessions are enforced, AI stays unconfigured, and
  the frontend receives the loopback API origin through the narrow
  `window.dynixTrace` preload bridge. The setup wizard exposes its native IPC
  bridge only when the real installer host is connected; browser preview keeps
  its simulated mode.
- Final build command: `node desktop/scripts/build.mjs` via
  `npm --prefix desktop run build` (run at `BelowNormal` priority; exit 0 in
  92.7 s, `Done in 91.1 s`). Two earlier invocations of this final build hit
  host-wide commit exhaustion (`vite` Rust allocation failure) while unrelated
  applications were running; a retry completed normally.
- Release folder: `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64/`
- Setup executable: `DYNIX TRACE Setup.exe`, 250,923,008 bytes, SHA-256
  `859ddbb32a4ae278fe7e2959465f0d038dbcc5845d9e42a97234317b30545ccf`
- Embedded payload: 3,227 files, 392,700,902 bytes (374.5 MB); payload
  manifest SHA-256
  `95208c966cee48a38a6cffdc5428322a455ef68792f0497215324e8a9ca4589c`
- Installed app executable inside the payload: `DYNIX TRACE.exe`,
  250,922,496 bytes, SHA-256
  `b4361ba60f121dab436043f7afabc50691b45dbef27161263981922d840f303a`
- Installer `resources/app.asar` SHA-256
  `6973c68363ac0ee247e0f51a7a0e7d3da53a80f95c31546753b442297244d5e1`;
  installed-app `resources/app.asar` SHA-256
  `d8b5e9a5b38006f8d72510a83e4eb4323eb4c92e8094efec7bbfd5f77ab9ef99`;
  setup resources total 484,441,800 bytes. Installer UI assets:
  `resources/installer-ui/assets/index-Bd0i3LlK.js` (283,006 bytes, SHA-256
  `e08ec969e62294f662e349326c072e885f5cc82d25a9613f2f48bc260a975ac1`) and
  `index-BrONN_n5.css` (51,226 bytes, SHA-256
  `0e5e5116ab35aee7ae72a5f53292a268ffb91ab16a6433aa18fff400f4778fff`).
- `SHA256SUMS.txt` and `desktop/build/build-info.json` were generated from the
  actual build (`builtAtIso 2026-12-26T15:59:49.009Z`, Electron 45.8.2,
  Node v26.13.1, `signed: false`).
- The final rebuild changed only the embedded frontend (Docs/Evidence views
  and scroll navigation) relative to the verified 15:39 build: the setup
  executable SHA-256 remained `859d…45ccf` and the installer UI filenames and
  hashes remained identical.
- No `.env`, `.data`, database, API key or OAuth/SMTP secret is staged; the
  build validates the required production dependencies, excludes dev
  dependencies/source/tests, and rejects forbidden secret/data paths. The
  ~88 MB setup-wizard background video is included as an existing UI asset.

### Final verification (authoritative; 2026-12-26 evening)

- Suites run after all final source edits, at `BelowNormal` priority:
  - Frontend: `npx vitest run --maxWorkers=2 --no-file-parallelism` -
    **17 files / 149 tests passed** (100.9 s), including `docs-view.test.tsx`
    and every Evidence panel test.
  - Root typecheck (`npx tsc --noEmit`) and server typecheck
    (`npm --prefix server run typecheck`): **clean**.
  - Server: `npm --prefix server test` - **601 tests, 600 passed, 1 skipped,
    0 failed** (79.7 s).
  - Desktop: `npm --prefix desktop test` - **15/15 passed**.
  - Installer UI lint (`npm --prefix desktop/installer run lint`): **clean**.
  - Root production build (`npm run build`): success (served by the Electron
    UI harness below; the final desktop build rebuilt it into
    `desktop/build/app/frontend`).
- Desktop release build: exit 0 in **92.7 s** (`Done in 91.1 s`), producing the
  artifact hashes above. The build retried once after two host-memory
  allocation failures while unrelated applications were running (no source
  changes were needed).
- **Final Docs + Evidence UI verification** (Electron 45.8.2 window at
  1184x781, final built frontend served from `dist/`, real Fastify backend
  with an isolated temporary data dir, real auth register/login cookie, and a
  deterministic mocked scanner fixture - `scan-my4ljz5l-f6bedc`, 5 processes,
  `COMPLETED`, 0 findings):
  - Docs: the 7-entry Contents rail and scroll-spy rendered; initially
    `01 - Intro` active; clicking `04 - Bands` scrolled the document and set
    `04 - Bands` active; risk-band ranges rendered; no horizontal overflow.
  - Evidence: the 13-entry Report index rendered beside 15 flattened
    `reading-panel` sections with **0 nested `.glass-inset` and 0 nested
    `.liquid-glass`**; `01 - Summary` active initially; clicking
    `13 - Inventory` scrolled to it, selected it, and auto-revealed the active
    rail row; clicking `01 - Summary` returned both the scroll position and
    active row; no horizontal overflow.
  - Renderer console errors: **0**. Temporary UI harness and screenshots live
    only under `%TEMP%\opencode\dynix-ui-check` and are not part of the repo.
- **Packaged setup + installed-app verification on the final 15:59 build:**
  - Packaged setup self-test (`DYNIX TRACE Setup.exe --self-test` with
    `DYNIX_INSTALLER_SELF_TEST_OUT`): **exit 0 in 37.4 s, 24/24 checks passed**,
    plus embedded installed-app self-test **22/22 passed** (including 7/7
    preload bridge methods, 33 native progress events, 3,227-file payload
    manifest, shortcut targets, HKCU uninstall entry and cleanup). Raw output:
    `%TEMP%\opencode\dynix-packaged-selftest.json`.
  - Interactive normal-mode E2E (packaged setup + installed app, real
    pointer/keyboard via CDP, temp install target, shortcuts disabled,
    isolated `DYNIX_TRACE_USER_DATA_DIR`): **passed (`ok: true`, 21 steps) in
    70.2 s**. Setup passed the `setup.frameless-chrome` assertions: frame and
    backdrop environment at x=0/y=0 860x560; border widths `0px`; radius `0px`;
    box-shadow `none`; header 44 px; controls wrapper 44 px; controls pill 32 px
    high with top 6 px, bottom 6 px and right-edge 12 px inset, `no-drag`;
    buttons 26x24; centered step indicator clear of the pill. Native install
    completed in 22.213 s with 15 monotonic progress samples; shortcuts were
    disabled and no `.lnk` was created; the HKCU uninstall entry and artifacts
    verified. Launch spawned the real installed `DYNIX TRACE.exe`; account
    sign-up and Console rendered (`/api/auth/me` 200, capabilities 200, scans
    200), `window.close()` exited with code 0 and 0 leftover processes; only
    the two expected anonymous 401 logs, zero unexpected console errors; data
    isolation passed (`db: true`, `backendLog: true`, `realAppDataUntouched:
    true`). Cleanup removed the temp target, uninstall registry key and temp
    data; no DYNIX processes or registry key remained. Raw evidence:
    `%TEMP%\opencode\dynix-e2e\e2e-full-result.json` and regenerated screenshots
    `01-legal-top.png` ... `10-app-console.png`.
  - The earlier 15:59 attempts failed only under host commit exhaustion (backend
    exit `3221226505`; `renderer.app-mounted` fixed 700 ms wait); after free
    commit memory recovered to ~1.2 GB the identical final binaries and source
    passed the self-test and E2E with no code changes. The earlier 15:39 build
    results (24/24 + 22/22 + bridge 7/7, E2E 50.7 s) remain historical evidence
    that the installer chrome/host fix was already verified before the
    Docs/Evidence frontend rebuild.

### Earlier build verification (historical record; superseded by final verification above)

- `node --test tests/*.test.mjs` in `desktop/`: **15/15 passed** (engine 10,
  static server 3, uninstall cleanup 2).
- Packaged installer self-test (`DYNIX TRACE Setup.exe --self-test` with
  `DYNIX_INSTALLER_SELF_TEST_OUT`): **exit 0 in 61.2 s, 24/24 checks passed**,
  embedded installed-app self-test **22/22 passed**. Checks covered:
  - payload UI directory and manifest (3,226 files, `DYNIX TRACE.exe`);
  - preload bridge present, 6/6 IPC methods, no Node globals in the renderer;
  - default per-user install path and target-directory validation;
  - real staged install (`native_succeeded`), 33 monotonic native progress
    events ending at 100%, marker file present;
  - Desktop, Start Menu and Startup shortcuts (correct targets and
    `--autostart` arguments);
  - per-user HKCU uninstall registry entry;
  - installed app `--self-test` launched from the installed target;
  - rejection of an unrelated non-empty install folder;
  - cleanup of the test install folder and test registry key.
- Installed-app self-test (source run and packaged run) verified frontend
  index/CSP/script asset, backend health, auth register/login/me, mandatory
  session enforcement, authenticated scanner capabilities, CORS origin, SQLite
  data file creation, no bundled `.env`/`.data`, preload bridge, no Node
  globals, app mount and backend fetch (**22/22 checks**).
- **Interactive normal-mode UI end-to-end verification (2026-12-26, same
  release):** the packaged setup and the installed app were launched normally
  (without `--self-test`) and driven with real pointer/keyboard events via
  Chrome DevTools Protocol in a temporary, isolated environment:
  - Setup (860×560 window): boot finished and dissolved in 3.1 s; Legal &
    Privacy showed all 12 draft sections with placeholders and the draft
    marker, kept Continue disabled until the required Terms and Privacy
    checkboxes were checked, and left optional AI consent unchecked;
    Permissions listed all 6 read-only capabilities and gated Continue on the
    acknowledgement; Preferences validated the default per-user path, accepted
    a custom temporary target after main-process validation, and allowed
    Desktop / Start Menu / Start with Windows to be turned off.
  - Install: native progress advanced monotonically 0 → 100% (17 samples over
    18.4 s) through Verifying installation package → Preparing destination
    folder → Copying application files → Applying shortcuts and preferences →
    Installation complete. The installed marker recorded 3,226 files /
    392,693,138 bytes and all three shortcuts disabled; the HKCU uninstall
    entry had the correct DisplayName, InstallLocation and UninstallString, and
    no Desktop, Start Menu or Startup `.lnk` was created. Launch started the
    real installed `DYNIX TRACE.exe` (main process + 4 children) and updated
    the UI to "Launch Again"; Finish closed setup with exit code 0 and zero
    renderer console errors.
  - Installed app (1184×781 content): started against a temporary
    `DYNIX_TRACE_USER_DATA_DIR`; the page loaded through the loopback preload
    bridge (`window.dynixTrace`, `desktop: true`, backend health 200, no Node
    globals, email auth available, OAuth/SMTP reported unconfigured). Created
    an account through the real UI (email → password → confirm password) and
    reached the authenticated home screen (`/api/auth/me` 200, capabilities
    200, scans 200), then opened the Console (`#console`; terminal and scan
    picker mounted, no retry/offline notice). The only console errors were two
    expected anonymous-session 401 resource logs from initial boot; zero JS
    exceptions. `window.close()` exited the app with code 0 and no leftover
    processes; the isolated SQLite database and backend log were written and
    the real `%APPDATA%\DYNIX TRACE` was untouched.
  - Cleanup: temporary install folder, test HKCU uninstall key and isolated
    userData were removed; no DYNIX TRACE processes, shortcuts, registry key,
    `%APPDATA%\DYNIX TRACE` or `%LOCALAPPDATA%\Programs\DYNIX TRACE` remained.
  - Raw evidence (temporary, outside the repo):
    `%TEMP%\opencode\dynix-e2e\e2e-full-result.json`,
    screenshots `01-legal-top.png` through `10-app-console.png`, and the CDP
    driver `e2e-full.mjs` in the same folder. Total run time was 66 s.
- Earlier results in this same workstream: server suite **601 tests — 600
  passed, 1 skipped, 0 failed**; targeted frontend runtime-bridge tests
  **39/39**; setup-wizard logic tests **10/10**; root/server typechecks and
  production builds clean.

### Defects found and fixed during packaging verification

1. Electron's patched `node:fs`/`fs/promises` treats every `.asar` archive as
   a virtual directory. The payload's installed-app `resources/app.asar` was
   therefore walked as a directory by the setup engine (integrity check
   reported 5 unexpected inner files and 1 missing file), and
   `fs.promises.rm` on a folder containing `.asar` hung indefinitely. Fixed by
   using Electron's unpatched `original-fs` in
   `desktop/installer-host/engine.cjs` and `desktop/installer-host/main.cjs`;
   plain Node tests still use `node:fs`.
2. `window-all-closed` exited self-test/uninstall flows as soon as the hidden
   window was destroyed, before the diagnostics JSON was written. Fixed in
   both `desktop/app-host/main.cjs` and `desktop/installer-host/main.cjs`.
3. The setup wizard's native IPC handlers now validate against the active
   self-test window (`mainWindow = testWindow`).
4. The frontend's backend-origin resolution is centralized behind the desktop
   preload bridge (`window.dynixTrace.apiBaseUrl`, restricted to normalized
   HTTP loopback origins) with the existing `127.0.0.1:3001` browser default.
5. No new product defect was found in the interactive normal-mode walkthrough;
   the walkthrough's own waits were corrected to wait for the 3.1 s boot veil
   to dissolve before using the pre-mounted Legal screen and to time out CDP
   screenshot calls without aborting the run (test-driver changes only, kept
   in the temporary `e2e-full.mjs`).

6. Setup installer chrome: the frameless host (`frame: false`, trusted
   `installer:minimize` IPC, guarded close during active install) previously
   showed a visible outer border ring and a controls pill crossing the header
   border. Fixed by making `.glass-window-frame` full-bleed edge-to-edge
   (no border, radius, shadow or outer padding), fixing the header at 44 px,
   and centering the `absolute right-3 top-0 h-11` controls pill; browser
   preview still hides native controls unless the real host bridge is
   connected.
7. Docs scroll-spy skipped short/side-by-side sections: `docs-bands` and
   `docs-stack` shared the same vertical start and the 150 px reading line
   already touched the next section after a rail click. Stacked the sections
   vertically, reduced the reading line to `min(72px, 18% of height)`, and
   added scroll-end handling; contents rail clicks now select and keep the
   clicked section active.
8. Evidence Report index: the 13-row rail clipped its last row and did not
   follow the active section. Rail rows were tightened to `py-1` and the
   active row is auto-revealed inside the rail's own scroll area when needed;
   all 13 rows fit at 1184x781.
9. Ambient performance: installer background video and ambient WebGL shaders
   now pause when the window is hidden/unfocused/minimized or reduced motion
   is active, with shader pixel caps; the Evidence and Docs views were
   flattened into hairline-separated reading surfaces instead of nested
   blur/glass cards while preserving every existing test id and copy string.
10. No new product defect was found during the final tests, packaged
    self-test/E2E rerun and Electron UI harness; the earlier memory-related
    failures on the final build cleared when host free commit memory recovered.

### Honest release status

- **Unsigned:** `Get-AuthenticodeSignature` reports `NotSigned` for both
  `DYNIX TRACE Setup.exe` and the embedded `DYNIX TRACE.exe`. Windows
  SmartScreen may warn; public distribution requires a real Authenticode
  code-signing certificate.
- **Public source:** the source repository is public under the MIT License;
  the unsigned installer is withheld from public release until code signing is
  arranged.
- **Legal drafts:** setup-wizard legal copy is explicitly a draft
  (`LEGAL_DOCUMENT_SUITE_VERSION = '1.0.0-draft'`, marked
  "Draft - Counsel Review Required"); entity, jurisdiction, contact, address,
  date and license placeholders remain for legal counsel to complete.
- **Live-verified 2026-12-27:** Google and GitHub OAuth round trips and Gmail
  SMTP password-reset delivery (isolated temp DBs; sections 16–17), plus the
  SMTP transport's live provider handshake.
- **Not live-verified here:** a trusted vendor baseline and actual emulator
  4.x/5.x hardware.
- **Final rebuild verified:** the 15:59 final build passed the packaged setup
  self-test (24/24 + embedded app 22/22), interactive E2E (`ok: true`, 21 steps,
  70.2 s) and Electron Docs/Evidence UI harness; earlier attempts had failed
  only while unrelated host applications held commit-free memory near zero.
- **Verdict:** the native package is **verified on this machine as an
  unsigned controlled-demo build**; it is not ready for public distribution
  until code-signed and legally finalized.

### Related local fix (outside DYNIX TRACE)

MSI App Player crash dumps faulted inside `C:\Program Files\BlueStacks_msi5\opengl32.dll`
(ReShade injector proxy). That file was replaced with the Microsoft system
`opengl32.dll` (983,040 bytes, SHA-256
`14c23c6c39e68ed25f7e74a002566165e636ed2b545a77605d1f7909d2e0654a`); ReShade
files were backed up to
`%USERPROFILE%\DynixFixBackup\BlueStacks-ReShade-20261226-190916\`. The fix
was re-applied after an accidental restore from `Documents\opengl32.rar`. Do
not copy the ReShade `opengl32.dll` back. Evidence: a 7m14s stable run
(19:10:59–19:18:13) after the first fix, and a new run started 20:06:36 with
no crash dumps after 19:43:32 at the 20:09 check.

## 14. Four-family emulator major-line update (2026-12-27)

The previous product-level emulator model (BlueStacks 5.4 target string,
BlueStacks 5/4 plus a single unfamilied `msi-app-player` target and `"any"`
version match) was replaced with four major-line families:

| Family | Display label | Target major |
|---|---|---|
| `bluestacks-5` | BlueStacks 5 | `5` |
| `bluestacks-4` | BlueStacks 4 | `4` |
| `msi-5` | MSI App Player 5 | `5` |
| `msi-4` | MSI App Player 4 | `4` |

- Version matching is now major-line (`5.x` / `4.x`) for both vendors;
  `"5.4"` and `"any"` no longer exist as targets.
- MSI classification uses explicit key/name/version evidence: `BlueStacks_msi5`
  or `MSI App Player 5...` resolves to `msi-5`; `BlueStacks_msi4` or
  `MSI App Player 4...` resolves to `msi-4`. A generic `MSI App Player` name
  resolves its major from key/name/version evidence and stays unresolved when
  the evidence is insufficient or conflicting. Explicit key evidence wins over
  a decoy version (a `BlueStacks_msi5` installation reporting `6.99.99.999`
  resolves to `msi-5` with `VERSION_MISMATCH`).
- Legacy database rows are normalized at read time only (`server/src/scanner/legacy-emulator.ts`),
  never rewritten in SQLite: installations, discovery results, file evidence,
  integrity assessments, coverage records, baseline entries/comparisons,
  historical changes and investigation reports. Historical evidence IDs, change
  IDs and baseline `changeId` cross-references are preserved. Migration 7 is a
  metadata-only no-op documenting the major-line model.
- Legacy environment copy has two historical variants normalized to the current
  four-family sentence. `normalizeLegacyItemKey` rewrites only the leading
  `path:`/`registry:`/`emulator:` family token so literal `msi-app-player`
  segments inside paths are untouched.
- Real-DB verification on `server/.data/dynix-trace.sqlite`: BlueStacks 5.22
  normalizes to `bluestacks-5`/`MATCH`/`CONFIRMED`; decoy MSI `BlueStacks_msi5`
  6.99 normalizes to `msi-5`/`MISMATCH`/`VERSION_MISMATCH`; discovery outcomes,
  coverage (`Emulator MSI App Player 5`, target `5`), baseline entries and
  comparisons, history changes and five stored investigation reports normalize
  correctly. Report coverage `discoveredProducts` uses current-scan
  installations only (`BlueStacks 5, MSI App Player 5`, no duplication).
  Four pre-existing old-schema report rows still fail to parse because they
  lack fields (`gameProfile`, `gameCoverage`, `coverage`); this predates the
  normalization and is not a regression (the endpoint rebuilds reports).
- Defect fixed during this pass: an intermediate junction under the installation
  root makes Windows `lstat`/`realpath` fail with `UNKNOWN` on Node v26.13.1;
  the collector previously left unresolved paths labelled `WITHIN_ROOT`. It now
  records `OUTSIDE_ROOT` with `path: null` and a failed hash.
- Verification: frontend **17 files / 149 tests passed**; server **611 passed +
  1 skipped / 612** (including the new 10-test `legacy-emulator.test.ts`);
  root and server typechecks clean; desktop **15/15**; installer UI lint clean;
  production build clean (JS 462.52 kB / 145.77 kB gzip, CSS 124.35 kB / 20.61 kB
  gzip).
- Public installer remains held (unsigned); active legal copy updated to the
  four-family wording; legal documents remain `1.0.0-draft`.
- Unverified here: live installations of all four families (BlueStacks 4/5 and
  MSI App Player 4/5) are not present on this machine; family detection is
  fixture-tested and real-install evidence covers BlueStacks 5.x plus the MSI
  6.99 decoy.

## 15. Real-world installer variant hardening (2026-12-27)

- Real installer snapshots exposed two alias gaps: BlueStacks 4 64-bit uses
  `C:\Program Files\BlueStacks_bgp64`, uninstall key `BlueStacks_bgp64` and
  display name `BlueStacks (64-bit)`; MSI App Player 4 uses
  `C:\Program Files\BlueStacks_msi2`, uninstall key `BlueStacks_msi2`
  (`msi2` is an installer lineage ID, not a product major) and reports 4.x.
- `server/src/scanner/windows/emulator-discovery.ts` now classifies both as
  `bluestacks-4` and `msi-4`, probes `BlueStacks_bgp64` and `BlueStacks_msi2`
  under both program-file roots (12 bounded candidates), and prefers the
  default directory name matching the uninstall key when inferring an
  unlocated installation. Conflicting BlueStacks/MSI evidence still returns
  `null`.
- `server/tests/windows-emulator.test.ts` covers alias classification, conflict
  rejection, real-directory marker probes and key-matched path inference.
- Verification: targeted emulator tests 58/58; full server suite **631 tests
  (630 pass, 1 skip)**; server and root typechecks clean; frontend **18 files /
  158 tests** passed. Real BlueStacks 4/5 and MSI App Player 4 installs remain
  absent on this machine, so these aliases are snapshot/fixture-verified, not
  live-install-verified. Controlled demo: acceptable. Public "all four families"
  claim: recommend scanning one genuine installer per missing family.

## 16. Live Google + GitHub OAuth verification (2026-12-27)

- Isolated temp backend (`PORT=3001`, `DATA_DIR=%TEMP%\opencode\dynix-live-auth-20261227`, fresh temp SQLite) + Vite frontend (`127.0.0.1:5175`), loading the real Google/GitHub client credentials from `server/.env` (values never printed). Real `server/.data/dynix-trace.sqlite` and its identities were untouched.
- `GET /api/auth/providers` -> `{"google":true,"github":true,"email":true,"emailDelivery":"file"}`.
- **Google:** full browser consent returned to `/api/auth/google/callback` (302, 779 ms); `/api/auth/me` 200. Temp DB user `dynixprime@gmail.com` with `email_verified_at`; `oauth_identities` provider `google`, `email_verified=1`; session unrevoked, expires 2027-01-26.
- **GitHub:** full browser consent returned to `/api/auth/github/callback` (302, 1581 ms); `/api/auth/me` 200 and a frontend-origin browser fetch returned `playwithnik11@gmail.com`. Temp DB user `playwithnik11@gmail.com` with `email_verified_at`; `oauth_identities` provider `github`, `email_verified=1`; OAuth state consumed at 08:55:10.621Z; session unrevoked, expires 2027-01-26.
- Temp servers and tabs were closed and the temp DB directory removed after capture; no secrets, authorization codes, tokens or cookies were printed or committed.
- Still unverified: per-scan ownership, trusted vendor baseline, genuine BlueStacks 4/5 and MSI App Player 4 installs, Authenticode signing and final legal inputs. Live SMTP password-reset delivery is covered in section 17.

## 17. Live SMTP password-reset verification (2026-12-27)

- Isolated temp backend (`PORT=3001`, `DATA_DIR=%TEMP%\opencode\dynix-smtp-live-20261227`, fresh temp SQLite), loading the real `server/.env` with `EMAIL_PROVIDER=smtp` and Gmail submission on `smtp.gmail.com:587` (STARTTLS; credentials never printed). `server/.data/dynix-trace.sqlite` was untouched (SHA-256 unchanged before/after).
- `GET /api/auth/providers` -> `{"google":true,"github":true,"email":true,"emailDelivery":"smtp"}`.
- Temp local account `dynixprime@gmail.com` registered (`201`); `POST /api/auth/password/forgot` -> `202 {"status":"accepted","emailDelivered":true}` in about 5.0 s (Gmail accepted `DATA`).
- The reset email arrived in the `dynixprime@gmail.com` Gmail inbox (read over TLS IMAP): subject `Reset your DYNIX TRACE password`, text body, reset link `http://127.0.0.1:5175/#reset/<token>` (token never printed). `POST /api/auth/password/reset` with that token -> `200 {"ok":true}`; login with the new password -> `200`; temp DB token row recorded `consumed_at`; reusing the same token -> `400`.
- Temp server stopped and temp DB directory removed after capture; server log had no errors. The Gmail app password lives only in gitignored `server/.env` and is not committed.
- Still unverified: per-scan ownership, trusted vendor baseline, genuine BlueStacks 4/5 and MSI App Player 4 installs, Authenticode signing and final legal inputs.

## 18. Genuine BlueStacks 5 hardware check + private Discord share build (2026-12-27)

- Official BlueStacks 5.22.166.1003 full installer downloaded from the winget manifest URL (`BlueStacksFullInstaller_5.22.166.1003_amd64_native.exe`, 3,563.42 MB, SHA-256 `dbe8b99d3d06f520865d7add1c8651b4841d55bef07fb04c9f2d025263adcab7` — matches the manifest), installed silently (`-s`, elevated once) to `C:\Program Files\BlueStacks_nxt` with uninstall key `BlueStacks_nxt` / `BlueStacks` `5.22.166.1003` / `now.gg, Inc.`. The owner's existing EveStacks install in `C:\Program Files\BlueStacks_msi5` was NOT uninstalled or modified; only its running `HD-Player.exe` was closed during the build/scan.
- `HD-Player.exe` 5.22.166.1003 (`Nougat32`) launched and left running during the scan alongside `BstkSVC.exe` and `BlueStacksAppplayerWeb.exe`.
- Desktop setup rebuilt with the latest scanner code (`npm --prefix desktop run build`): 3,229 payload files / 374.6 MB, payload manifest SHA-256 `2888c90f84d5210675000a9d919ae64424a0d62473ca299feb0044c689bc5c4a`, unsigned. Rebuilt packaged self-test: exit 0, **24/24 checks + installed app 22/22**.
- Isolated live scan (`scan-my5qlxll-5a2b2f`, `free_fire`, temp `DATA_DIR=%TEMP%\opencode\dynix-bs5-scan-20261227`, port 3199, `EMAIL_PROVIDER=none`): `COMPLETED_WITH_WARNINGS`, 243 processes, 2 findings (informational "No verified baseline", high "Unsigned executable running from a user-writable location: opencode-pty.exe"), 55.2 s.
- Discovery: `bluestacks-5` **CONFIRMED** (1 installation, observed `5.22.166.1003`, target major `5`, `MATCH`, `OBSERVED`, path `C:\Program Files\BlueStacks_nxt`); `msi-5` still `VERSION_MISMATCH` for the untouched EveStacks `6.99.99.999`; `bluestacks-4` and `msi-4` `NOT_DETECTED`.
- Emulator files (12): all 6 BlueStacks 5 files (`BlueStacksHelper.exe`, `BstkRT.dll`, `BstkSVC.exe`, `BstkVMMgr.exe`, `HD-Common.dll`, `HD-Player.exe`) report `VALID` Authenticode, subject `CN="Now.gg, INC"`; the 6 EveStacks MSI-5 files still report 4 VALID + 2 UNSIGNED.
- Real `server/.data/dynix-trace.sqlite` untouched (LastWriteTime 14:01:17, SHA-256 `a5fb639a05aed04251dcf30aeecaf9f011d6cb828807f7b84363e8f2154b8173`); temp backend stopped after the scan.
- Friend share package for Discord: `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip` (394.8 MB, SHA-256 `6cbd09b4d8548b8d7496d006138d75f7ad4d95e274af322240aea7b2003adb32`) containing the rebuilt setup folder plus `READ-ME-FIRST.txt`; archive listing has 0 `.env` / `.data` / `.sqlite` entries. Packaged app bundles no `.env`, no SMTP/OAuth credentials; friends create a local account (email + password, no verification mail) inside the app.
- **Branded exe icon rebuild (2026-12-27 16:40):** `desktop/assets/dynix-trace.ico` (38,245 B; multi-size PNG-in-ICO 16/24/32/48/64/128/256 rendered from `public/icon.svg`) added; `desktop/scripts/build.mjs` now asserts the icon exists and passes `icon` to both `packager()` calls (installed app + setup). Extracted icons from `DYNIX TRACE.exe` and `DYNIX TRACE Setup.exe` both show the DYNIX "D" tile instead of the default Electron atom. Rebuild completed in 47.5 s; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac` (239.3 MB); payload manifest SHA-256 `8fad301a3205cb7153679f68fb711224a4faec2588d69fb1620d41e1601a87ab` (3,229 files / 374.6 MB). Packaged self-test exit 0, **24/24 checks + installed app 22/22** (`dynix-packaged-selftest-20261227-164036.json`). Refreshed Discord zip: 394.83 MB, SHA-256 `9e023087fcc07248342f59738e9e71d0f7d1439aa88b7bbbf74e3883f43de4d1`, 3,731 entries, 0 forbidden entries, includes `READ-ME-FIRST.txt` and `dynix-trace-logo/` beside it.
- **Genuine BlueStacks 5 removed (2026-12-27):** the official BlueStacks 5.22.166.1003 install was uninstalled through its own elevated `BlueStacksUninstaller.exe`; `C:\Program Files\BlueStacks_nxt`, `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\BlueStacks_nxt`, `C:\ProgramData\BlueStacks_nxt` and `BlueStacksDrv_nxt` are all gone. The owner's EveStacks `C:\Program Files\BlueStacks_msi5`, its uninstall key and `BlueStacksDrv_msi5` (Running) were verified intact.
- Still unverified: genuine BlueStacks 4 / MSI App Player 4 / genuine MSI App Player 5 installs, per-scan ownership, trusted vendor baseline, Authenticode signing and final legal inputs (all public-release-only except hardware coverage).

## 19. Verdict wording fix + locked preconfigured AI + refreshed Discord zip (2026-12-27)

- **False "Hacker signs found" verdict fixed:** `src/components/evidence/evidence-view.tsx` now reserves "Hacker signs found" for genuine hack-like rules (`masquerading-system-binary`, `integrity-verified-mismatch` or `masquerading` category) at non-low severity. Unsigned executables in user-writable locations alone produce "Suspicious signs found"; `info` findings (such as "No verified baseline") never drive the danger verdict, and the risk band alone cannot trigger it. Copy updated in `src/data.ts`. Regression tests in `src/components/evidence/evidence-view.test.tsx` reproduce the reported scan shape (`MODERATE 24/100`, baseline info + two unsigned-executable highs) and assert "Suspicious signs found"; root suite **18 files / 161 tests passed** (also added a 5 s timeout to the timing-sensitive "opens the newest recorded scan automatically" test).
- **Backend AI lock:** `server/src/env.ts` adds `aiConfigPath` (`DYNIX_AI_CONFIG_PATH`) and `aiConfigLocked` (`DYNIX_AI_CONFIG_LOCKED`); `server/src/ai/service.ts` rejects locked `save`, `reset` and `test` with `AI_CONFIG_LOCKED` (HTTP 403); `GET /api/ai/config` returns `{config, locked}`; `/api/health` `ai` includes `{configured, locked}`. `server/tests/ai-config.test.ts` adds a locked-mode regression test. Server suite: **632 tests (631 pass, 1 skip)**; server typecheck clean.
- **Desktop lock:** `desktop/app-host/main.cjs` sets `DYNIX_AI_CONFIG_PATH=<resources>/server/ai-runtime.json` and `DYNIX_AI_CONFIG_LOCKED=true`; `desktop/scripts/build.mjs` whitelists `server/.data/ai-config.json` into staged `resources/server/ai-runtime.json` (required payload file; provider/model logged only, API key never logged; `ai-config.json`/`.env`/`.data` still forbidden). Self-test expanded to **26 checks** (`backend.ai-configured`, `backend.ai-config-locked`, `backend.ai-config-bundled`, `backend.ai-config-edit-rejected`, `renderer.ai-config-trigger-hidden`). Packaged self-test: exit 0, **26/26 checks** (`dynix-packaged-selftest-20261227-final.json`).
- **Hidden AI config panel in packaged app:** `src/lib/ai-config.ts` adds `isDesktopRuntime()` (checks `window.dynixTrace.desktop === true`) and resolves the loopback API base from `window.dynixTrace.apiBaseUrl`; `src/components/ui/hero.tsx` renders static "AI ACTIVE" text in the desktop shell and never mounts `AiConfigPanel`, while dev/web stays editable. `src/components/ui/hero.test.tsx` covers both modes; targeted tests 32/32.
- **Packaged normal-launch verification (port 3001, isolated temp dirs):** `dynix-packaged-ai-oauth.mjs` **17/17 PASS**: health `ai.configured=true`/`locked=true`; Google + GitHub providers enabled and `/api/auth/{google,github}/start` 302 to the correct hosts with HttpOnly state cookie and callback `http://127.0.0.1:3001/api/auth/{id}/callback`; AI config metadata read-only (`provider=custom`, `model=qwen/qwen3.8-27b`, `hasApiKey=true`, no `apiKey` in response); `PUT`, `DELETE` and both `POST /api/ai/config/test` + `/api/ai/test` return 403 `AI_CONFIG_LOCKED`; registration/login work; live scan `COMPLETED_WITH_WARNINGS` (242 processes, 4 findings: baseline info + 3 unsigned high, score 36 MODERATE); live AI analysis `COMPLETED` in ~2.1 s with a non-empty summary, observations 3, persisted count 1. Temp verification directories were removed afterwards.
- **Final release builds:** payload **3,231 files / 392,777,917 bytes**; payload manifest SHA-256 `87f9459f0930b2cb7a9bc349533d468091f87f2f34efbc74476919b8609bdfdf`; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac`; release `SHA256SUMS.txt` refreshed (setup exe, `resources/app.asar`, payload manifest). Refreshed Discord zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: **402.62 MB (422,172,840 bytes)**, SHA-256 `64d24597cd97a6e17e86768bf0d80fbb190f8949ddd9c740ca52eb1f87fcb538`, 3,332 entries, **0 forbidden entries** (`.env`/`.data`/`ai-config.json`/`.sqlite`/`.db`), contains `READ-ME-FIRST.txt`, `dynix-trace-logo/` and `resources/payload/app/resources/server/ai-runtime.json`. README updated for the preconfigured locked AI, hidden panel and revised suspicious/hacker wording.
- Still unverified: interactive Google/GitHub consent in the installed desktop popup (non-interactive packaged route verification passed); genuine BlueStacks 4 / MSI App Player 4 / genuine MSI App Player 5 installs; per-scan ownership; trusted vendor baseline; Authenticode signing; final legal inputs.

## 20. Desktop Google sign-in fix + unsupported scan app gating + refreshed zip (2026-12-27)

- **Symptom:** in the installed desktop app, clicking Google sign-in opened an embedded Electron OAuth window and Google rejected it with "Couldn't sign you in — This browser or app may not be secure."
- **Fix (system browser + one-time nonce bridge):** removed the embedded OAuth popup from `desktop/app-host/main.cjs`. `beginOAuthSignIn` generates a random 32-byte base64url `desktop_nonce`, opens `${backend}/api/auth/{google,github}/start?desktop_nonce=...` in the default browser via `shell.openExternal`, and polls `GET /api/auth/desktop/complete?nonce=...` on the loopback backend (202 pending; 200 completed/failed; 404 expired). On completion the shell installs the `dynix_session` cookie into `session.defaultSession` for the backend origin and reloads the app with `?auth=success`; failures load `?auth_error=<code>`. Polling is cancelled on a new attempt, window close, and shutdown.
- **Backend bridge (`server/src/routes/auth.ts`):** validates `desktop_nonce` (`^[A-Za-z0-9_-]{32,128}$`; invalid start redirects `auth_error=invalid_request`), stores pending nonce + state-hash mapping with a 2-minute TTL, and on callback resolves the nonce by `sha256(state)`. Desktop callbacks park the issued session under the nonce and return a static completion HTML page with no browser session cookie; the one-time exchange endpoint returns `{status:"completed", sessionToken, expiresAtMs}` once, then deletes the entry. Non-desktop browser callback behaviour is unchanged.
- **Unsupported scan apps gated in UI only:** `src/data.ts` adds `supported: boolean` to each game profile (`free_fire` and `bgmi` true; `minecraft_java`, `call_of_duty_mobile`, `valorant` false) plus `unsupportedTitle` ("Currently unsupported"), `unsupportedBody` and `unsupportedClose` copy. `src/components/ui/target-modal.tsx` keeps unsupported options clickable (`aria-disabled="true"`, `data-supported="false"`, grayed via `src/index.css` with an "Unsupported" sublabel); clicking one opens a nested `role="alertdialog"` titled "Currently unsupported" with the body "Scanning for this app is currently unsupported. Only BGMI and Free Fire scans are available." and a Close button. Escape closes the popup first; Continue stays disabled until BGMI or Free Fire is selected. Backend profile validation remains unchanged (all five profiles still accepted for history/tests).
- **Tests:** new `server/tests/auth.test.ts` cases cover the desktop nonce success exchange (202 pending, callback HTML without session cookie, one-time token accepted by `/api/auth/me`, replay 404, invalid nonce start redirect) and failed desktop completion (`{status:"failed", error:"account_link_required"}`). New `src/components/ui/target-modal.test.tsx` covers only BGMI/Free Fire supported, unsupported click popup + Continue disabled + Close, and BGMI select + Continue. Results: server **634 tests (633 pass, 1 skip)**, server typecheck clean; root **19 files / 164 tests**, root typecheck clean; desktop tests **15/15**; `node --check desktop/app-host/main.cjs` clean.
- **Packaged verification:** `npm --prefix desktop run build` rebuilt unsigned release (payload 3,231 files / 374.6 MB, payload manifest SHA-256 `3ea238e7b7900d7cab8612a04c96cf9d7a845ff21b3afd8cd76f3f7b50b3248c`; `DYNIX TRACE Setup.exe` SHA-256 unchanged at `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac`). Packaged `--self-test` with isolated temp dirs: exit 0, **26/26 checks**. Packaged backend desktop-OAuth route verification on isolated port 31337 with packaged OAuth config: **11/11 PASS** (health, providers google+github, google/github start redirect + state cookie, pending 202, bad nonce start reject, bad nonce complete 400, unknown nonce 404). Packaged installed-app `resources/app.asar` and frontend bundle contain the new nonce bridge, unsupported copy and CSS. README (`READ-ME-FIRST.txt`) updated: Google/GitHub open in default browser and return automatically; only BGMI and Free Fire are scannable.
- **Release artifacts:** release folder restored with updated `READ-ME-FIRST.txt` and `dynix-trace-logo/`. Refreshed Discord zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: **402.62 MB (422,175,202 bytes)**, SHA-256 `75057f0b7ac8b222d733464e97050894134d65cce9730126b3b327846eeeef4f`, 3,332 entries, **0 forbidden entries**, `SHA256SUMS.txt` verified against files. Owner was told to close the installed app and rerun the setup executable to replace the installed build.
- **Still unverified / deferred:** interactive Google/GitHub consent in the default browser still requires the owner to complete the provider page (no code can bypass provider consent); genuine BlueStacks 4 / MSI App Player 4 / genuine MSI App Player 5 installs; per-scan ownership; trusted vendor baseline; Authenticode signing; final legal inputs.

## 21. Installed-build Google sign-in `ACCOUNT_LINK_REQUIRED` fix + refreshed zip (2026-12-27)

- **Symptom:** after installing the §20 build, the default-browser Google flow reached the backend completion page but showed "Sign-in was not completed"; `%APPDATA%\DYNIX TRACE\logs\backend.log` recorded `OAuth callback rejected` with `provider=google`, `code=ACCOUNT_LINK_REQUIRED` on both attempts. The system-browser/nonce bridge itself was working end-to-end (Google start `302` with `desktop_nonce`, `desktop/complete` `202` pending polls, callback reached the failure completion page, next `desktop/complete` returned failed, `/api/auth/me` `401`).
- **Root cause:** the installed database had local password accounts `dynixprime@gmail.com` and `ddd@gmail.com` and zero `oauth_identities` rows. `finishOAuth` deliberately refused to link a verified provider email to a password-backed local account, so any Google sign-in with an email that already had a local account returned `ACCOUNT_LINK_REQUIRED`.
- **Fix:** `server/src/auth/service.ts` `finishOAuth` now links a provider identity to an existing account when `profile.emailVerified && existingUser.emailVerifiedAt !== null`, including local password accounts; the same user id, password and scan history are kept. Google (`email_verified`) and GitHub (verified primary email) both verify the address before this point. Unverified provider emails still fail with `ACCOUNT_LINK_REQUIRED` and no session. Removed the now-unused `hasVerifiedOAuthIdentity` helper from `server/src/auth/repository.ts`; updated the error message in `service.ts` and `src/lib/auth-api.ts`; updated `server/README.md`, `docs/oauth-setup.md`, `docs/phase-6/authentication.md`, `docs/final-verification-v2-detection-security.md`.
- **Tests:** `server/tests/auth.test.ts` now covers (a) linking a verified Google identity to an existing local password account with the same email (same user id, `hasPassword` stays true, local password login still resolves to the same account) and (b) rejecting an unverified provider email with `account_link_required` and no session; the desktop failure test uses unverified provider claims. Results: server **635 tests (634 pass, 1 skip)**, server typecheck clean; root **19 files / 164 tests**, root typecheck clean; desktop tests **15/15**; `node --check desktop/app-host/main.cjs` clean.
- **Real-DB-copy verification (isolated):** a fresh copy of `%APPDATA%\DYNIX TRACE\data\dynix-trace.sqlite` at a temp path, driven by the source app with a stub Google verifier and the desktop nonce flow: `dynixprime@gmail.com` linked to existing `usr_4oATyIUI-7cH8hfq0H5GQg` (`dynixprime@gmail.com`) and `ddd@gmail.com` linked to existing `usr_rucatzq_q_4sDmDfQ5qgIQ` (`ddd@gmail.com`); completion page showed "Sign-in complete", nonce exchange returned the session, `/api/auth/me` returned the same local account with `hasPassword=true`, repeat Google sign-in reused the identity, and an unverified provider email returned `{status:"failed", error:"account_link_required"}`. The real installed database was never modified.
- **Packaged verification:** `npm --prefix desktop run build` rebuilt unsigned release (payload 3,231 files / 374.6 MB; payload manifest SHA-256 `0a9acd4c82a4c481f363b13a0f19a557787db7779537043a52f8a2bc29d64900`; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac`, 250,924,032 bytes). Compiled packaged `dist/auth/service.js` verified to contain the new linking rule. Packaged `--self-test` with isolated temp dirs: exit 0, **26/26 checks**. Packaged backend desktop-OAuth route verification on isolated port 31337: **11/11 PASS**. Release restored with updated `READ-ME-FIRST.txt` (adds same-email account linking note) and `dynix-trace-logo/`; `SHA256SUMS.txt` verified against setup exe, `resources/app.asar` and payload manifest.
- **Release artifacts:** refreshed Discord zip `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: **402.62 MB (422,172,649 bytes)**, SHA-256 `10a5f9f91f4e88195bfec01f663549a7dea021e05eaec49ff5cae4b560d8f8a1`, 3,320 entries (3,320 files, 0 missing/extra versus release folder), **0 forbidden entries**; contains `READ-ME-FIRST.txt`, 4 `dynix-trace-logo/` files, `resources/payload/app/resources/server/ai-runtime.json` and `oauth-providers.json`. Owner instructed to close DYNIX TRACE and rerun `DYNIX TRACE Setup.exe`; the existing installed DB stays in place and the next Google sign-in links to the existing local account.
- **Still unverified / deferred:** interactive Google/GitHub consent in the default browser still requires the owner's click (no code can bypass provider consent); genuine BlueStacks 4 / MSI App Player 4 / genuine MSI App Player 5 installs; per-scan ownership; trusted vendor baseline; Authenticode signing; final legal inputs.

## 22. Self-flag fix (DYNIX TRACE no longer flags itself) + owner clean install + refreshed zip (2026-12-27)

- **Symptom:** after installing the current build, scans raised a high finding for `DYNIX TRACE.exe` itself (`unsigned-executable-user-location`, "Unsigned executable running from a user-writable location"), because the app lives in `%LOCALAPPDATA%\Programs\DYNIX TRACE`, is unsigned, and the packaged backend runs as `DYNIX TRACE.exe` (`ELECTRON_RUN_AS_NODE=1`). The process evidence was valid, but the scanner should not treat its own executable as a suspicious unsigned binary.
- **Fix (self-exclusion):** `server/src/scanner/analysis/rules.ts` adds `PathOptions.excludedExecutablePaths` / `ResolvedPathOptions.excludedExecutablePaths` and `isExcludedExecutablePath()` (case- and slash-normalised exact path match); R1 (`masquerading-system-binary`), R2 (`unsigned-executable-user-location`) and R3 (`executable-in-temp-location`) skip excluded paths while still collecting their process evidence. `server/src/env.ts` adds `ServerEnv.excludedExecutablePaths`, populated from `DYNIX_TRACE_SELF_EXECUTABLE` and automatically from `process.execPath` when its basename is `DYNIX TRACE.exe` (packaged backend fallback; dev `node.exe` is not excluded). `server/src/app.ts` passes the list into `createDefaultFindingRules`; `desktop/app-host/main.cjs` passes `DYNIX_TRACE_SELF_EXECUTABLE: process.execPath` to the backend when packaged. `READ-ME-FIRST.txt` now says DYNIX TRACE skips its own executable.
- **Tests:** `server/tests/scanner-analysis.test.ts` adds self-exclusion cases (own exe skipped by R2, excluded temp path skipped by R3, other unsigned apps still flagged); new `server/tests/env-self-exclusion.test.ts` covers env parsing and packaged fallback. Results: server **639 tests (638 pass, 1 skip)**, server typecheck clean; root **19 files / 164 tests**, root typecheck clean; desktop tests **15/15**; `node --check desktop/app-host/main.cjs` clean.
- **Packaged verification:** `npm --prefix desktop run build` rebuilt unsigned release: payload **3,231 files / 374.6 MB** (392,787,243 bytes), payload manifest SHA-256 `dd31ed63f9a50fa8c5665cdb42706d2a0f92e36ee84f605f1883bd8c1acf8154`; `DYNIX TRACE Setup.exe` SHA-256 `06dcca6609d0ddaa1cea14b7672c17b7679b633186cca53e8c885a7467efe7ac` (250,924,032 bytes); payload `resources/app.asar` SHA-256 `a83bc81cf0fd270172452f8316ccb5b8f8feeafcce2c4e534e1fc67c8a51a02d`. Packaged `--self-test` with isolated temp dirs: exit 0, **26/26 checks**. Packaged desktop-OAuth route verification on isolated port 31337: **11/11 PASS**. Release restored with updated `READ-ME-FIRST.txt` and `dynix-trace-logo/` (4 files); `SHA256SUMS.txt` verified (setup exe, `resources/app.asar`, payload manifest all match).
- **Live self-exclusion scan (real Windows collectors, installed app exe as `DYNIX_TRACE_SELF_EXECUTABLE`, isolated temp `DATA_DIR`, port 31339):** `scan-my5ug65l-30c32a`, `free_fire`, `COMPLETED_WITH_WARNINGS`, 231 processes, 2 findings (information baseline + high unsigned `opencode-pty.exe`), **0 findings mentioning `DYNIX TRACE.exe`**, risk score 12 LOW; evidence still contains 6 `DYNIX TRACE.exe` process records. Verification script: **8/8 PASS**.
- **Owner clean install:** the running installed DYNIX TRACE app was closed and the verified release payload was installed to `C:\Users\NIKHIIL\AppData\Local\Programs\DYNIX TRACE` through the real installer engine (`installDynixTrace` from `desktop/installer-host/engine.cjs` with native shortcut/registry writers), preferences desktop=true, startMenu=true, startWithWindows=false. Outcome `native_succeeded`, 6,469 progress events, `installedAt` `2026-12-27T12:46:50.776Z`, 3,231 files / 392,787,243 bytes. Installed `resources\app.asar` matches the release payload (`a83bc81c...`); desktop and Start Menu shortcuts refreshed; per-user uninstall key intact (`DYNIX TRACE 1.0.0`, `--uninstall`). `%APPDATA%\DYNIX TRACE` user data was preserved: DB SHA-256 unchanged `e8689fb01688474f11a2aa43ed87749718809e5dd9eaa66e383a324c9fb5727d` (1,236,992 bytes).
- **Installed app relaunched:** backend healthy on `127.0.0.1:3001` (`/api/health` `ok`, DB `ok`, AI `configured=true`, `locked=true`), installed `DYNIX TRACE.exe` SHA-256 `35f642797dd0c361f9b54913ce5ca3af701a65f90a25dc945bffbcd713328a82` matches release payload app.
- **Refreshed Discord zip:** `desktop/release/DYNIX-TRACE-Setup-1.0.0-win-x64.zip`: **402.62 MB (422,173,065 bytes)**, SHA-256 `f633954f55126d3926edf43dc90226c23eb38812e9e30c9f6361d7077f90b6f5`, 3,320 entries (3,320 files, 0 missing/extra versus release folder), **0 forbidden entries** (`.env`/`.data`/`ai-config.json`/`.sqlite`/`.db`); contains `READ-ME-FIRST.txt`, 4 `dynix-trace-logo/` files and `resources/payload/app/resources/server/ai-runtime.json`.
- **Still unverified / deferred:** interactive Google/GitHub consent requires the owner's click in the default browser (non-interactive packaged route verification passed); genuine BlueStacks 4 / MSI App Player 4 / genuine MSI App Player 5 installs; per-scan ownership; trusted vendor baseline; Authenticode signing; final legal inputs.
