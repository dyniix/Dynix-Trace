import type { DatabaseSync } from "node:sqlite";
import type { ServerEnv } from "../env.ts";
import { AppError } from "../errors.ts";
import {
  createIdentity,
  createUser,
  findIdentity,
  findUserByEmail,
  findUserById,
  insertAuthToken,
  invalidateAuthTokens,
  normalizeEmail,
  consumeAuthToken,
  consumeOAuthState,
  findLiveSession,
  insertOAuthState,
  toPublicUser,
  updatePasswordHash,
  type PublicUser,
  type UserRecord,
} from "./repository.ts";
import {
  burnPasswordCheck,
  hashPassword,
  verifyPassword,
} from "./password.ts";
import {
  issueSession,
  revokeEverySession,
  type IssuedSession,
} from "./session.ts";
import { randomToken, sha256 } from "./tokens.ts";
import {
  createEmailProvider,
  passwordResetMessage,
  type EmailProvider,
  type EmailProviderName,
} from "./email.ts";
import { ensureAuthSchema, pruneAuthState } from "./schema.ts";
import {
  buildGitHubAuthorizationUrl,
  exchangeGitHubCode,
  fetchGitHubIdentity,
  isGitHubConfigured,
  type GitHubIdentity,
} from "./github.ts";
import {
  buildGoogleAuthorizationUrl,
  createGoogleIdTokenVerifier,
  exchangeGoogleCode,
  isGoogleConfigured,
  type GoogleIdTokenVerifier,
} from "./google.ts";
import { createPkcePair, createState, oauthBadState, oauthMisconfigured } from "./oauth.ts";

/**
 * Phase 6A-6D - the authentication service.
 *
 * It owns registration, sign-in, password reset and the OAuth
 * round trips. Everything the browser sends is treated as untrusted input; the
 * only authority is this database.
 */

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export type AuthenticatedResult = {
  user: PublicUser;
  session: IssuedSession;
};

export type AuthServiceDeps = {
  db: DatabaseSync;
  env: ServerEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
  emailProvider?: EmailProvider;
  verifyGoogleIdToken?: GoogleIdTokenVerifier;
};

export type RegisterInput = { email: string; password: string };
export type LoginInput = { email: string; password: string };

export type ProvidersStatus = {
  google: boolean;
  github: boolean;
  email: true;
  emailDelivery: EmailProviderName;
};

export type AuthService = {
  register(input: RegisterInput): Promise<{ user: PublicUser }>;
  login(input: LoginInput, meta: RequestMeta): Promise<AuthenticatedResult>;
  logout(rawToken: string | null): void;
  resolveUser(rawToken: string | null, nowMs?: number): PublicUser | null;
  requestPasswordReset(email: string): Promise<{ accepted: true; delivered: boolean }>;
  resetPassword(token: string, password: string): Promise<PublicUser>;
  startOAuth(provider: "google" | "github"): Promise<{ redirectUrl: string; state: string }>;
  completeGoogle(input: {
    code: string;
    state: string;
    stateCookie: string | null;
  }, meta: RequestMeta): Promise<AuthenticatedResult>;
  completeGithub(input: {
    code: string;
    state: string;
    stateCookie: string | null;
  }, meta: RequestMeta): Promise<AuthenticatedResult>;
  providers(): ProvidersStatus;
  emailProviderName(): EmailProviderName;
};

export type RequestMeta = {
  ip: string | null;
  userAgent: string | null;
};

function withTransaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("UNIQUE constraint failed");
}

function invalidCredentials(): AppError {
  return new AppError("INVALID_CREDENTIALS", 401, "Invalid email or password.");
}

function emailUnavailable(): AppError {
  return new AppError(
    "REGISTRATION_UNAVAILABLE",
    409,
    "This email address cannot be used to create a new account.",
  );
}

export function createAuthService(deps: AuthServiceDeps): AuthService {
  const { db, env } = deps;
  const now = deps.now ?? (() => Date.now());
  const fetchImpl = deps.fetchImpl ?? fetch;
  const authEnv = env.auth;
  const emailProvider =
    deps.emailProvider ??
    createEmailProvider({
      provider: authEnv.emailProvider,
      dataDir: env.dataDir,
      isProduction: authEnv.isProduction,
      smtp: authEnv.smtp,
    });
  const googleVerifier: GoogleIdTokenVerifier | null =
    deps.verifyGoogleIdToken ??
    (isGoogleConfigured(authEnv.google) ? createGoogleIdTokenVerifier(authEnv.google) : null);

  ensureAuthSchema(db);

  /**
   * Shared account resolution for both OAuth providers.
   *
   * A provider identity is matched on the provider's stable subject id first.
   * When no identity exists, a provider-verified email may link to an existing
   * account with the same verified address, including a local password
   * account. This is safe because Google and GitHub have both proven control
   * of that address before this function runs; unverified provider emails
   * never link and keep returning ACCOUNT_LINK_REQUIRED.
   */
  async function finishOAuth(
    provider: "google" | "github",
    profile: {
      subject: string;
      email: string;
      emailVerified: boolean;
      displayName: string | null;
      avatarUrl: string | null;
    },
    meta: RequestMeta,
  ): Promise<AuthenticatedResult> {
    const nowMs = now();
    const resolved = withTransaction(db, () => {
      const existing = findIdentity(db, provider, profile.subject);
      if (existing !== null) {
        const user = findUserById(db, existing.userId);
        if (user === null) {
          throw new AppError("OAUTH_IDENTITY_ORPHANED", 409, "This sign-in cannot be completed.");
        }
        return user;
      }
      const existingUser = findUserByEmail(db, profile.email);
      if (existingUser !== null) {
        // A provider-verified email links to the existing account with the
        // same address: Google and GitHub both require a verified email before
        // reaching here. This keeps a local password account, its scans and
        // its history intact when the owner later signs in with Google or
        // GitHub. Unverified provider emails must never take over an account.
        const canLink =
          profile.emailVerified && existingUser.emailVerifiedAt !== null;
        if (!canLink) {
          throw new AppError(
            "ACCOUNT_LINK_REQUIRED",
            409,
            "An account with this email already exists, but the provider email could not be verified. Sign in with your password instead.",
          );
        }
        createIdentity(db, {
          userId: existingUser.id,
          provider,
          subject: profile.subject,
          email: profile.email,
          emailVerified: profile.emailVerified,
          nowMs,
        });
        return existingUser;
      }
      const user = createUser(db, {
        email: profile.email,
        passwordHash: null,
        emailVerifiedAt: profile.emailVerified ? new Date(nowMs).toISOString() : null,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        nowMs,
      });
      createIdentity(db, {
        userId: user.id,
        provider,
        subject: profile.subject,
        email: profile.email,
        emailVerified: profile.emailVerified,
        nowMs,
      });
      return user;
    });
    const session = issueSession(db, {
      userId: resolved.id,
      ttlMs: authEnv.sessionTtlMs,
      ip: meta.ip,
      userAgent: meta.userAgent,
      nowMs,
    });
    return { user: toPublicUser(resolved), session };
  }

  return {
    async register(input) {
      const normalized = normalizeEmail(input.email);
      const passwordHash = await hashPassword(input.password);
      let created: UserRecord;
      try {
        created = withTransaction(db, () => {
          if (findUserByEmail(db, normalized) !== null) throw emailUnavailable();
          return createUser(db, {
            email: normalized,
            passwordHash,
            emailVerifiedAt: new Date(now()).toISOString(),
            nowMs: now(),
          });
        });
      } catch (error) {
        // A concurrent registration can win between the check and the insert;
        // the unique index turns that into the same safe error.
        if (isUniqueViolation(error)) throw emailUnavailable();
        throw error;
      }
      return { user: toPublicUser(created) };
    },

    async login(input, meta) {
      const user = findUserByEmail(db, input.email);
      if (user === null || user.passwordHash === null) {
        // Same cost as a real password check, so account existence cannot be
        // inferred from response time.
        await burnPasswordCheck(input.password);
        throw invalidCredentials();
      }
      const valid = await verifyPassword(user.passwordHash, input.password);
      if (!valid) throw invalidCredentials();
      const session = issueSession(db, {
        userId: user.id,
        ttlMs: authEnv.sessionTtlMs,
        ip: meta.ip,
        userAgent: meta.userAgent,
        nowMs: now(),
      });
      return { user: toPublicUser(user), session };
    },

    logout(rawToken) {
      if (rawToken === null) return;
      const session = findLiveSession(db, sha256(rawToken), now());
      if (session !== null) {
        db.prepare("UPDATE sessions SET revoked_at = ? WHERE token_hash = ?").run(
          new Date(now()).toISOString(),
          session.tokenHash,
        );
      }
    },

    resolveUser(rawToken, nowMs) {
      if (rawToken === null) return null;
      const session = findLiveSession(db, sha256(rawToken), nowMs ?? now());
      if (session === null) return null;
      const user = findUserById(db, session.userId);
      return user === null ? null : toPublicUser(user);
    },

    async requestPasswordReset(email) {
      const user = findUserByEmail(db, email);
      if (user === null || user.passwordHash === null) {
        return { accepted: true, delivered: false };
      }
      const token = randomToken(32);
      const nowMs = now();
      withTransaction(db, () => {
        invalidateAuthTokens(db, user.id, "password_reset", nowMs);
        insertAuthToken(db, {
          userId: user.id,
          kind: "password_reset",
          tokenHash: sha256(token),
          ttlMs: PASSWORD_RESET_TTL_MS,
          nowMs,
        });
      });
      const delivery = await emailProvider.send(
        passwordResetMessage(
          authEnv.appOrigin,
          user.emailOriginal,
          token,
          Math.round(PASSWORD_RESET_TTL_MS / 60_000),
        ),
      );
      return { accepted: true, delivered: delivery.delivered };
    },

    async resetPassword(token, password) {
      const userId = consumeAuthToken(db, "password_reset", sha256(token), now());
      if (userId === null) {
        throw new AppError(
          "PASSWORD_RESET_TOKEN_INVALID",
          400,
          "This password reset link is invalid or has expired.",
        );
      }
      const passwordHash = await hashPassword(password);
      const nowMs = now();
      withTransaction(db, () => {
        updatePasswordHash(db, userId, passwordHash, nowMs);
        invalidateAuthTokens(db, userId, "password_reset", nowMs);
        // A reset invalidates every existing session, including a possibly
        // stolen one.
        revokeEverySession(db, userId, nowMs);
      });
      const user = findUserById(db, userId);
      if (user === null) {
        throw new AppError("PASSWORD_RESET_TOKEN_INVALID", 400, "This link is invalid.");
      }
      return toPublicUser(user);
    },

    async startOAuth(provider) {
      pruneAuthState(db, now());
      if (provider === "google") {
        if (!isGoogleConfigured(authEnv.google) || googleVerifier === null) {
          throw oauthMisconfigured("Google");
        }
        const { state, nonce } = createState();
        const pkce = createPkcePair();
        insertOAuthState(db, {
          stateHash: sha256(state),
          provider: "google",
          codeVerifier: pkce.verifier,
          nonce,
          ttlMs: OAUTH_STATE_TTL_MS,
          nowMs: now(),
        });
        return {
          state,
          redirectUrl: buildGoogleAuthorizationUrl(authEnv.google, {
            state,
            nonce,
            codeChallenge: pkce.challenge,
          }),
        };
      }
      if (!isGitHubConfigured(authEnv.github)) {
        throw oauthMisconfigured("GitHub");
      }
      const { state } = createState();
      insertOAuthState(db, {
        stateHash: sha256(state),
        provider: "github",
        codeVerifier: null,
        nonce: null,
        ttlMs: OAUTH_STATE_TTL_MS,
        nowMs: now(),
      });
      return { state, redirectUrl: buildGitHubAuthorizationUrl(authEnv.github, state) };
    },

    async completeGoogle(input, meta) {
      if (!isGoogleConfigured(authEnv.google) || googleVerifier === null) {
        throw oauthMisconfigured("Google");
      }
      if (input.stateCookie === null || input.stateCookie !== input.state) {
        throw oauthBadState();
      }
      const record = consumeOAuthState(db, sha256(input.state), "google", now());
      if (record === null || record.codeVerifier === null) throw oauthBadState();
      const idToken = await exchangeGoogleCode(
        authEnv.google,
        { code: input.code, codeVerifier: record.codeVerifier },
        fetchImpl,
      );
      const claims = await googleVerifier(idToken, record.nonce);
      return finishOAuth("google", {
        subject: claims.subject,
        email: claims.email,
        emailVerified: claims.emailVerified,
        displayName: claims.name,
        avatarUrl: claims.picture,
      }, meta);
    },

    async completeGithub(input, meta) {
      if (!isGitHubConfigured(authEnv.github)) throw oauthMisconfigured("GitHub");
      if (input.stateCookie === null || input.stateCookie !== input.state) {
        throw oauthBadState();
      }
      const record = consumeOAuthState(db, sha256(input.state), "github", now());
      if (record === null) throw oauthBadState();
      const accessToken = await exchangeGitHubCode(authEnv.github, input.code, fetchImpl);
      let identity: GitHubIdentity;
      try {
        identity = await fetchGitHubIdentity(accessToken, fetchImpl);
      } finally {
        // The token is only needed to read the profile; it is not persisted.
      }
      if (identity.email === null || !identity.emailVerified) {
        throw new AppError(
          "OAUTH_EMAIL_UNAVAILABLE",
          403,
          "GitHub did not provide a verified email address. Make a verified email primary on GitHub and try again.",
        );
      }
      return finishOAuth("github", {
        subject: identity.subject,
        email: identity.email,
        emailVerified: true,
        displayName: identity.name ?? identity.login,
        avatarUrl: identity.avatarUrl,
      }, meta);
    },

    providers() {
      return {
        google: isGoogleConfigured(authEnv.google),
        github: isGitHubConfigured(authEnv.github),
        email: true,
        emailDelivery: emailProvider.name,
      };
    },

    emailProviderName() {
      return emailProvider.name;
    },
  };
}
