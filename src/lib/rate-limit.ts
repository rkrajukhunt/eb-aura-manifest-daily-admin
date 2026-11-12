/**
 * A small fixed-window limiter for the login form. In memory, per server
 * process: enough to make guessing ADMIN_PASSWORD slow for a single attacker,
 * and it resets on deploy. A multi-instance deployment should also put the
 * dashboard behind its host's own protection (see README).
 */
export interface RateLimiter {
  /** Records an attempt; false when the key is over its limit. */
  attempt(key: string, now?: number): boolean;
  /** Clears a key after a successful login. */
  reset(key: string): void;
  /** Milliseconds until the key may try again (0 when it may now). */
  retryAfterMs(key: string, now?: number): number;
}

export function createRateLimiter(limit: number, windowMs: number, maxKeys = 10_000): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  function bucket(key: string, now: number) {
    const existing = buckets.get(key);
    if (existing && existing.resetAt > now) return existing;
    // Bounded: drop the oldest key rather than grow without limit under a spray.
    if (!existing && buckets.size >= maxKeys) {
      const oldest = buckets.keys().next().value;
      if (oldest !== undefined) buckets.delete(oldest);
    }
    const fresh = { count: 0, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return fresh;
  }

  return {
    attempt(key, now = Date.now()) {
      const b = bucket(key, now);
      b.count += 1;
      return b.count <= limit;
    },
    reset(key) {
      buckets.delete(key);
    },
    retryAfterMs(key, now = Date.now()) {
      const b = buckets.get(key);
      if (!b || b.resetAt <= now || b.count < limit) return 0;
      return b.resetAt - now;
    },
  };
}
