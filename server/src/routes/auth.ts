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
} from "../auth/session.ts";

/**
 * Phase 6A-6D - the HTTP surface of authentication.
 *
 * Every endpoint validates its input, returns a safe error body and never
 * echoes a token, a hash or a provider secret. State-changing requests are
 * protected by the HttpOnly SameSite=Lax session cookie plus the loopback-only
 * bind; OAuth callbacks additionally require the single-use state cookie.
 */

export const OAUTH_STATE_COOKIE = "dynix_oauth_state";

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
    try {
      const started = await auth.startOAuth(provider);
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
    if (query.error !== undefined || query.code === undefined || query.state === undefined) {
      return redirectToApp(env, reply, "auth_error=access_denied");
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

  app.get("/api/auth/google/start", oauthStart("google"));
  app.get("/api/auth/google/callback", oauthCallback("google"));
  app.get("/api/auth/github/start", oauthStart("github"));
  app.get("/api/auth/github/callback", oauthCallback("github"));
}
