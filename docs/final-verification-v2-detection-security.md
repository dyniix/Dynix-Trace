# Final Verification V2 — Detection, Evidence Integrity & Security

Date: 2026-10-20
Scope: what the scanner detects, how the evidence is protected, and the
security posture of the whole application.

---

## 1. What is detected (and what is not)

| Domain | Detection | Honest limit |
|---|---|---|
| Processes | name, path, parent, signer, SHA-256, size, timestamps | no memory inspection, no network telemetry |
| Emulators | BlueStacks 5 / MSI App Player, version classification, install path, uninstall key | no 5.4 install exists here; other brands out of scope |
| Files | configured core files, root-confined, reparse-safe, size/time bounded | no whole-drive hashing, no arbitrary user files |
| Baselines | version-aware comparison against a trusted reference | **no verified vendor reference exists** → informational only |
| Security posture | Defender status/preferences/exclusions, Security Center products | third-party AV internals, EDR telemetry |
| Startup | Run/RunOnce (6 keys), Startup folders, bounded task actions | services, drivers, Winlogon, AppInit, IFEO, WMI subscriptions |
| History | 4 persistent domains, compatible baselines only | processes (ephemeral) are excluded by design |

## 2. Detection quality (verified)

- Rules R1–R3 are transparent, weighted and capped; the same evidence always
  yields the same score.
- Every finding carries evidence references, limitations and alternative
  explanations, and is linked to persisted evidence ids.
- The baseline engine distinguishes match, mismatch, legitimate update,
  unverified, missing, inaccessible, conflict and insufficient-evidence
  outcomes; an unverified reference can never produce a trusted mismatch.
- A verified mismatch is an *investigation-worthy difference*, explicitly not
  a cheating verdict (asserted by a regression test).

## 3. Evidence integrity

- Evidence is written through validated contracts; a hash is only stored with
  a `COMPUTED` state, a certificate is only stored with a real verification
  result, and a rejected path never keeps a signature or an absolute path.
- Appends are idempotent, so repeated collection cannot duplicate or mutate
  evidence.
- The history comparator never rewrites a previous scan; a disagreement between
  the AI and a finding is *reported*, never applied.
- The investigation report filters every evidence id against the ids that
  actually exist, so it cannot show a stale or invented reference.
- Personal path segments and credential-shaped arguments are redacted before
  storage and export; the Markdown renderer escapes all collected strings.

## 4. Security posture of the application

| Area | Verified state |
|---|---|
| Read-only | No collector writes to disk, registry, tasks or Defender; no file is modified or deleted; no process is terminated. |
| Command execution | Fixed, read-only PowerShell scripts; collected strings travel through the environment, never into a command line. |
| Path safety | Root-confined, reparse-safe, traversal/UNC/ADS/device-name rejection, size and hashing bounds. |
| Secrets | Server-side only; 0 occurrences of `apiKey` in the production bundle; the stored key is absent from `dist/`; no key in logs, reports or errors. |
| SSRF | Scheme validation, DNS re-resolution, private/loopback/link-local/metadata blocking, redirects refused. |
| Network exposure | Backend binds `127.0.0.1`; every admin route is loopback-guarded; CORS limited to the dev origins. |
| SQL | Parameterised statements only; foreign keys enforced; bounded busy timeout. |
| AI | Cannot execute commands, cannot mutate files/settings, cannot change a finding; its output is contract-validated and reference-filtered. |
| Prompt injection | Evidence is structured JSON in the user message; the system message is the only instruction channel; collected strings are treated as data and redacted. |

## 5. Security findings of this audit

Five findings, all fixed (see `docs/phase-2d4-ai-integration-audit-report.md`
section D): unrecorded malformed AI replies, report references to
non-existent evidence, personal data in exports, a missing cancellation path
for long AI requests, and immediate failures on a locked database. No critical
or high finding remains; the medium findings are closed.

## 6. Test evidence

- Server suite **490 / 490**, including the read-only script assertions, the
  traversal/reparse/SSRF suites, the redaction suites and the AI
  prompt-injection scenarios.
- The only `sk-…`-shaped string in the tracked tree is the fake value
  `sk-abcdefghijklmnop` inside a redaction **test fixture**.

## 7. Verdict

**VERIFIED.** Detection is evidence-bound, evidence integrity is enforced by
contract and validation, and the application is read-only with no secret
exposure. The remaining limitations (no trusted vendor baseline, bounded
persistence coverage, no 5.4 install on this machine) are disclosed in the
product itself, not only in the documentation.

---

## Resume addendum � 2026-10-21 (Phase 6 authentication security review)

The Phase 6 auth layer was reviewed against the same rules as the rest of the
application. Verified in code and tests:

| Area | Verified state |
|---|---|
| Password storage | Argon2id (m=19456, t=2, p=1, 32-byte output), per-user salt, timing equalizer hash for unknown emails. |
| Session storage | 32-byte random token in an `HttpOnly`, `SameSite=Lax` cookie; only `SHA-256(token)` stored; rotation on every login; new token on reset. |
| Tokens | Password reset 1 h, OAuth state 10 min; all single-use via atomic `UPDATE ? RETURNING`; no token is logged or returned in any response. Email verification was removed by product decision (local app, no cloud mail). |
| OAuth | Google: PKCE S256 + nonce + JWKS signature verification, issuer/audience/`email_verified` enforced. GitHub: verified primary email required. State is both hashed server-side and cookie-bound. |
| Account linking | A provider-verified OAuth email links to the existing account with the same verified email, including a local password account (same user id and history); an unverified provider email returns `ACCOUNT_LINK_REQUIRED`. (Updated 2026-12-27, see final verification report §21.) |
| Enumeration | Register/forgot return generic results; login is generic for wrong password and unknown email. |
| Brute force | 10 failures per 15 minutes per email+IP for login, registration and reset (429 tested). |
| CSRF | State-changing routes accept JSON only, cookies are `SameSite=Lax`, and CORS is restricted to the configured dev origins; OAuth callbacks additionally require the state cookie. |
| Secret handling | Provider secrets are read from env only, never stored in SQLite, never included in `/api/auth/providers`, and never rendered in the UI. |

Remaining risks (disclosed, not hidden):

- No SMTP transport ships with the product; `EMAIL_PROVIDER=none` is the
  default and the UI tells the user the message was not sent. The `file`
  provider writes to a dev outbox only and refuses production.
- Live Google/GitHub authorization was not exercised (no credentials in this
  environment); provider behaviour is tested through injected transport fakes.
- Sessions identify users but scans are not ownership-scoped yet; enabling
  `AUTH_ENFORCE_SESSIONS` gates the API without multi-tenant isolation.
- No rate limiting at the network layer; the in-process limiter is per server
  instance, which matches the single-process local deployment.

**Update (2026-12-27):** the SMTP transport now ships
(`server/src/auth/smtp.ts`) and live password-reset delivery to a real Gmail
mailbox was verified end to end in an isolated temp DB (Gmail accepted the
message, the inbox received the reset link, the token reset succeeded, login
with the new password succeeded, and reuse was rejected). Live Google and
GitHub OAuth consent round trips were also verified in an isolated temp DB —
see `DYNIX-TRACE-FINAL-VERIFICATION-REPORT.md` sections 16 and 17.