import type { FastifyReply, FastifyRequest } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import {
  findLiveSession,
  findUserById,
  insertSession,
  revokeAllUserSessions,
  revokeSessionByHash,
  touchSession,
  type PublicUser,
  type UserRecord,
  toPublicUser,
} from "./repository.ts";
import { randomToken, sha256 } from "./tokens.ts";

/**
 * Phase 6A - server-managed browser sessions.
 *
 * The browser only ever holds an opaque random token in an HttpOnly cookie.
 * The database stores its SHA-256 digest, so a database read does not yield a
 * usable session. A fresh token is issued on every authentication, which is
 * the session-rotation step that prevents session fixation.
 */

export const SESSION_COOKIE = "dynix_session";
export const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type SessionCookieConfig = {
  secure: boolean;
  ttlMs: number;
};

export type IssuedSession = {
  token: string;
  expiresAtMs: number;
};

export function readSessionToken(request: FastifyRequest): string | null {
  const raw = request.cookies?.[SESSION_COOKIE];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function issueSession(
  db: DatabaseSync,
  input: {
    userId: string;
    ttlMs: number;
    ip: string | null;
    userAgent: string | null;
    nowMs?: number;
  },
): IssuedSession {
  const nowMs = input.nowMs ?? Date.now();
  const token = randomToken(32);
  const expiresAtMs = nowMs + input.ttlMs;
  insertSession(db, {
    tokenHash: sha256(token),
    userId: input.userId,
    expiresAtMs,
    nowMs,
    ip: input.ip,
    userAgent: input.userAgent,
  });
  return { token, expiresAtMs };
}

export type ResolvedSession = {
  tokenHash: string;
  user: UserRecord;
};

export function resolveSession(
  db: DatabaseSync,
  rawToken: string | null,
  nowMs: number = Date.now(),
): ResolvedSession | null {
  if (rawToken === null) return null;
  const tokenHash = sha256(rawToken);
  const session = findLiveSession(db, tokenHash, nowMs);
  if (session === null) return null;
  const user = findUserById(db, session.userId);
  if (user === null) return null;
  return { tokenHash, user };
}

export function touchResolvedSession(
  db: DatabaseSync,
  tokenHash: string,
  nowMs: number = Date.now(),
): void {
  touchSession(db, tokenHash, nowMs);
}

export function revokeCurrentSession(
  db: DatabaseSync,
  rawToken: string | null,
  nowMs: number = Date.now(),
): void {
  if (rawToken === null) return;
  revokeSessionByHash(db, sha256(rawToken), nowMs);
}

export function revokeEverySession(db: DatabaseSync, userId: string, nowMs?: number): number {
  return revokeAllUserSessions(db, userId, nowMs);
}

export function setSessionCookie(
  reply: FastifyReply,
  session: IssuedSession,
  config: SessionCookieConfig,
): void {
  reply.setCookie(SESSION_COOKIE, session.token, {
    path: "/",
    httpOnly: true,
    secure: config.secure,
    sameSite: "lax",
    expires: new Date(session.expiresAtMs),
  });
}

export function clearSessionCookie(reply: FastifyReply, config: SessionCookieConfig): void {
  reply.clearCookie(SESSION_COOKIE, {
    path: "/",
    httpOnly: true,
    secure: config.secure,
    sameSite: "lax",
  });
}

export function sessionUser(token: string | null, db: DatabaseSync): PublicUser | null {
  const resolved = resolveSession(db, token);
  return resolved === null ? null : toPublicUser(resolved.user);
}
