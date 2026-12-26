import type { DatabaseSync } from "node:sqlite";
import { isoAfter, isExpired, isoNow, randomToken } from "./tokens.ts";

/**
 * Phase 6A - the persistence layer of the authentication module.
 *
 * All functions are synchronous because the project's database driver
 * (`node:sqlite`) is synchronous. Multi-step writes are wrapped in explicit
 * transactions by the service layer.
 */

export type OAuthProvider = "google" | "github";

export type UserRecord = {
  id: string;
  email: string;
  emailOriginal: string;
  emailVerifiedAt: string | null;
  passwordHash: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicUser = {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  createdAt: string;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function asNullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : asString(value);
}

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: asString(row.id),
    email: asString(row.email),
    emailOriginal: asString(row.email_original),
    emailVerifiedAt: asNullableString(row.email_verified_at),
    passwordHash: asNullableString(row.password_hash),
    displayName: asNullableString(row.display_name),
    avatarUrl: asNullableString(row.avatar_url),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerifiedAt !== null,
    hasPassword: user.passwordHash !== null,
    createdAt: user.createdAt,
  };
}

/** Trimmed and lower-cased; the unique index lives on this representation. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function findUserByEmail(db: DatabaseSync, email: string): UserRecord | null {
  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(normalizeEmail(email));
  return row === undefined ? null : mapUser(row as Record<string, unknown>);
}

export function findUserById(db: DatabaseSync, id: string): UserRecord | null {
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  return row === undefined ? null : mapUser(row as Record<string, unknown>);
}

export type NewUser = {
  email: string;
  passwordHash: string | null;
  emailVerifiedAt: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  nowMs?: number;
};

export function createUser(db: DatabaseSync, input: NewUser): UserRecord {
  const nowMs = input.nowMs ?? Date.now();
  const now = isoNow(nowMs);
  const id = `usr_${randomToken(16)}`;
  db.prepare(
    `INSERT INTO users
       (id, email, email_original, email_verified_at, password_hash, display_name, avatar_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    normalizeEmail(input.email),
    input.email.trim(),
    input.emailVerifiedAt,
    input.passwordHash,
    input.displayName ?? null,
    input.avatarUrl ?? null,
    now,
    now,
  );
  const created = findUserById(db, id);
  if (created === null) throw new Error("User insert did not persist.");
  return created;
}

export function markEmailVerified(db: DatabaseSync, userId: string, nowMs: number = Date.now()): void {
  db.prepare(
    "UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ? AND email_verified_at IS NULL",
  ).run(isoNow(nowMs), isoNow(nowMs), userId);
}

export function updatePasswordHash(
  db: DatabaseSync,
  userId: string,
  passwordHash: string,
  nowMs: number = Date.now(),
): void {
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
    passwordHash,
    isoNow(nowMs),
    userId,
  );
}

export type OAuthIdentityRecord = {
  id: string;
  userId: string;
  provider: OAuthProvider;
  providerSubject: string;
  emailAtProvider: string | null;
  emailVerified: boolean;
};

export function findIdentity(
  db: DatabaseSync,
  provider: OAuthProvider,
  subject: string,
): OAuthIdentityRecord | null {
  const row = db
    .prepare(
      "SELECT * FROM oauth_identities WHERE provider = ? AND provider_subject = ?",
    )
    .get(provider, subject);
  if (row === undefined) return null;
  const record = row as Record<string, unknown>;
  return {
    id: asString(record.id),
    userId: asString(record.user_id),
    provider: asString(record.provider) as OAuthProvider,
    providerSubject: asString(record.provider_subject),
    emailAtProvider: asNullableString(record.email_at_provider),
    emailVerified: Number(record.email_verified) === 1,
  };
}

/**
 * True when the account already owns at least one verified provider identity.
 * Only such accounts may be linked to another verified provider automatically.
 * Password accounts stay behind the explicit-link requirement.
 */
export function hasVerifiedOAuthIdentity(db: DatabaseSync, userId: string): boolean {
  const row = db
    .prepare(
      "SELECT 1 AS found FROM oauth_identities WHERE user_id = ? AND email_verified = 1 LIMIT 1",
    )
    .get(userId);
  return row !== undefined;
}

export function createIdentity(
  db: DatabaseSync,
  input: {
    userId: string;
    provider: OAuthProvider;
    subject: string;
    email: string | null;
    emailVerified: boolean;
    nowMs?: number;
  },
): void {
  const now = isoNow(input.nowMs ?? Date.now());
  db.prepare(
    `INSERT INTO oauth_identities
       (id, user_id, provider, provider_subject, email_at_provider, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `oid_${randomToken(16)}`,
    input.userId,
    input.provider,
    input.subject,
    input.email,
    input.emailVerified ? 1 : 0,
    now,
    now,
  );
}

export type SessionRecord = {
  tokenHash: string;
  userId: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
};

export function insertSession(
  db: DatabaseSync,
  input: {
    tokenHash: string;
    userId: string;
    expiresAtMs: number;
    nowMs?: number;
    ip: string | null;
    userAgent: string | null;
  },
): void {
  const nowMs = input.nowMs ?? Date.now();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at, revoked_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(
    input.tokenHash,
    input.userId,
    isoNow(nowMs),
    isoNow(nowMs),
    isoNow(input.expiresAtMs),
    input.ip,
    input.userAgent,
  );
}

/** Returns the user id for a live session, or null for expired/revoked ones. */
export function findLiveSession(
  db: DatabaseSync,
  tokenHash: string,
  nowMs: number = Date.now(),
): SessionRecord | null {
  const row = db.prepare("SELECT * FROM sessions WHERE token_hash = ?").get(tokenHash);
  if (row === undefined) return null;
  const record = row as Record<string, unknown>;
  const session: SessionRecord = {
    tokenHash: asString(record.token_hash),
    userId: asString(record.user_id),
    createdAt: asString(record.created_at),
    lastSeenAt: asString(record.last_seen_at),
    expiresAt: asString(record.expires_at),
    revokedAt: asNullableString(record.revoked_at),
  };
  if (session.revokedAt !== null || isExpired(session.expiresAt, nowMs)) return null;
  return session;
}

export function touchSession(db: DatabaseSync, tokenHash: string, nowMs: number = Date.now()): void {
  db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(
    isoNow(nowMs),
    tokenHash,
  );
}

export function revokeSessionByHash(db: DatabaseSync, tokenHash: string, nowMs: number = Date.now()): void {
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL").run(
    isoNow(nowMs),
    tokenHash,
  );
}

export function revokeAllUserSessions(
  db: DatabaseSync,
  userId: string,
  nowMs: number = Date.now(),
): number {
  const result = db
    .prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL")
    .run(isoNow(nowMs), userId);
  return Number(result.changes);
}

export type AuthTokenKind = "email_verification" | "password_reset";

export function insertAuthToken(
  db: DatabaseSync,
  input: {
    userId: string;
    kind: AuthTokenKind;
    tokenHash: string;
    ttlMs: number;
    nowMs?: number;
  },
): void {
  const nowMs = input.nowMs ?? Date.now();
  db.prepare(
    `INSERT INTO auth_tokens (id, user_id, kind, token_hash, created_at, expires_at, consumed_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)`,
  ).run(
    `tok_${randomToken(16)}`,
    input.userId,
    input.kind,
    input.tokenHash,
    isoNow(nowMs),
    isoAfter(nowMs, input.ttlMs),
  );
}

/**
 * Atomically consumes a token. The `consumed_at IS NULL` predicate in the
 * UPDATE makes a second use of the same token a no-op, which is what makes the
 * tokens single-use even under concurrent requests.
 */
export function consumeAuthToken(
  db: DatabaseSync,
  kind: AuthTokenKind,
  tokenHash: string,
  nowMs: number = Date.now(),
): string | null {
  const row = db
    .prepare(
      `UPDATE auth_tokens SET consumed_at = ?
       WHERE token_hash = ? AND kind = ? AND consumed_at IS NULL AND expires_at > ?
       RETURNING user_id`,
    )
    .get(isoNow(nowMs), tokenHash, kind, isoNow(nowMs));
  if (row === undefined) return null;
  return asString((row as Record<string, unknown>).user_id);
}

export function invalidateAuthTokens(
  db: DatabaseSync,
  userId: string,
  kind: AuthTokenKind,
  nowMs: number = Date.now(),
): void {
  db.prepare(
    "UPDATE auth_tokens SET consumed_at = ? WHERE user_id = ? AND kind = ? AND consumed_at IS NULL",
  ).run(isoNow(nowMs), userId, kind);
}

export type OAuthStateRecord = {
  provider: OAuthProvider;
  codeVerifier: string | null;
  nonce: string | null;
};

export function insertOAuthState(
  db: DatabaseSync,
  input: {
    stateHash: string;
    provider: OAuthProvider;
    codeVerifier: string | null;
    nonce: string | null;
    ttlMs: number;
    nowMs?: number;
  },
): void {
  const nowMs = input.nowMs ?? Date.now();
  db.prepare(
    `INSERT INTO oauth_states (state_hash, provider, code_verifier, nonce, created_at, expires_at, consumed_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)`,
  ).run(
    input.stateHash,
    input.provider,
    input.codeVerifier,
    input.nonce,
    isoNow(nowMs),
    isoAfter(nowMs, input.ttlMs),
  );
}

export function consumeOAuthState(
  db: DatabaseSync,
  stateHash: string,
  provider: OAuthProvider,
  nowMs: number = Date.now(),
): OAuthStateRecord | null {
  const row = db
    .prepare(
      `UPDATE oauth_states SET consumed_at = ?
       WHERE state_hash = ? AND provider = ? AND consumed_at IS NULL AND expires_at > ?
       RETURNING provider, code_verifier, nonce`,
    )
    .get(isoNow(nowMs), stateHash, provider, isoNow(nowMs));
  if (row === undefined) return null;
  const record = row as Record<string, unknown>;
  return {
    provider: asString(record.provider) as OAuthProvider,
    codeVerifier: asNullableString(record.code_verifier),
    nonce: asNullableString(record.nonce),
  };
}
