# Phase 5 — Minimal Cinematic Loading Screen

Date: 2026-07-20
Status: **COMPLETE**

> **Update (Phase 5b — sign-in screen)**: the splash now stays up for a
> **2.2 s** cinematic floor, it is **unmounted** after the fade (so nothing of
> it can stay visible on the home page), and it is followed by the **Google
> sign-in screen** — see `docs/phase-5/PHASE_5_SIGN_IN_SCREEN.md`.

---

## 1. What was inspected first

| Question | Answer |
|---|---|
| Framework / entry | React 19 + Vite 8 + TypeScript; entry `src/main.tsx` → `src/App.tsx` |
| Routing / init flow | hash router inside `App.tsx` (`#`, `#console`, `#evidence[/<id>]`, `#docs`); the scene background is mounted once outside the router |
| The original DYNIX logo | **`src/components/ui/monogram.tsx`** (the in-app DYNIX mark + its gradient defs) and the app icon `public/icon.svg` — reused, not redrawn |
| Design tokens / global styles | `src/index.css` — Tailwind v4 `@theme` (`--font-sans`, `--font-mono`), the global `prefers-reduced-motion` rule and the existing keyframes |
| Existing splash / loading | none — the app rendered immediately |
| Phase 4 integration points | `App.tsx` is the only place that decides what is on screen; the Phase 4 views (hero, console, evidence, docs) were left untouched |
| Tests / build | `vitest run`, `npm run typecheck`, `npm run build` (root) and `npm test` (server) |

## 2. Files created or modified

**Created**
- `src/components/ui/loading-screen.tsx` — the screen (logo + bar, nothing else).
- `src/components/ui/loading-screen.test.tsx` — 4 behaviour tests.

**Modified**
- `src/App.tsx` — the boot state, the code-split route views and the
  integration of the screen.
- `src/index.css` — two keyframes (`dynix-load-logo`, `dynix-load-sweep`).
- `index.html` — a `<link rel="preload">` hint for the web fonts.

No dependency was added, no existing view was redesigned, and no Phase 4
behaviour was touched.

## 3. Visual design

- **Background** **black (`#000000`)**, full viewport, no gradient, no
  particles, no animated background, no cards, no borders, no panels.
- **Wordmark** the full brand name **"DYNIX"** (`BRAND` from `src/data.ts`,
  the same string the hero shows), centred in the viewport, `font-semibold
  tracking-[0.42em]`, white at 90 % with a restrained opacity breathing
  animation (0.5 → 1 → 0.5 over 2.6 s). The separate "D" monogram is
  **not** shown on the startup screen.
- **Progress bar** a 2 px rounded bar directly under the wordmark, centred and
  aligned with it, `w-40 sm:w-52 max-w-[52vw]`, a translucent `bg-white/10`
  track and a muted white `bg-white/80` indicator with rounded ends.
- **Nothing else** — no heading, no subtitle, no percentage, no status text,
  no buttons, no icons, no Google Login.

## 3a. The loading time is used to load the app

The splash is not an idle animation — it is the window in which the heavy
work happens:

- **The views are code-split.** `hero`, `console-view`, `evidence-view` and
  `docs-view` are loaded with `React.lazy` + `Suspense`, so their chunks are
  fetched while the splash is up instead of blocking the first paint.
- **The splash steps aside only when the app can really be shown.** The boot
  gate waits for two real signals: the current route's chunk has resolved
  (`RouteReady`) **and** `document.fonts.ready` has resolved. There is no
  pretend progress and no fixed delay.
- **The fonts are preloaded** (`<link rel="preload" as="style">` for the
  Google Fonts stylesheet) so the typography is ready with the splash.
- **The WebGL scene** (`SceneBackground`) is mounted immediately, so the
  shader compiles during the splash instead of after it.

**Measured effect (production build)**

| Bundle | Before | After |
|---|---|---|
| Entry JS | 678.30 kB (199.11 kB gzip) | **408.85 kB (130.68 kB gzip)** |
| `evidence-view` chunk | in the entry | 129.63 kB (22.99 kB gzip), loaded lazily |
| `hero` chunk | in the entry | 63.44 kB (30.29 kB gzip), loaded lazily |
| `console-view` chunk | in the entry | 33.36 kB (9.65 kB gzip), loaded lazily |
| `docs-view` chunk | in the entry | 8.77 kB (2.40 kB gzip), loaded lazily |

The initial payload is ~40 % smaller; the heavy screens now arrive during the
splash instead of delaying the first paint.

## 4. Functional behaviour — indeterminate, and honest about it

- The bar is **indeterminate**: the application has no measurable
  initialization percentage, so it must not pretend to have one. The test
  asserts that the screen contains no digit and no `%`.
- The screen is dismissed on **real** signals: the current route's chunk is
  loaded and `document.fonts.ready` has resolved. It is not a fixed delay.
- **Both signals have a deadline.** A hanging font request (a blocked CDN, a
  lost connection) or a route chunk that cannot be fetched would otherwise
  keep the startup screen up forever — a real defect this phase found while
  rendering the screen in a headless browser. The fonts have 1.2 s, the route
  chunk 3 s.
- A **2.2 s floor** (`MIN_BOOT_MS = 2200`) gives the splash a deliberate,
  cinematic presence instead of a one-frame flash. The floor is measured from
  the **first paint**, not from the arrival of the signal, so a slow signal
  never extends the wait: the splash is gone at 2.2 s in the normal case and
  at the latest 3 s.
- Both timers are cleared on unmount, and the boot state changes only when a
  real signal arrives, so there is no unnecessary re-rendering.
- The splash is **removed from the tree** when the boot ends: `App.tsx` renders
  it inside an `AnimatePresence` and the exit animation is followed by a real
  unmount. The earlier `visible` prop (a screen that stayed in the DOM with
  `pointer-events-none`) was removed, so no invisible overlay can ever sit on
  top of the interface and swallow a click.

## 4a. What follows the splash

The splash is the first of the two Phase 5 screens. The second one is the
**Google sign-in screen**, which gates the application: the splash → the
sign-in screen → the home screen. The sign-in screen is an overlay, so the
home screen is already loaded in the background when the user signs in.
Details: `docs/phase-5/PHASE_5_SIGN_IN_SCREEN.md`.

## 5. Application integration

`App.tsx` renders the splash as the last child of the scene provider, above
the router, inside an `AnimatePresence`:

```tsx
<AnimatePresence>
  {booting && (
    <motion.div key="boot" className="fixed inset-0 z-[100]" ...>
      <LoadingScreen />
    </motion.div>
  )}
</AnimatePresence>
```

When the boot ends, the overlay fades out (0.6 s) and is then **unmounted**,
so it cannot block the interface or be read by assistive technology.

Preserved: all routes and navigation, the Phase 4 dashboard, evidence
browser, history, findings, module status, AI interpretation and report views,
the state management, the error handling and the scene background.

**No backend authentication was implemented**: no OAuth library, no Firebase
dependency, no auth route and no backend auth code. The sign-in screen keeps
the session locally in `sessionStorage`; the identity provider round trip is
the next phase.

## 6. Performance and accessibility

- The animation is pure CSS (two keyframes), so it costs no JavaScript and no
  extra render.
- The global `prefers-reduced-motion: reduce` rule already neutralises every
  animation in the project, so the logo and the bar stop moving automatically
  for users who ask for reduced motion.
- The screen is `fixed inset-0`, so it cannot cause a layout shift, and it
  contains no scrollable content.
- `role="status"` with an `aria-label` announces the loading state without
  adding any visible element.
- The logo is the project's existing inline SVG — no extra network request and
  no new asset to load.

## 7. Validation (all executed)

| Check | Result |
|---|---|
| `npm run typecheck` (root) | clean |
| `npm run build` (root) | success — JS 438.80 kB (139.58 kB gzip) + four lazy view chunks, CSS 121.15 kB (19.92 kB gzip) |
| `npm test` (server) | **568 / 568 passed**, 0 failed |
| `npx vitest run` (frontend) | **133 / 133 passed** (119 + 5 loading-screen + 6 sign-up + 4 session tests) |
| Build contains the screen | `loading-screen` in the JS bundle, `dynix-load-sweep` in the CSS |
| Dev server serves the new module | `GET /src/components/ui/loading-screen.tsx` → 200; `GET /src/components/ui/sign-up.tsx` → 200 |
| Real browser (headless Edge) | the splash is gone after the boot and the sign-in screen is rendered |
| Phase 4 still functional | the complete server suite and the complete frontend suite pass unchanged |
| No backend authentication | no OAuth/Firebase dependency, no auth route, no login API |

Note on the numbers: running the server suite *concurrently* with the
frontend suite on this machine produced 14 spurious failures (440 tests,
memory pressure with the VPN client, the backend and the dev server running).
Run alone, the server suite is 568/568. The frontend suite was executed with
`--maxWorkers=2` for the same reason.

## 8. New tests

`src/components/ui/loading-screen.test.tsx` (5 tests):

1. the screen shows the full "DYNIX" name, centred, with the thin bar, and no
   SVG mark;
2. it uses a black background and adds no card, border or shadow;
3. it does not claim a measurable percentage (no digit, no `%`);
4. it covers the whole viewport (`fixed inset-0`);
5. the wordmark carries the trailing letter-spacing compensation and the bar
   is centred under it.

`src/components/ui/sign-up.test.tsx` (5 tests) and `src/lib/session.test.ts`
(4 tests) cover the second Phase 5 screen — see the sign-in report.

## 9. Remaining issues

- The startup screen is only shown on a **full page load**; client-side
  navigation never shows it again (by design).
- The 2.2 s floor is a deliberate anti-flash choice; if a future phase wants
  a genuinely longer boot, it should be driven by a real signal (for example
  the scene shader compiling) rather than by a timer.
- The splash is a **fixed overlay**: it is a `position: fixed` element, so on a
  mobile browser with a collapsing address bar the viewport height can differ
  by a few pixels while it is up.
