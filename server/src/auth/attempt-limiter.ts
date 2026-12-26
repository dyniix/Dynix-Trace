import { AppError } from "../errors.ts";

/**
 * Phase 6A - an in-memory sliding-window limiter for authentication attempts.
 *
 * The backend is a single-process local service, so an in-memory window is
 * sufficient and avoids growing the database with every failed login. The
 * clock is injectable so the behaviour can be tested deterministically.
 */

export type LimitRule = {
  max: number;
  windowMs: number;
};

export const AUTH_LIMITS = {
  login: { max: 10, windowMs: 15 * 60_000 },
  register: { max: 5, windowMs: 60 * 60_000 },
  passwordForgot: { max: 5, windowMs: 60 * 60_000 },
  passwordReset: { max: 10, windowMs: 60 * 60_000 },
} as const satisfies Record<string, LimitRule>;

const MAX_TRACKED_KEYS = 10_000;

export type LimitDecision = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};

export class AuthRateLimiter {
  private readonly now: () => number;
  private readonly hits = new Map<string, number[]>();

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  check(key: string, rule: LimitRule): LimitDecision {
    const now = this.now();
    const cutoff = now - rule.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((at) => at > cutoff);
    if (recent.length === 0) {
      this.hits.delete(key);
    } else {
      this.hits.set(key, recent);
    }
    if (recent.length >= rule.max) {
      const oldest = recent[0];
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, oldest + rule.windowMs - now),
      };
    }
    return { allowed: true, remaining: rule.max - recent.length, retryAfterMs: 0 };
  }

  record(key: string): void {
    const now = this.now();
    if (this.hits.size > MAX_TRACKED_KEYS) this.hits.clear();
    const list = this.hits.get(key) ?? [];
    list.push(now);
    this.hits.set(key, list);
  }

  /** Records the attempt and throws once the window is exhausted. */
  consume(key: string, rule: LimitRule): LimitDecision {
    const decision = this.check(key, rule);
    if (!decision.allowed) {
      throw new AppError(
        "AUTH_RATE_LIMITED",
        429,
        "Too many attempts. Wait a moment and try again.",
        { retryAfterMs: decision.retryAfterMs },
      );
    }
    this.record(key);
    return decision;
  }

  reset(): void {
    this.hits.clear();
  }
}

export function attemptKey(route: string, ip: string, identifier: string): string {
  return `${route}|${ip}|${identifier.trim().toLowerCase()}`;
}
