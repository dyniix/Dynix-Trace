import type { DatabaseSync } from "node:sqlite";

/**
 * Phase 6A - additive authentication schema.
 *
 * This extends the existing database in place. Every statement is
 * `IF NOT EXISTS`, so starting the backend against a database created by an
 * earlier phase neither drops nor rewrites existing scans and findings.
 *
 * Secrets are stored hashed:
 * - `sessions.token_hash`, `auth_tokens.token_hash` and
 *   `oauth_states.state_hash` hold SHA-256 digests, never the raw values.
 * - `users.password_hash` holds an Argon2id encoded hash.
 */
const AUTH_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_original TEXT NOT NULL,
  email_verified_at TEXT,
  password_hash TEXT,
  display_name TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS oauth_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'github')),
  provider_subject TEXT NOT NULL,
  email_at_provider TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (provider, provider_subject)
);

CREATE INDEX IF NOT EXISTS idx_oauth_identities_user ON oauth_identities(user_id);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_kind ON auth_tokens(user_id, kind);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  ip TEXT,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'github')),
  code_verifier TEXT,
  nonce TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expiry ON oauth_states(expires_at);
`;

export function ensureAuthSchema(db: DatabaseSync): void {
  db.exec(AUTH_SCHEMA);
  // Local password accounts have no verification step at all. Rows created
  // before auto-verification (or by an older build) still carry a NULL
  // timestamp; stamp them so the API never reports a local account as
  // unverified.
  db.prepare(
    `UPDATE users
        SET email_verified_at = COALESCE(created_at, updated_at)
      WHERE password_hash IS NOT NULL AND email_verified_at IS NULL`,
  ).run();
}

/** Deletes expired or consumed one-shot rows. Called opportunistically. */
export function pruneAuthState(db: DatabaseSync, nowMs: number = Date.now()): void {
  const now = new Date(nowMs).toISOString();
  db.prepare(
    "DELETE FROM oauth_states WHERE expires_at <= ? OR consumed_at IS NOT NULL",
  ).run(now);
  db.prepare("DELETE FROM auth_tokens WHERE expires_at <= ?").run(now);
  db.prepare(
    "DELETE FROM sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL",
  ).run(now);
}
