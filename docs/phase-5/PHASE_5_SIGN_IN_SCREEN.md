# Phase 5b — Google Sign-In / Sign-Up Screen

Date: 2026-10-21
Status: **COMPLETE (UI + local session; the identity provider round trip is the next phase)**

---

## 1. What this phase is

The second of the two Phase 5 screens. The startup splash is the first; this
screen is the **gate between the splash and the application**:

```
splash (black, DYNIX wordmark)  →  sign-in screen  →  home screen
```

The design is the **reference design** (`sign up page prompt.txt` + the
reference screenshots): the floating gradient background, the glass pill
inputs with the rotating conic border, the glass buttons, the three-step flow
and the celebration. It is rebuilt on the project's own stack instead of being
copied verbatim:

| Reference | Here | Why |
|---|---|---|
| `framer-motion` | the project's `motion/react` | the project already uses it; a second animation runtime would be dead weight |
| `canvas-confetti` | a DOM confetti burst (72 particles, `motion`) | no new dependency for one effect |
| `class-variance-authority` | a plain size map | the project has no `cva` |
| `@/lib/utils` `cn` | the project's own `cn` (`src/lib/utils.ts`) | it exists in the project and is used |
| shadcn CSS variables (`--color-primary`, `--background`, `--foreground`) | the project's dark surface values (`rgba(0,0,0,…)` / `rgba(255,255,255,…)`) | the project has no shadcn theme |
| `EaseMize` / `MyWebApp` / a generic `Gem` logo | **DYNIX** + the project's monogram | brand consistency |
| `font-serif` (system serif) | `font-display` → **Playfair Display** | the reference screenshots use a high-contrast display serif; the font is added to the existing Google Fonts link |

## 2. Files created or modified

**Created**
- `src/components/ui/sign-up.tsx` — the sign-in / sign-up screen.
- `src/components/ui/sign-up.test.tsx` — 6 behaviour tests.
- `src/lib/session.ts` — the local session (`hasSession`, `startSession`,
  `endSession`) with a blocked-storage fallback.
- `src/lib/session.test.ts` — 4 tests.

**Modified**
- `src/App.tsx` — the sign-in gate (an overlay above the router), the
  `completeSignIn` handler, and the boot-signal deadlines.
- `src/index.css` — the glass control system (`.glass-button*`,
  `.glass-input*`, the two `@property` angles) and the `--font-display` token.
- `index.html` — Playfair Display added to the existing Google Fonts link.

No dependency was added, no Phase 4 view was changed, and the backend was not
touched.

## 3. The reference design, reproduced

- **The background** is the reference's `GradientBackground`: a full-bleed SVG
  (`viewBox 0 0 800 600`, `preserveAspectRatio="xMidYMid slice"`) with four
  blurred shapes on two floating groups (`float1` 20 s, `float2` 25 s) — an
  orange ellipse bottom-left, an indigo/violet rounded rectangle top-right, a
  crimson circle bottom-right and a dim indigo ellipse top-left. The colours
  are the DYNIX palette; the composition, the blur radii and the motion are
  the reference's. A vignette sits on top of it so the form stays the
  brightest thing on the screen.
- **The glass pill** (`.glass-input`) is the reference's control: a rounded
  pill with a translucent gradient, two inset highlights, a travelling
  highlight (`.glass-input-text-area::after`) and a **rotating conic border**
  (`.glass-input::after`, animated with the registered `--angle-1` property)
  that turns on focus. The leading icon (mail / lock / eye) and the inline
  arrow button live **inside** the pill, exactly as in the reference.
- **The glass button** (`.glass-button`) is the reference's control as well:
  the same pill treatment, the rotating border, the travelling highlight, the
  press tilt (`rotateX(25deg)`) and the soft glow underneath.
- **The logo** is the DYNIX monogram in a rounded square with the wordmark,
  top-left on a phone and top-centre from `md` up (the reference's placement).

## 4. The flow

1. **Email step** — *"Get started with Us"*, *"Continue with"*, the **Google**
   and **GitHub** buttons and the `OR` divider, then the email pill.
2. **Password step** — *"Create your password"*, *"Your password must be at
   least 6 characters long."* The email field stays visible with a floating
   label and the password field takes its place. The eye toggle appears only
   once the password is long enough to be valid.
3. **Confirm step** — *"One Last Step"*, *"Confirm your password to continue"*,
   the confirmation field and `Go back`.
4. **Finalising** — a modal with the cycling onboarding text (*Signing you
   up… → Onboarding you… → Finalizing…*), then the celebration: a confetti
   burst from both bottom corners and *"Welcome Aboard!"*. The session is
   handed over 2.2 s later, or immediately on **Enter DYNIX**.

Every step is one accessible form: `Enter` advances, the fieldset is disabled
while the request is in flight, the modal is a `role="dialog"`, the error is
announced with `role="alert"` and the progress with `role="status"`.

## 5. The Google and GitHub controls — what they do and do not do

The provider buttons are the visible entry points of the sign-in flow. **They
are not a Google or GitHub OAuth integration yet**: there is no OAuth library,
no client id, no `googleapis.com` / `github.com` request, no token and no
backend endpoint. Today a provider button fills the email field with a local
placeholder identity and moves to the password step, so the whole flow can be
exercised end to end.

The real provider round trip (authorization code + PKCE, server-side token
exchange, refresh, revocation) is deliberately **not** faked: an invented OAuth
flow would be a claim the product cannot keep. It is the next phase.

## 6. The session

- `src/lib/session.ts` keeps the flag in `sessionStorage` under
  `dynix.session`.
- `hasSession()` is the **lazy initializer** of the `signedIn` state, so the
  gate is correct on the first paint — no flash of the sign-in screen for a
  returning user.
- A **blocked or unavailable storage** (private mode, a strict policy) never
  traps the user: the screen still works, the session simply does not persist.
- `endSession()` exists for the sign-out control, which belongs to the next
  phase together with the real identity provider.

## 7. Integration in `App.tsx`

The sign-in screen is an **overlay** (`fixed inset-0 z-50`), not a branch of
the router. That was a deliberate decision:

- the **route chunks keep loading during the splash**, so the home screen is
  already in memory when the user finishes signing in — there is no second
  loading moment;
- the overlay fades out (0.35 s) over the home screen instead of a hard
  swap;
- the boot gate stays honest: the splash dismisses on the route chunk and the
  fonts, exactly as before, and never waits for a sign-in that may never
  happen.

The splash (`z-[100]`) sits above the sign-in overlay (`z-50`), so the order
is splash → sign-in → home, and the sign-in screen can never be seen behind
the splash.

## 8. The boot gate got a deadline (a real bug this phase found)

The first headless run of the new screen showed the splash **staying up for
tens of seconds**. The cause: the boot gate waited for `document.fonts.ready`
and for the route chunk, and a slow or hanging request could keep the startup
screen up indefinitely — a user with a blocked font CDN would never reach the
application.

Both signals now have a deadline, and the cinematic floor is measured from the
first paint instead of from the arrival of the signal:

| Signal | Deadline | Behaviour |
|---|---|---|
| `document.fonts.ready` | 1.2 s | the app starts even if the fonts never arrive |
| the route chunk | 3 s | the app starts even if a chunk cannot be fetched |
| the cinematic floor | 2.2 s from the first paint | the splash never flashes |

The splash is dismissed at 2.2 s in the normal case and at the latest 3 s.

## 9. Accessibility and motion

- The form is a real `<form>` with a submit button; `Enter` works in every
  field, and the fieldset is disabled while the request is in flight.
- Every icon-only control has an accessible name (*Continue with email*,
  *Submit password*, *Finish sign-up*, *Toggle password visibility*, *Toggle
  confirm password visibility*).
- The password field supports the platform password manager (the native
  reveal button and the autofill styling are neutralised, as in the
  reference).
- All motion is CSS or `motion/react`; the project's global
  `prefers-reduced-motion: reduce` rule neutralises the CSS animations, and
  the overlay transition is skipped when the user asks for reduced motion.
- The colour is never the only signal: the password state is announced by the
  eye/lock icon, the error by the message and the `role="alert"`.

## 10. Validation (all executed)

| Check | Result |
|---|---|
| `npm run typecheck` (root) | clean |
| `npm test` (server) | **568 / 568 passed**, 0 failed (the backend is untouched) |
| `npx vitest run` (frontend) | **133 / 133 passed** (119 + 5 loading-screen + 6 sign-up + 4 session) |
| `npm run build` (root) | success — JS 438.80 kB (139.58 kB gzip), CSS 121.15 kB (19.92 kB gzip) |
| Dev server serves the screen | `GET /src/components/ui/sign-up.tsx` → **200**; `GET /` → **200** |
| **Real browser (headless Edge)** | the three steps were rendered and captured: the email step, *"Create your password"* (email + password pills) and *"One Last Step"* (confirm pill) — each matches the reference screenshots, and the splash is gone after the boot |
| No new dependency | `package.json` unchanged; `motion`, `lucide-react` were already there |
| No secret, no network call | the screen makes no request; the session is a local flag |

## 11. New tests

`src/components/ui/sign-up.test.tsx` (6):

1. it opens on the email step with the brand, the providers and the `OR`
   divider;
2. it only advances to the password step with a **valid** email;
3. it keeps the email visible on the password step and goes back;
4. it refuses mismatching passwords and **reports the reason**;
5. it completes the flow, celebrates and hands the session back;
6. the Google button stays a local, dependency-free control.

`src/lib/session.test.ts` (4): starts without a session, stores and reads it,
clears it, ignores a foreign value.

## 12. Remaining issues / next phase

- **No identity provider yet** — the Google and GitHub buttons are local
  placeholders. The next phase must add the real OAuth round trip, a
  server-side session, the sign-out control and the protected API routes.
- **No rate limiting or lockout** on the local flow; irrelevant for a local
  session, required once there is a real account.
- **The password is never sent anywhere** — it is validated in the browser
  and discarded. It must never be persisted by a later phase either.
- The sign-in screen is a **fixed overlay**: on a mobile browser with a
  collapsing address bar the viewport height can differ by a few pixels.
- The reference's `BlurFade` blocks on the intersection observer; in a test
  environment (jsdom) the step transition needs a longer timeout, which is
  why the step assertions use `findByText` with a 4 s timeout.
