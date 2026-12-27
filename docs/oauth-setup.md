# Google and GitHub OAuth — setup and verification

This is the quick operator guide for the existing Phase 6 implementation. The
server owns the authorization-code exchange; the browser only receives an
`HttpOnly` session cookie. Nothing here changes the login UI.

## Routes and URLs derived from the code

| Item | Local development value |
|---|---|
| Frontend (APP_ORIGIN) | `http://127.0.0.1:5175` |
| Backend | `http://127.0.0.1:3001` |
| Google start | `GET /api/auth/google/start` |
| Google callback | `http://127.0.0.1:3001/api/auth/google/callback` |
| GitHub start | `GET /api/auth/github/start` |
| GitHub callback | `http://127.0.0.1:3001/api/auth/github/callback` |
| Provider status | `GET /api/auth/providers` |
| Success redirect | `http://127.0.0.1:5175/?auth=success` |
| Failure redirect | `http://127.0.0.1:5175/?auth_error=<code>` |

The callback URL is whatever `GOOGLE_CALLBACK_URL` / `GITHUB_CALLBACK_URL`
contains; it is sent verbatim as `redirect_uri`. The server does **not** support
`GOOGLE_REDIRECT_URI` or `GITHUB_REDIRECT_URI`. Whatever you register at the
provider must match that variable character-for-character.

A provider is enabled only when **all three** values are non-empty:
`<PROVIDER>_CLIENT_ID`, `<PROVIDER>_CLIENT_SECRET`, `<PROVIDER>_CALLBACK_URL`.
Otherwise `/api/auth/providers` reports it `false` and the start route redirects
to `auth_error=oauth_not_configured` instead of crashing.

## A. Create a Google OAuth client

1. Open <https://console.cloud.google.com/> and select/create a project.
2. **APIs & Services → OAuth consent screen**: configure it (External is fine
   for testing); add your own Google account as a test user while in Testing.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID →
   Web application**.
4. Authorized JavaScript origins: `http://127.0.0.1:5175`.
5. Authorized redirect URI:
   `http://127.0.0.1:3001/api/auth/google/callback`.
6. Copy the client ID and client secret into `server/.env`:

```ini
GOOGLE_CLIENT_ID=<from Google Console>
GOOGLE_CLIENT_SECRET=<from Google Console>
GOOGLE_CALLBACK_URL=http://127.0.0.1:3001/api/auth/google/callback
```

Google sign-in requests `openid email profile` with PKCE (S256), a nonce and
`prompt=select_account`; the ID token is verified server-side (signature,
issuer, audience, expiry, nonce, `email_verified`).

## B. Create a GitHub OAuth App

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
   (or the organization's settings).
2. Application name: any local label.
3. Homepage URL: `http://127.0.0.1:5175`.
4. Authorization callback URL:
   `http://127.0.0.1:3001/api/auth/github/callback`.
5. Register, then **Generate a new client secret**.
6. Put both values in `server/.env`:

```ini
GITHUB_CLIENT_ID=<from GitHub>
GITHUB_CLIENT_SECRET=<from GitHub>
GITHUB_CALLBACK_URL=http://127.0.0.1:3001/api/auth/github/callback
```

GitHub is plain OAuth 2.0 (no OIDC/PKCE in this implementation). The account is
identified by the stable numeric GitHub user id; the email must come from
`/user/emails` with `verified: true` and be primary (or the first verified
entry). A public profile email alone is never trusted. A verified GitHub email
links to an existing account with the same verified email (including a local
password account), while an unverified email returns `ACCOUNT_LINK_REQUIRED`.

## C. Environment variables

Only these names are read (see `server/.env.example`):

```ini
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://127.0.0.1:3001/api/auth/google/callback

GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_CALLBACK_URL=http://127.0.0.1:3001/api/auth/github/callback
```

Keep `APP_ORIGIN=http://127.0.0.1:5175` for local development. `server/.env` is
gitignored; never put these values in frontend code, `localStorage`, docs or
logs. Do not replace real secrets with placeholders.

## D. Restart the backend

`.env` is loaded once at process start (`process.loadEnvFile()`), so a restart
is required after editing it:

```powershell
# stop the running dev:all (Ctrl+C), then
npm run dev:all
```

## E. Check provider status

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/auth/providers
```

Expected with valid credentials: `google: True`, `github: True`,
`email: True`, `emailDelivery: file` (with `EMAIL_PROVIDER=file`). The endpoint
never returns client IDs, secrets or tokens.

## F. Test in a browser

1. Open **`http://127.0.0.1:5175`** (use `127.0.0.1`, matching `APP_ORIGIN`).
2. Click **Google** or **GitHub** on the sign-in screen.
3. Complete the provider consent screen.
4. You should land back on `/?auth=success` and be signed in (the gate closes).
5. Sign out and repeat to confirm the existing identity is reused (no duplicate
   account).

## G. Common errors

| `auth_error` | Likely cause |
|---|---|
| `oauth_not_configured` | One of the three provider values is empty/missing, or the backend was not restarted. |
| `redirect_uri_mismatch` (shown by Google/GitHub) | Registered callback differs from `*_CALLBACK_URL` (scheme, host, port, path, trailing slash). |
| `oauth_invalid_state` | State cookie missing/expired (more than 10 min), a stale callback tab, or a different browser/profile. Start again from the app. |
| `oauth_email_unavailable` | GitHub returned no verified primary email. Verify an email on GitHub, make it primary, retry. |
| `oauth_invalid_id_token` | Google token failed signature/issuer/audience/nonce checks (clock skew, wrong client ID, or tampering). |
| `access_denied` | Consent was cancelled, or the provider returned `error`. |
| `account_link_required` | An existing account already uses that email, but the provider did not confirm a verified email address. Sign in with the password instead. |
| `invalid_callback` | Malformed callback query (missing `code`/`state`). |
| `oauth_failed` / `server_error` | Provider token/API call failed or the server hit an unexpected error; check the backend log. |

## H. Production notes

Local URLs above are for loopback development only. For a deployment, the
frontend and API must be reachable over HTTPS under the public hostnames, e.g.
`APP_ORIGIN=https://app.example.com` with callbacks
`https://api.example.com/api/auth/google/callback` and
`https://api.example.com/api/auth/github/callback` registered at each provider.
Set `AUTH_COOKIE_SECURE=true` (or `NODE_ENV=production`) and use a TLS-
terminating reverse proxy — the server itself still binds to `127.0.0.1:3001`.
Keep `CORS_ORIGINS` and `APP_ORIGIN` on the same public origin.
