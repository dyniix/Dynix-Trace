import { createHash } from "node:crypto";
import { AppError } from "../errors.ts";
import { randomToken } from "./tokens.ts";

/**
 * Phase 6A - shared OAuth 2.0 primitives (PKCE, state, nonce, safe errors).
 */

export const OAUTH_HTTP_TIMEOUT_MS = 10_000;

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomToken(32);
  const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
  return { verifier, challenge };
}

export function createState(): { state: string; nonce: string } {
  return { state: randomToken(32), nonce: randomToken(16) };
}

export function oauthError(message: string, details?: unknown): AppError {
  return new AppError("OAUTH_FAILED", 502, message, details);
}

export function oauthMisconfigured(provider: string): AppError {
  return new AppError(
    "OAUTH_NOT_CONFIGURED",
    503,
    `${provider} sign-in is not configured on this server.`,
  );
}

export function oauthBadState(): AppError {
  return new AppError(
    "OAUTH_INVALID_STATE",
    400,
    "The sign-in request could not be verified. Start the sign-in again.",
  );
}

export function formBody(values: Record<string, string>): URLSearchParams {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    body.set(key, value);
  }
  return body;
}
