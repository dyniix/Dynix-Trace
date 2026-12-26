import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import type { Algorithm } from "@node-rs/argon2";

/**
 * Phase 6A - password hashing.
 *
 * Argon2id with the OWASP-recommended baseline (19 MiB, 2 iterations, 1 lane).
 * The parameters live in the encoded hash, so verification keeps working if
 * they are tuned later. Plaintext passwords are never persisted or logged.
 */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 256;

export const ARGON2_OPTIONS = {
  algorithm: 2 as Algorithm,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const;

/**
 * A real Argon2id hash of a random value. It is verified when no account
 * matches the submitted email, so a failed login costs the same as a
 * successful one and cannot be used to enumerate accounts by timing.
 */
export const TIMING_EQUALIZER_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$KvnpRa8Ia8z1AEXd/xE3NQ$aRDrss50Ns5WNaxoqoPLfUryBHTvmgJSjKYTjHvxdBw";

export async function hashPassword(password: string): Promise<string> {
  return argonHash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(hashValue, password, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}

/** Burns a full verification pass so unknown-email logins take as long. */
export async function burnPasswordCheck(password: string): Promise<void> {
  await verifyPassword(TIMING_EQUALIZER_HASH, password);
}

export type PasswordPolicyError = "too_short" | "too_long" | null;

export function checkPasswordPolicy(password: string): PasswordPolicyError {
  if (password.length < PASSWORD_MIN_LENGTH) return "too_short";
  if (password.length > PASSWORD_MAX_LENGTH) return "too_long";
  return null;
}
