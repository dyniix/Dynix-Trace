# Phase 6A–6E — Real authentication

Status: **implemented and tested against fakes and a local mock SMTP server;
live Google and GitHub OAuth consent round trips and live SMTP password-reset
delivery to a real mailbox verified in isolated temp databases on 2026-12-27**.

Email verification was **removed by product decision**: DYNIX TRACE is a local
desktop-style app with no cloud mail service, so a password account is usable
immediately after registration. Password reset remains email-token based.

**Cleanup (2026-12-27):** the last verification leftovers were removed — the
unused `verificationMessage` helper, `markEmailVerified` repository function and
`email_verification` token kind are gone; a fresh database constrains
`auth_tokens.kind` to `password_reset`; and `ensureAuthSchema` idempotently
backfills `users.email_verified_at = COALESCE(created_at, updated_at)` for local
password accounts that still had `NULL`. The real local database's legacy
`dynixprime@gmail.com` row was backfilled the same way. Google/GitHub OAuth
accounts and their provider-verified identities are unchanged.

## Scope delivered

| Part | Deliverable |
|---|---|
| 6A | Auth schema, token/password primitives, session store |
| 6B | Email + password registration, login, reset (no verification gate) |
| 6C | Google OAuth 2.0 / OIDC (PKCE S256, nonce, JWKS ID-token check) |
| 6D | GitHub OAuth 2.0 (verified primary email required) |
| 6E | Frontend wiring: sign-up + sign-in on the existing Phase 5 screen, OAuth notices, reset deep link, sign-out |

## Architecture

```
browser ── HttpOnly cookie ──▶ Fastify (127.0.0.1:3001)
                                ├─ routes/auth.ts   (Zod-validated endpoints)
                                ├─ auth/service.ts  (transactions, linking rules)
                                ├─ auth/google.ts   (jose JWKS + PKCE)
                                ├─ auth/github.ts   (token + /user/emails)
                                ├─ auth/email.ts    (none | file outbox | smtp)
                                └─ SQLite .data/dynix-trace.sqlite
```

- No token is ever stored in `localStorage` / `sessionStorage`; the browser
  only holds the opaque `dynix_session` cookie.
- Session rows keep `SHA-256(token)` only. A new token is issued on every
  successful auth (fixation defense).
- OAuth `state` is stored hashed server-side **and** echoed in a short-lived
  `dynix_oauth_state` cookie, so a state from another browser cannot be
  replayed. Rows are single-use and expire after 10 minutes.
- Google: authorization code + PKCE verifier + nonce; the ID token is verified
  with `createRemoteJWKSet` / `jwtVerify` (issuer, audience, `email_verified`).
- GitHub: numeric account id is the subject; the email must come from
  `/user/emails` with `verified: true`.
- A provider-verified OAuth email links to an existing account with the same
  verified email, including a local password account; the same user id and
  history are kept. An unverified provider email is never linked and receives
  `ACCOUNT_LINK_REQUIRED` (409) with no session.

## Endpoints

| Method | Path | Response |
|---|---|---|
| POST | `/api/auth/register` | `201 { user }` (account is usable immediately) |
| POST | `/api/auth/login` | `200 { user }` + cookie |
| POST | `/api/auth/logout` | `200 { ok }` |
| GET | `/api/auth/me` | `200 { user }` / `401` |
| GET | `/api/auth/providers` | configured flags (no secrets) |
| POST | `/api/auth/password/forgot` | `202 { status: "accepted", emailDelivered }` |
| POST | `/api/auth/password/reset` | `200 { ok }` (revokes sessions) |
| GET | `/api/auth/google/start` / `callback` | `302` |
| GET | `/api/auth/github/start` / `callback` | `302` |

Callbacks redirect to `APP_ORIGIN/?auth=success` or
`APP_ORIGIN/?auth_error=<lowercase_code>`.

On `?auth=success` the app skips the startup splash and keeps the sign-in
screen mounted. `App.tsx` restores the session, hands it to `SignUp`, and the
screen plays the sign-in welcome sequence (loading steps → `Welcome Back!`)
before opening the app. The query is removed from the URL after the notice is
consumed.

## Configuration

See `server/.env.example`. Minimum for local email/password:

```ini
APP_ORIGIN=http://127.0.0.1:5175
EMAIL_PROVIDER=file          # or none | smtp; only used by password reset
```

For live delivery set `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `EMAIL_FROM` and
optionally `SMTP_PORT` (default 587, or 465 with `SMTP_SECURE=true`),
`SMTP_USER`/`SMTP_PASS`. STARTTLS is required unless `SMTP_ALLOW_INSECURE=true`
(local relay/tests only); `SMTP_SECURE=true` uses implicit TLS.

Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`
(`http://127.0.0.1:3001/api/auth/google/callback`).
GitHub: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL`
(`http://127.0.0.1:3001/api/auth/github/callback`). Full console steps:
`docs/oauth-setup.md`.

## Test evidence

- `server`: 631 tests, 630 passed, 1 skipped on this host (`npm test`),
  including `tests/auth.test.ts` (19): hashing, register/duplicate/validation
  with immediate `emailVerified: true` on register/login/`/me` and an empty
  outbox, legacy local-account backfill, generic login errors, reset + replay +
  session revocation, session expiry/logout, rate limiting (429 on 11th),
  enforcement hook, provider status, Google PKCE URL, bad state, Google
  create/reuse, link-conflict rejection, GitHub verified/unverified, provider
  error. `tests/smtp.test.ts` adds 16 SMTP transport/env/end-to-end tests.
- root: 18 files / 158 tests (`npx vitest run --maxWorkers=2 --no-file-parallelism`),
  including sign-up flows (including the OAuth-return welcome sequence) and
  session-client tests.
- `npm run typecheck` (both) and `npm run build` pass.
- Manual smoke against the real backend: register → login → `/me` → enforced
  `/api/scans` 401/200 → logout → `/me` 401.

## Live verification (2026-12-27)

### Google + GitHub OAuth

- Environment: isolated backend on `127.0.0.1:3001` with
  `DATA_DIR=%TEMP%\opencode\dynix-live-auth-20261227` (fresh temp SQLite) and
  the Vite frontend on `127.0.0.1:5175`; real Google/GitHub client credentials
  came from `server/.env` (never printed). The real
  `server/.data/dynix-trace.sqlite` was untouched.
- `GET /api/auth/providers` returned
  `{"google":true,"github":true,"email":true,"emailDelivery":"file"}`.
- Google: full browser consent -> `/api/auth/google/callback` 302 (779 ms) ->
  `/api/auth/me` 200. Temp DB: user `dynixprime@gmail.com` (`email_verified_at`
  set), OAuth identity provider `google`, `email_verified=1`; session expires
  2027-01-26. The single-use state was consumed by the callback.
- GitHub: full browser consent -> `/api/auth/github/callback` 302 (1581 ms) ->
  `/api/auth/me` 200; a browser fetch from the frontend origin returned
  `playwithnik11@gmail.com`. Temp DB: user `playwithnik11@gmail.com`
  (`email_verified_at` set), OAuth identity provider `github`,
  `email_verified=1`; OAuth state consumed at 08:55:10.621Z; session expires
  2027-01-26.
- Temp servers, tabs and temp DB were removed after capture. No secrets,
  authorization codes, tokens or cookies were printed or committed.

### Live SMTP password reset

- Environment: isolated backend on `127.0.0.1:3001` with
  `DATA_DIR=%TEMP%\opencode\dynix-smtp-live-20261227` (fresh temp SQLite),
  loading the real `server/.env` with `EMAIL_PROVIDER=smtp` and Gmail
  submission on `smtp.gmail.com:587` (STARTTLS; credentials never printed).
  The real `server/.data/dynix-trace.sqlite` was untouched.
- `GET /api/auth/providers` returned
  `{"google":true,"github":true,"email":true,"emailDelivery":"smtp"}`.
- Temp local account `dynixprime@gmail.com` registered (`201`); `POST
  /api/auth/password/forgot` returned `202
  {"status":"accepted","emailDelivered":true}` in about 5.0 s after Gmail
  accepted `DATA`.
- The reset email arrived in the `dynixprime@gmail.com` Gmail inbox: subject
  `Reset your DYNIX TRACE password`, text body, reset link
  `http://127.0.0.1:5175/#reset/<token>` (token not printed). Submitting that
  token to `POST /api/auth/password/reset` returned `200 {"ok":true}`, login
  with the new password returned `200`, the temp DB token row had
  `consumed_at` set, and reusing the token returned `400`.
- Temp server stopped and temp DB removed after capture; server logs contained
  no errors or credentials.

## Not verified (stated, not simulated)

- Per-scan authorization/ownership (session gating only).

## Security controls

- Argon2id (m=19456, t=2, p=1, 32-byte output); timing equalizer hash for
  unknown emails.
- Password length 8–256 enforced server-side and in the UI.
- Rate limit: 10 failures / 15 min per email+IP for login, register, reset.
- Reset tokens: 1 h TTL, single-use; OAuth state: 10 min, single-use.
- Cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production.
- Generic response for login/forgot; no account enumeration.
- Error responses never contain tokens or provider secrets.
