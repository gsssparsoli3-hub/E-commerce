// In-memory fixed-window rate limiter for API routes.
// Counters live in a Map keyed by an arbitrary identifier (usually "<scope>:<ip>[:<identity>]").
// Suitable for single-instance deployments; swap for Redis at scale.

export type RateLimitResult = {
  /** Whether the request is allowed through. */
  ok: boolean;
  /** Seconds until the window resets (0 when ok — no need to wait). */
  retryAfterSec: number;
  /** Requests still allowed in the current window. */
  remaining: number;
};

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

/** Check (and consume) one unit from the bucket for `key`. */
export function checkRateLimit(key: string, limit = 8, windowMs = 60_000): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSec: 0, remaining: limit - 1 };
  }

  if (bucket.count >= limit) {
    return { ok: false, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000), remaining: 0 };
  }

  bucket.count += 1;
  return { ok: true, retryAfterSec: 0, remaining: limit - bucket.count };
}

/** Boolean convenience wrapper for call sites that don't need retry metadata. */
export function rateLimit(key: string, limit = 8, windowMs = 60_000): boolean {
  return checkRateLimit(key, limit, windowMs).ok;
}

/** Drop a key's window entirely — e.g. a successful login resets its brute-force counter. */
export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

// Periodic cleanup to avoid memory leaks
if (typeof setInterval === "function") {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, 5 * 60_000);
  if (typeof timer === "object" && "unref" in timer) timer.unref();
}

export function clientKey(req: Request, scope: string): string {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  return `${scope}:${ip}`;
}
