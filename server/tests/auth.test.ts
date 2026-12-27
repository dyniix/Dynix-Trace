import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, describe, it } from "node:test";
import { createTestApp, type TestContext } from "./helpers.ts";

const contexts: TestContext[] = [];

async function app(options: Parameters<typeof createTestApp>[0] = {}): Promise<TestContext> {
  const ctx = await createTestApp(options);
  contexts.push(ctx);
  return ctx;
}

after(async () => {
  for (const ctx of contexts) {
    await ctx.cleanup();
  }
});

function readOutbox(ctx: TestContext): Array<{ to: string; subject: string; text: string }> {
  try {
    return readFileSync(join(ctx.env.dataDir, "dev-mail", "outbox.jsonl"), "utf8")
      .trim()
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as { to: string; subject: string; text: string });
  } catch {
    return [];
  }
}

function resetTokenFromOutbox(ctx: TestContext): string {
  const messages = readOutbox(ctx).filter((message) => message.text.includes("#reset/"));
  assert.ok(messages.length > 0, `no "#reset/" message was written to the dev outbox`);
  const last = messages[messages.length - 1];
  const match = last.text.match(/#reset\/([^\s]+)/);
  assert.ok(match !== null, "the message does not contain a token link");
  return decodeURIComponent(match[1]);
}

function sessionCookie(response: { cookies: Array<{ name: string; value: string }> }): string {
  const cookie = response.cookies.find((entry) => entry.name === "dynix_session");
  assert.ok(cookie !== undefined, "response did not set a session cookie");
  return cookie.value;
}

function stateFromStart(response: {
  headers: Record<string, unknown>;
  cookies: Array<{ name: string; value: string }>;
}): { state: string; cookie: string; location: URL } {
  const location = new URL(String(response.headers.location));
  const state = location.searchParams.get("state");
  assert.ok(state !== null, "authorization URL has no state");
  const cookie = response.cookies.find((entry) => entry.name === "dynix_oauth_state");
  assert.ok(cookie !== undefined, "authorization start did not set the state cookie");
  return { state, cookie: cookie.value, location };
}

const verifiedUser = {
  email: "user@example.com",
  password: "correct-horse-1",
};

describe("password hashing", () => {
  it("stores an Argon2id hash and verifies it", async () => {
    const { hashPassword, verifyPassword, TIMING_EQUALIZER_HASH } = await import(
      "../src/auth/password.ts"
    );
    const hash = await hashPassword("s3cret-password");
    assert.match(hash, /^\$argon2id\$/);
    assert.ok(!hash.includes("s3cret-password"));
    assert.equal(await verifyPassword(hash, "s3cret-password"), true);
    assert.equal(await verifyPassword(hash, "wrong-password"), false);
    assert.equal(await verifyPassword(TIMING_EQUALIZER_HASH, "s3cret-password"), false);
  });
});

describe("local authentication", () => {
  it("registers, rejects duplicates case-insensitively, and validates input", async () => {
    const ctx = await app();
    const first = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "Person@Example.com", password: "password123" },
    });
    assert.equal(first.statusCode, 201);
    const body = first.json() as { user: { email: string; emailVerified: boolean } };
    assert.equal(body.user.email, "person@example.com");
    assert.equal(body.user.emailVerified, true);

    // A local password account never has a verification gate: the first
    // response already reports it verified and no token/mail is produced.
    const loginAfterRegister = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "person@example.com", password: "password123" },
    });
    assert.equal(loginAfterRegister.statusCode, 200);
    assert.equal((loginAfterRegister.json().user as { emailVerified: boolean }).emailVerified, true);
    const meAfterRegister = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: sessionCookie(loginAfterRegister) },
    });
    assert.equal(meAfterRegister.statusCode, 200);
    assert.equal((meAfterRegister.json().user as { emailVerified: boolean }).emailVerified, true);
    assert.equal(readOutbox(ctx).length, 0);

    const duplicate = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "person@example.com", password: "password123" },
    });
    assert.equal(duplicate.statusCode, 409);
    assert.equal(duplicate.json().error.code, "REGISTRATION_UNAVAILABLE");

    const badEmail = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "not-an-email", password: "password123" },
    });
    assert.equal(badEmail.statusCode, 400);

    const shortPassword = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "short@example.com", password: "short" },
    });
    assert.equal(shortPassword.statusCode, 400);
  });

  it("returns the same generic error for unknown accounts and wrong passwords", async () => {
    const ctx = await app();
    await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    const wrong = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: verifiedUser.email, password: "wrong-password" },
    });
    const unknown = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "nobody@example.com", password: "wrong-password" },
    });
    assert.equal(wrong.statusCode, 401);
    assert.equal(unknown.statusCode, 401);
    assert.deepEqual(wrong.json(), unknown.json());
  });

  it("registers a usable account without any email round trip", async () => {
    const ctx = await app();
    const register = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    assert.equal(register.statusCode, 201);
    assert.deepEqual(Object.keys(register.json() as object), ["user"]);
    assert.equal(readOutbox(ctx).length, 0);

    const login = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: verifiedUser,
    });
    assert.equal(login.statusCode, 200);
    assert.ok(sessionCookie(login).length > 20);
  });

  it("backfills legacy local password accounts that were stored unverified", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dynix-backfill-"));
    const dbPath = join(dir, "dynix-trace.sqlite");
    let first: TestContext | null = null;
    let second: TestContext | null = null;
    try {
      first = await createTestApp({ dbPath });
      const register = await first.app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: verifiedUser,
      });
      assert.equal(register.statusCode, 201);
      await first.cleanup();
      first = null;

      // Simulate a local account created by a build that required email
      // verification, leaving the timestamp NULL.
      const raw = new DatabaseSync(dbPath);
      raw
        .prepare("UPDATE users SET email_verified_at = NULL WHERE email = ?")
        .run(verifiedUser.email);
      const legacy = raw
        .prepare("SELECT email_verified_at, created_at FROM users WHERE email = ?")
        .get(verifiedUser.email) as { email_verified_at: string | null; created_at: string };
      assert.equal(legacy.email_verified_at, null);
      raw.close();

      second = await createTestApp({ dbPath });
      const login = await second.app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: verifiedUser,
      });
      assert.equal(login.statusCode, 200);
      assert.equal((login.json().user as { emailVerified: boolean }).emailVerified, true);
      const me = await second.app.inject({
        method: "GET",
        url: "/api/auth/me",
        cookies: { dynix_session: sessionCookie(login) },
      });
      assert.equal(me.statusCode, 200);
      assert.equal((me.json().user as { emailVerified: boolean }).emailVerified, true);

      const check = new DatabaseSync(dbPath, { readOnly: true });
      const backfilled = check
        .prepare("SELECT email_verified_at FROM users WHERE email = ?")
        .get(verifiedUser.email) as { email_verified_at: string };
      check.close();
      assert.equal(backfilled.email_verified_at, legacy.created_at);
    } finally {
      if (first !== null) await first.cleanup();
      if (second !== null) await second.cleanup();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("resets a password, rejects replay, and invalidates existing sessions", async () => {
    const ctx = await app({
      env: { EMAIL_PROVIDER: "file" },
    });
    await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    const login = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: verifiedUser,
    });
    assert.equal(login.statusCode, 200);
    const cookie = sessionCookie(login);

    const forgot = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/password/forgot",
      payload: { email: verifiedUser.email },
    });
    assert.equal(forgot.statusCode, 202);
    assert.equal((forgot.json() as { status: string }).status, "accepted");

    // The response for an unknown address is identical (no enumeration).
    const forgotUnknown = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/password/forgot",
      payload: { email: "nobody@example.com" },
    });
    assert.equal(forgotUnknown.statusCode, 202);

    const token = resetTokenFromOutbox(ctx);
    const reset = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/password/reset",
      payload: { token, password: "brand-new-password" },
    });
    assert.equal(reset.statusCode, 200);

    const replay = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/password/reset",
      payload: { token, password: "another-password" },
    });
    assert.equal(replay.statusCode, 400);
    assert.equal(replay.json().error.code, "PASSWORD_RESET_TOKEN_INVALID");

    const oldPassword = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: verifiedUser,
    });
    assert.equal(oldPassword.statusCode, 401);

    const newPassword = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: verifiedUser.email, password: "brand-new-password" },
    });
    assert.equal(newPassword.statusCode, 200);

    const staleSession = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: cookie },
    });
    assert.equal(staleSession.statusCode, 401);
  });

  it("expires sessions after their lifetime and on logout", async () => {
    let clock = Date.parse("2026-01-01T00:00:00Z");
    const ctx = await app({
      auth: { now: () => clock },
    });
    await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    const login = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: verifiedUser,
    });
    const cookie = sessionCookie(login);

    const live = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: cookie },
    });
    assert.equal(live.statusCode, 200);

    const logout = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/logout",
      cookies: { dynix_session: cookie },
    });
    assert.equal(logout.statusCode, 200);
    const afterLogout = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: cookie },
    });
    assert.equal(afterLogout.statusCode, 401);

    const second = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: verifiedUser,
    });
    const secondCookie = sessionCookie(second);
    clock += 31 * 24 * 60 * 60 * 1000;
    const expired = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: secondCookie },
    });
    assert.equal(expired.statusCode, 401);
  });

  it("rate-limits repeated failed logins", async () => {
    const ctx = await app({
    });
    let lastStatus = 0;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await ctx.app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email: "limit@example.com", password: "wrong-password" },
      });
      lastStatus = response.statusCode;
    }
    assert.equal(lastStatus, 429);
  });

  it("enforces sessions on existing API routes when configured", async () => {
    const ctx = await app({
      env: {
        AUTH_ENFORCE_SESSIONS: "true",
        CORS_ORIGINS: "http://127.0.0.1:5175",
      },
    });
    const anonymous = await ctx.app.inject({ method: "GET", url: "/api/scans" });
    assert.equal(anonymous.statusCode, 401);
    assert.equal(anonymous.json().error.code, "UNAUTHENTICATED");

    const health = await ctx.app.inject({ method: "GET", url: "/api/health" });
    assert.equal(health.statusCode, 200);

    await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    const login = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: verifiedUser,
    });
    const cookie = sessionCookie(login);
    const authenticated = await ctx.app.inject({
      method: "GET",
      url: "/api/scans",
      cookies: { dynix_session: cookie },
    });
    assert.equal(authenticated.statusCode, 200);
  });
});

const GOOGLE_ENV = {
  GOOGLE_CLIENT_ID: "google-client-id",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
  GOOGLE_CALLBACK_URL: "http://127.0.0.1:3001/api/auth/google/callback",
  APP_ORIGIN: "http://127.0.0.1:5175",
};

const GITHUB_ENV = {
  GITHUB_CLIENT_ID: "github-client-id",
  GITHUB_CLIENT_SECRET: "github-client-secret",
  GITHUB_CALLBACK_URL: "http://127.0.0.1:3001/api/auth/github/callback",
  APP_ORIGIN: "http://127.0.0.1:5175",
};

function googleFetch(): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    assert.ok(url.includes("oauth2.googleapis.com/token"), `unexpected Google fetch: ${url}`);
    return new Response(JSON.stringify({ id_token: "stub-id-token" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

function githubFetch(verified: boolean): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith("/login/oauth/access_token")) {
      return new Response(JSON.stringify({ access_token: "gho_stub" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/user/emails")) {
      return new Response(
        JSON.stringify([{ email: "octo@example.com", primary: true, verified }]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.endsWith("/user")) {
      return new Response(
        JSON.stringify({ id: 4242, login: "octocat", name: "Octo Cat", avatar_url: null }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    throw new Error(`unexpected GitHub fetch: ${url}`);
  }) as typeof fetch;
}

describe("OAuth providers", () => {
  it("reports unconfigured providers and refuses to start", async () => {
    const ctx = await app();
    const providers = await ctx.app.inject({ method: "GET", url: "/api/auth/providers" });
    assert.equal(providers.statusCode, 200);
    assert.deepEqual(providers.json(), {
      google: false,
      github: false,
      email: true,
      emailDelivery: "none",
    });

    const start = await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" });
    assert.equal(start.statusCode, 302);
    assert.ok(
      start.headers.location?.endsWith("/?auth_error=oauth_not_configured"),
      `unexpected redirect: ${start.headers.location}`,
    );
  });

  it("builds a PKCE-protected Google authorization request", async () => {
    const ctx = await app({ env: GOOGLE_ENV });
    const start = await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" });
    assert.equal(start.statusCode, 302);
    const { location, cookie } = stateFromStart(start);
    assert.equal(location.origin, "https://accounts.google.com");
    assert.equal(location.searchParams.get("code_challenge_method"), "S256");
    assert.match(location.searchParams.get("code_challenge") ?? "", /^[A-Za-z0-9_-]{43}$/);
    assert.match(location.searchParams.get("nonce") ?? "", /^[A-Za-z0-9_-]{20,}$/);
    assert.match(cookie, /^[A-Za-z0-9_-]{40,}$/);
  });

  it("rejects a callback with a missing or mismatched state", async () => {
    const ctx = await app({
      env: GOOGLE_ENV,
      auth: {
        verifyGoogleIdToken: async () => {
          throw new Error("must not verify a token for an invalid state");
        },
      },
    });
    const start = await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" });
    const { state } = stateFromStart(start);

    const mismatched = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=abc&state=${state}`,
      cookies: { dynix_oauth_state: "not-the-state" },
    });
    assert.equal(mismatched.statusCode, 302);
    assert.match(String(mismatched.headers.location), /auth_error=oauth_invalid_state/);

    const noCookie = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=abc&state=${state}`,
    });
    assert.match(String(noCookie.headers.location), /auth_error=oauth_invalid_state/);
  });

  it("creates a Google account once and reuses its provider identity", async () => {
    let nonceSeen: string | null = null;
    const ctx = await app({
      env: GOOGLE_ENV,
      fetchImpl: googleFetch(),
      auth: {
        verifyGoogleIdToken: async (_token, nonce) => {
          nonceSeen = nonce;
          return {
            subject: "google-subject-1",
            email: "gmail@example.com",
            emailVerified: true,
            name: "Gmail User",
            picture: null,
          };
        },
      },
    });

    const firstStart = await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" });
    const first = stateFromStart(firstStart);
    const callback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=code-1&state=${first.state}`,
      cookies: { dynix_oauth_state: first.state },
    });
    assert.equal(callback.statusCode, 302);
    assert.equal(callback.headers.location, "http://127.0.0.1:5175/?auth=success");
    assert.ok(nonceSeen !== null, "the nonce was not passed to the verifier");
    const cookie = sessionCookie(callback);
    const me = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: cookie },
    });
    assert.equal(me.statusCode, 200);
    const user = me.json().user as { id: string; email: string; emailVerified: boolean };
    assert.equal(user.email, "gmail@example.com");
    assert.equal(user.emailVerified, true);

    const secondStart = await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" });
    const second = stateFromStart(secondStart);
    const again = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=code-2&state=${second.state}`,
      cookies: { dynix_oauth_state: second.state },
    });
    assert.equal(again.statusCode, 302);
    const againCookie = sessionCookie(again);
    const meAgain = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: againCookie },
    });
    assert.equal((meAgain.json().user as { id: string }).id, user.id);
  });

  it("links GitHub to an existing verified Google account with the same email", async () => {
    const sharedEmail = "shared@example.com";
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ id_token: "stub-id-token" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/login/oauth/access_token")) {
        return new Response(JSON.stringify({ access_token: "gho_stub" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/user/emails")) {
        return new Response(
          JSON.stringify([{ email: sharedEmail, primary: true, verified: true }]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/user")) {
        return new Response(
          JSON.stringify({ id: 9191, login: "shared", name: "Shared User", avatar_url: null }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`unexpected OAuth fetch: ${url}`);
    }) as typeof fetch;
    const ctx = await app({
      env: { ...GOOGLE_ENV, ...GITHUB_ENV },
      fetchImpl,
      auth: {
        verifyGoogleIdToken: async () => ({
          subject: "google-shared",
          email: sharedEmail,
          emailVerified: true,
          name: "Shared User",
          picture: null,
        }),
      },
    });

    const googleStart = stateFromStart(
      await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" }),
    );
    const googleCallback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=google-code&state=${googleStart.state}`,
      cookies: { dynix_oauth_state: googleStart.state },
    });
    assert.equal(googleCallback.headers.location, "http://127.0.0.1:5175/?auth=success");
    const googleUser = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: sessionCookie(googleCallback) },
    });
    const googleUserId = (googleUser.json().user as { id: string }).id;

    const githubStart = stateFromStart(
      await ctx.app.inject({ method: "GET", url: "/api/auth/github/start" }),
    );
    const githubCallback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/github/callback?code=github-code&state=${githubStart.state}`,
      cookies: { dynix_oauth_state: githubStart.state },
    });
    assert.equal(githubCallback.headers.location, "http://127.0.0.1:5175/?auth=success");
    const githubUser = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: sessionCookie(githubCallback) },
    });
    assert.equal((githubUser.json().user as { id: string }).id, googleUserId);
  });

  it("links a verified Google identity to an existing local password account with the same email", async () => {
    const ctx = await app({
      env: GOOGLE_ENV,
      fetchImpl: googleFetch(),
      auth: {
        verifyGoogleIdToken: async () => ({
          subject: "google-subject-local-link",
          email: "user@example.com",
          emailVerified: true,
          name: "Linked User",
          picture: null,
        }),
      },
    });
    const registered = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    assert.equal(registered.statusCode, 201);
    const registeredId = (registered.json().user as { id: string }).id;

    const start = stateFromStart(
      await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" }),
    );
    const callback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=code-3&state=${start.state}`,
      cookies: { dynix_oauth_state: start.state },
    });
    assert.equal(callback.headers.location, "http://127.0.0.1:5175/?auth=success");
    const me = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: sessionCookie(callback) },
    });
    assert.equal(me.statusCode, 200);
    const user = me.json().user as { id: string; email: string; hasPassword: boolean };
    assert.equal(user.id, registeredId);
    assert.equal(user.email, "user@example.com");
    assert.equal(user.hasPassword, true);

    // The local password keeps working and resolves to the same linked account.
    const passwordLogin = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: verifiedUser,
    });
    assert.equal(passwordLogin.statusCode, 200);
    assert.equal((passwordLogin.json().user as { id: string }).id, registeredId);
  });

  it("does not link an unverified Google email to an existing local account", async () => {
    const ctx = await app({
      env: GOOGLE_ENV,
      fetchImpl: googleFetch(),
      auth: {
        verifyGoogleIdToken: async () => ({
          subject: "google-subject-unverified",
          email: "user@example.com",
          emailVerified: false,
          name: "Unverified",
          picture: null,
        }),
      },
    });
    const registered = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    assert.equal(registered.statusCode, 201);

    const start = stateFromStart(
      await ctx.app.inject({ method: "GET", url: "/api/auth/google/start" }),
    );
    const callback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=code-4&state=${start.state}`,
      cookies: { dynix_oauth_state: start.state },
    });
    assert.match(String(callback.headers.location), /auth_error=account_link_required/);
    assert.equal(
      callback.cookies.some((entry) => entry.name === "dynix_session"),
      false,
      "a failed link must not create a session",
    );
  });

  it("creates a GitHub account from a verified email and rejects unverified ones", async () => {
    const ctx = await app({ env: GITHUB_ENV, fetchImpl: githubFetch(true) });
    const start = stateFromStart(
      await ctx.app.inject({ method: "GET", url: "/api/auth/github/start" }),
    );
    const callback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/github/callback?code=gh-code&state=${start.state}`,
      cookies: { dynix_oauth_state: start.state },
    });
    assert.equal(callback.statusCode, 302);
    assert.equal(callback.headers.location, "http://127.0.0.1:5175/?auth=success");
    const me = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: sessionCookie(callback) },
    });
    assert.equal(me.statusCode, 200);
    assert.equal((me.json().user as { email: string }).email, "octo@example.com");

    const unverifiedCtx = await app({ env: GITHUB_ENV, fetchImpl: githubFetch(false) });
    const unverifiedStart = stateFromStart(
      await unverifiedCtx.app.inject({ method: "GET", url: "/api/auth/github/start" }),
    );
    const unverified = await unverifiedCtx.app.inject({
      method: "GET",
      url: `/api/auth/github/callback?code=gh-code&state=${unverifiedStart.state}`,
      cookies: { dynix_oauth_state: unverifiedStart.state },
    });
    assert.match(String(unverified.headers.location), /auth_error=oauth_email_unavailable/);
  });

  it("hands a desktop OAuth session to the shell through a one-time nonce exchange", async () => {
    const ctx = await app({
      env: GOOGLE_ENV,
      fetchImpl: googleFetch(),
      auth: {
        verifyGoogleIdToken: async () => ({
          subject: "google-desktop-subject",
          email: "desktop@example.com",
          emailVerified: true,
          name: "Desktop User",
          picture: null,
        }),
      },
    });
    const nonce = "desktop_nonce_0123456789abcdefghijklmnopqrstuvwxyz";
    const start = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/start?desktop_nonce=${nonce}`,
    });
    assert.equal(start.statusCode, 302);
    const { state } = stateFromStart(start);

    const pending = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/desktop/complete?nonce=${nonce}`,
    });
    assert.equal(pending.statusCode, 202);
    assert.deepEqual(pending.json(), { status: "pending" });

    const callback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=desktop-code&state=${state}`,
      cookies: { dynix_oauth_state: state },
    });
    assert.equal(callback.statusCode, 200);
    assert.match(String(callback.headers["content-type"]), /text\/html/);
    assert.equal(
      callback.cookies.some((entry) => entry.name === "dynix_session"),
      false,
      "desktop callback must not leave a browser session cookie",
    );

    const completed = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/desktop/complete?nonce=${nonce}`,
    });
    assert.equal(completed.statusCode, 200);
    const body = completed.json() as {
      status: string;
      sessionToken: string;
      expiresAtMs: number;
    };
    assert.equal(body.status, "completed");
    assert.ok(body.sessionToken.length > 20);
    assert.ok(body.expiresAtMs > Date.now());
    const me = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      cookies: { dynix_session: body.sessionToken },
    });
    assert.equal(me.statusCode, 200);
    assert.equal((me.json().user as { email: string }).email, "desktop@example.com");

    const replay = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/desktop/complete?nonce=${nonce}`,
    });
    assert.equal(replay.statusCode, 404);

    const badNonce = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/google/start?desktop_nonce=short",
    });
    assert.equal(badNonce.statusCode, 302);
    assert.match(String(badNonce.headers.location), /auth_error=invalid_request/);
  });

  it("reports a failed desktop OAuth completion to the shell", async () => {
    const ctx = await app({
      env: GOOGLE_ENV,
      fetchImpl: googleFetch(),
      auth: {
        verifyGoogleIdToken: async () => ({
          subject: "google-conflict",
          email: "user@example.com",
          emailVerified: false,
          name: "Conflict",
          picture: null,
        }),
      },
    });
    await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: verifiedUser,
    });
    const nonce = "desktop_nonce_failure_0123456789abcdefghijklmnopqr";
    const start = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/start?desktop_nonce=${nonce}`,
    });
    const { state } = stateFromStart(start);
    const callback = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/google/callback?code=conflict-code&state=${state}`,
      cookies: { dynix_oauth_state: state },
    });
    assert.equal(callback.statusCode, 200);
    assert.match(String(callback.body), /Sign-in was not completed/);
    const failed = await ctx.app.inject({
      method: "GET",
      url: `/api/auth/desktop/complete?nonce=${nonce}`,
    });
    assert.equal(failed.statusCode, 200);
    assert.deepEqual(failed.json(), { status: "failed", error: "account_link_required" });
  });

  it("reports both providers enabled when every credential is configured", async () => {
    const ctx = await app({
      env: { ...GOOGLE_ENV, ...GITHUB_ENV, EMAIL_PROVIDER: "file" },
    });
    const providers = await ctx.app.inject({ method: "GET", url: "/api/auth/providers" });
    assert.equal(providers.statusCode, 200);
    assert.deepEqual(providers.json(), {
      google: true,
      github: true,
      email: true,
      emailDelivery: "file",
    });
  });

  it("keeps a provider disabled when any one credential is missing", async () => {
    const ctx = await app({
      env: { ...GOOGLE_ENV, GOOGLE_CLIENT_SECRET: "  ", ...GITHUB_ENV, GITHUB_CALLBACK_URL: "" },
    });
    const providers = await ctx.app.inject({ method: "GET", url: "/api/auth/providers" });
    assert.deepEqual(providers.json(), {
      google: false,
      github: false,
      email: true,
      emailDelivery: "none",
    });
    const start = await ctx.app.inject({ method: "GET", url: "/api/auth/github/start" });
    assert.ok(String(start.headers.location).endsWith("/?auth_error=oauth_not_configured"));
  });

  it("rejects a provider error without creating a session", async () => {
    const ctx = await app({ env: GOOGLE_ENV });
    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/google/callback?error=access_denied",
    });
    assert.equal(response.statusCode, 302);
    assert.match(String(response.headers.location), /auth_error=access_denied/);
    assert.equal(
      response.cookies.some((entry) => entry.name === "dynix_session"),
      false,
    );
  });
});
