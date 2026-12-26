import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Phase 6A - opaque credential helpers.
 *
 * Every secret the authentication layer hands out (session token, email
 * verification token, password reset token, OAuth state) is generated here and
 * only ever stored as a SHA-256 digest. A leaked database therefore cannot be
 * replayed against the API.
 */

/** A URL-safe random string with 256 bits of entropy by default. */
export function randomToken(bytes: number = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Constant-time comparison of two digests of equal length. */
export function digestsEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  return timingSafeEqual(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

export function isoNow(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString();
}

export function isoAfter(fromMs: number, deltaMs: number): string {
  return new Date(fromMs + deltaMs).toISOString();
}

export function isExpired(expiresAt: string, nowMs: number = Date.now()): boolean {
  const parsed = Date.parse(expiresAt);
  return Number.isNaN(parsed) || parsed <= nowMs;
}
