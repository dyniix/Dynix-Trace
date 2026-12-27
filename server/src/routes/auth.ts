import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServerEnv } from "../env.ts";
import { AppError } from "../errors.ts";
import type { AuthService, RequestMeta } from "../auth/service.ts";
import { AUTH_LIMITS, attemptKey, type AuthRateLimiter } from "../auth/attempt-limiter.ts";
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
  type IssuedSession,
} from "../auth/session.ts";
import { sha256 } from "../auth/tokens.ts";

/**
 * Phase 6A-6D - the HTTP surface of authentication.
 *
 * Every endpoint validates its input, returns a safe error body and never
 * echoes a token, a hash or a provider secret. State-changing requests are
 * protected by the HttpOnly SameSite=Lax session cookie plus the loopback-only
 * bind; OAuth callbacks additionally require the single-use state cookie.
 */

export const OAUTH_STATE_COOKIE = "dynix_oauth_state";

/**
 * Desktop system-browser OAuth bridge. Google and GitHub reject embedded
 * Electron windows, so the desktop shell opens the provider in the user's
 * default browser with a random one-time nonce. The callback parks the issued
 * session in memory for that nonce and the desktop shell polls for it. The
 * session is never placed in a URL and the exchange is valid for two minutes.
 */
const DESKTOP_NONCE_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const DESKTOP_PENDING_TTL_MS = 10 * 60 * 1000;
const DESKTOP_COMPLETED_TTL_MS = 2 * 60 * 1000;

type DesktopOAuthOutcome =
  | { status: "pending"; expiresAtMs: number }
  | { status: "completed"; session: IssuedSession; expiresAtMs: number }
  | { status: "failed"; error: string; expiresAtMs: number };

function desktopCompletionPage(ok: boolean): string {
  const heading = ok ? "Sign-in complete" : "Sign-in was not completed";
  const detail = ok
    ? "You can close this tab and return to DYNIX TRACE."
    : "Return to DYNIX TRACE and try again.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DYNIX TRACE</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1518;color:#e8f1f2;font:16px/1.5 system-ui,Segoe UI,sans-serif}main{max-width:420px;padding:32px;text-align:center}h1{font-size:22px;margin:0 0 12px}p{margin:0;color:#9fb3b8}</style></head><body><main><h1>${heading}</h1><p>${detail}</p></main></body></html>`;
}

const emailSchema = z.email().max(254);
const passwordSchema = z.string().min(8).max(256);

const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});

const emailOnlySchema = z.object({ email: emailSchema });

const resetSchema = z.object({
  token: z.string().min(20).max(256),
  password: passwordSchema,
});

const callbackSchema = z.object({
  state: z.string().min(20).max(256).optional(),
  code: z.string().min(1).max(4096).optional(),
  error: z.string().max(200).optional(),
});

function meta(request: FastifyRequest): RequestMeta {
  const agent = request.headers["user-agent"];
  return {
    ip: request.ip ?? null,
    userAgent: typeof agent === "string" ? agent.slice(0, 300) : null,
  };
}

function oauthStateCookieConfig(env: ServerEnv) {
  return {
    path: "/api/auth",
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: "lax" as const,
    maxAge: 10 * 60,
  };
}

function redirectToApp(env: ServerEnv, reply: FastifyReply, query: string): FastifyReply {
  return reply.redirect(`${env.auth.appOrigin}/?${query}`);
}

export type AuthRouteDeps = {
  auth: AuthService;
  env: ServerEnv;
  limiter: AuthRateLimiter;
};

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { auth, env, limiter } = deps;
  const desktopOAuthByNonce = new Map<string, DesktopOAuthOutcome>();
  const desktopNonceByStateHash = new Map<string, { nonce: string; expiresAtMs: number }>();

  function pruneDesktopOAuth(nowMs: number): void {
    for (const [nonce, entry] of desktopOAuthByNonce) {
      if (entry.expiresAtMs <= nowMs) desktopOAuthByNonce.delete(nonce);
    }
    for (const [stateHash, entry] of desktopNonceByStateHash) {
      if (entry.expiresAtMs <= nowMs) desktopNonceByStateHash.delete(stateHash);
    }
  }

  function settleDesktopOAuth(
    nonce: string | null,
    outcome: { status: "completed"; session: IssuedSession } | { status: "failed"; error: string },
  ): void {
    if (nonce === null) return;
    const current = desktopOAuthByNonce.get(nonce);
    const nowMs = Date.now();
    if (!current || current.status !== "pending" || current.expiresAtMs <= nowMs) return;
    desktopOAuthByNonce.set(nonce, {
      ...outcome,
      expiresAtMs: nowMs + DESKTOP_COMPLETED_TTL_MS,
    });
  }

  app.post("/api/auth/register", async (request, reply) => {
    const body = registerSchema.parse(request.body);
    limiter.consume(attemptKey("register", request.ip, ""), AUTH_LIMITS.register);
    const result = await auth.register({ email: body.email, password: body.password });
    return reply.status(201).send({ user: result.user });
  });

  app.post("/api/auth/login", async (request, reply) => {
    const body = loginSchema.parse(request.body);
    limiter.consume(
      attemptKey("login", request.ip, body.email),
      AUTH_LIMITS.login,
    );
    const result = await auth.login(
      { email: body.email, password: body.password },
      meta(request),
    );
    setSessionCookie(reply, result.session, {
      secure: env.auth.cookieSecure,
      ttlMs: env.auth.sessionTtlMs,
    });
    return reply.send({ user: result.user });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    auth.logout(readSessionToken(request));
    clearSessionCookie(reply, {
      secure: env.auth.cookieSecure,
      ttlMs: env.auth.sessionTtlMs,
    });
    return reply.send({ ok: true });
  });

  app.get("/api/auth/me", async (request, reply) => {
    const user = auth.resolveUser(readSessionToken(request));
    if (user === null) {
      throw new AppError("UNAUTHENTICATED", 401, "No active session.");
    }
    return reply.send({ user });
  });

  app.get("/api/auth/providers", async () => auth.providers());

  app.post("/api/auth/password/forgot", async (request, reply) => {
    const body = emailOnlySchema.parse(request.body);
    limiter.consume(
      attemptKey("forgot", request.ip, body.email),
      AUTH_LIMITS.passwordForgot,
    );
    const result = await auth.requestPasswordReset(body.email);
    return reply.status(202).send({
      status: "accepted",
      emailDelivered: result.delivered,
    });
  });

  app.post("/api/auth/password/reset", async (request, reply) => {
    const body = resetSchema.parse(request.body);
    limiter.consume(attemptKey("reset", request.ip, ""), AUTH_LIMITS.passwordReset);
    await auth.resetPassword(body.token, body.password);
    clearSessionCookie(reply, {
      secure: env.auth.cookieSecure,
      ttlMs: env.auth.sessionTtlMs,
    });
    return reply.send({ ok: true });
  });

  const oauthStart = (provider: "google" | "github") => async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const rawNonce = (request.query as Record<string, unknown> | undefined)?.desktop_nonce;
    let desktopNonce: string | null = null;
    if (rawNonce !== undefined) {
      if (typeof rawNonce !== "string" || !DESKTOP_NONCE_PATTERN.test(rawNonce)) {
        return redirectToApp(env, reply, "auth_error=invalid_request");
      }
      desktopNonce = rawNonce;
    }
    try {
      const started = await auth.startOAuth(provider);
      if (desktopNonce !== null) {
        const nowMs = Date.now();
        pruneDesktopOAuth(nowMs);
        desktopOAuthByNonce.set(desktopNonce, {
          status: "pending",
          expiresAtMs: nowMs + DESKTOP_PENDING_TTL_MS,
        });
        desktopNonceByStateHash.set(sha256(started.state), {
          nonce: desktopNonce,
          expiresAtMs: nowMs + DESKTOP_PENDING_TTL_MS,
        });
      }
      reply.setCookie(OAUTH_STATE_COOKIE, started.state, oauthStateCookieConfig(env));
      return reply.redirect(started.redirectUrl);
    } catch (error) {
      if (error instanceof AppError) {
        return redirectToApp(
          env,
          reply,
          `auth_error=${encodeURIComponent(error.code.toLowerCase())}`,
        );
      }
      request.log.error(error);
      return redirectToApp(env, reply, "auth_error=server_error");
    }
  };

  const oauthCallback = (provider: "google" | "github") => async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const raw = callbackSchema.safeParse(request.query);
    reply.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieConfig(env));
    if (!raw.success) {
      return redirectToApp(env, reply, "auth_error=invalid_callback");
    }
    const query = raw.data;
    let desktopNonce: string | null = null;
    if (query.state !== undefined) {
      const stateHash = sha256(query.state);
      desktopNonce = desktopNonceByStateHash.get(stateHash)?.nonce ?? null;
      desktopNonceByStateHash.delete(stateHash);
    }
    const fail = (code: string): FastifyReply => {
      if (desktopNonce !== null) {
        settleDesktopOAuth(desktopNonce, { status: "failed", error: code });
        return reply
          .header("Cache-Control", "no-store")
          .type("text/html; charset=utf-8")
          .send(desktopCompletionPage(false));
      }
      return redirectToApp(env, reply, `auth_error=${encodeURIComponent(code)}`);
    };
    if (query.error !== undefined || query.code === undefined || query.state === undefined) {
      return fail("access_denied");
    }
    const stateCookie = request.cookies?.[OAUTH_STATE_COOKIE] ?? null;
    try {
      const result =
        provider === "google"
          ? await auth.completeGoogle(
              { code: query.code, state: query.state, stateCookie },
              meta(request),
            )
          : await auth.completeGithub(
              { code: query.code, state: query.state, stateCookie },
              meta(request),
            );
      if (desktopNonce !== null) {
        settleDesktopOAuth(desktopNonce, { status: "completed", session: result.session });
        return reply
          .header("Cache-Control", "no-store")
          .type("text/html; charset=utf-8")
          .send(desktopCompletionPage(true));
      }
      setSessionCookie(reply, result.session, {
        secure: env.auth.cookieSecure,
        ttlMs: env.auth.sessionTtlMs,
      });
      return redirectToApp(env, reply, "auth=success");
    } catch (error) {
      if (error instanceof AppError) {
        request.log.warn(
          { provider, code: error.code },
          "OAuth callback rejected",
        );
        return fail(error.code.toLowerCase());
      }
      request.log.error(error);
      return fail("server_error");
    }
  };

  app.get("/api/auth/desktop/complete", async (request, reply) => {
    const rawNonce = (request.query as Record<string, unknown> | undefined)?.nonce;
    if (typeof rawNonce !== "string" || !DESKTOP_NONCE_PATTERN.test(rawNonce)) {
      throw new AppError("INVALID_REQUEST", 400, "Invalid desktop sign-in request.");
    }
    const nowMs = Date.now();
    pruneDesktopOAuth(nowMs);
    reply.header("Cache-Control", "no-store");
    const entry = desktopOAuthByNonce.get(rawNonce);
    if (entry === undefined) {
      return reply.status(404).send({ status: "expired" });
    }
    if (entry.status === "pending") {
      return reply.status(202).send({ status: "pending" });
    }
    desktopOAuthByNonce.delete(rawNonce);
    if (entry.status === "failed") {
      return reply.send({ status: "failed", error: entry.error });
    }
    return reply.send({
      status: "completed",
      sessionToken: entry.session.token,
      expiresAtMs: entry.session.expiresAtMs,
    });
  });

  app.get("/api/auth/google/start", oauthStart("google"));
  app.get("/api/auth/google/callback", oauthCallback("google"));
  app.get("/api/auth/github/start", oauthStart("github"));
  app.get("/api/auth/github/callback", oauthCallback("github"));
}
