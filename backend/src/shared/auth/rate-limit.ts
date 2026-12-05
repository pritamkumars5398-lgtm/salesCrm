import { TooManyRequestsError } from "@/shared/errors/app-error";

/**
 * In-memory attempt limiter for login/signup. Per process only — good enough to
 * stop casual password guessing; use a shared store (Redis) for multi-instance deploys.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

const attempts = new Map<string, { count: number; resetAt: number }>();

/** Returns seconds to wait when the key is over the limit, otherwise null (and counts the attempt). */
export function hitRateLimit(key: string): number | null {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }
  if (entry.count >= MAX_ATTEMPTS) return Math.ceil((entry.resetAt - now) / 1000);
  entry.count++;
  return null;
}

/** Count an attempt and throw 429 when over the limit. */
export function enforceRateLimit(key: string, noun = "attempts"): void {
  const wait = hitRateLimit(key);
  if (wait) throw new TooManyRequestsError(`Too many ${noun}. Try again in ${Math.ceil(wait / 60)} min.`);
}

export function clearRateLimit(key: string): void {
  attempts.delete(key);
}
