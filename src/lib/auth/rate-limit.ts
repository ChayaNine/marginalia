// In-memory sliding-window rate limiter.
//
// Good for one server process (the VPS + PM2 deployment). With several processes
// or machines it becomes per-process; move the counters to Redis then.

import { RateLimitError } from "@/lib/errors";

const hits = new Map<string, number[]>();
const MAX_KEYS = 50_000;

export function rateLimit(key: string, limit: number, windowMs: number, message?: string): void {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
    hits.set(key, recent);
    throw new RateLimitError(
      message ?? `Too many attempts. Try again in ${retryAfterSeconds} seconds.`,
      retryAfterSeconds,
    );
  }
  recent.push(now);
  if (hits.size >= MAX_KEYS && !hits.has(key)) hits.clear();
  hits.set(key, recent);
}

/** Test helper. */
export function resetRateLimits(): void {
  hits.clear();
}

/** Best-effort client IP behind Nginx (X-Forwarded-For / X-Real-IP). */
/**
 * The caller's IP for rate limiting. Behind Nginx, X-Real-IP is set by the proxy
 * itself (see deploy/nginx.conf), so a client can't forge it; the first
 * X-Forwarded-For entry is the fallback for other proxies.
 */
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "local";
}
