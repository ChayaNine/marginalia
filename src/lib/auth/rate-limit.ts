// Sliding-window limiter for local SQLite; a shared, atomically updated
// fixed-window counter for PostgreSQL/serverless deployments.

import { createHash } from "node:crypto";
import { prisma, usesPostgres } from "@/lib/db";
import { RateLimitError } from "@/lib/errors";

const hits = new Map<string, number[]>();
const MAX_KEYS = 50_000;

export async function rateLimit(key: string, limit: number, windowMs: number, message?: string): Promise<void> {
  if (usesPostgres) {
    const now = Date.now();
    const expiresAt = new Date((Math.floor(now / windowMs) + 1) * windowMs);
    const digest = createHash("sha256").update(JSON.stringify([key, windowMs, expiresAt.getTime()])).digest("hex");
    const rows = await prisma.$queryRaw<Array<{ count: number }>>`
      INSERT INTO "margidoc"."RateLimitBucket" ("key", "count", "expiresAt")
      VALUES (${digest}, 1, ${expiresAt})
      ON CONFLICT ("key") DO UPDATE SET "count" = LEAST("RateLimitBucket"."count" + 1, ${limit + 1})
      RETURNING "count"
    `;
    // Bound stale rows without a scheduler. Cleanup failures don't bypass the limit.
    if (Math.random() < 0.02) {
      await prisma.$executeRaw`DELETE FROM "margidoc"."RateLimitBucket" WHERE "expiresAt" < ${new Date(now)}`.catch(() => undefined);
    }
    if ((rows[0]?.count ?? limit + 1) > limit) {
      const retry = Math.max(1, Math.ceil((expiresAt.getTime() - now) / 1000));
      throw new RateLimitError(message ?? `Too many attempts. Try again in ${retry} seconds.`, retry);
    }
    return;
  }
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
  // Vercel overwrites this header at its trusted edge.
  if (process.env.VERCEL === "1") {
    return request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || "unknown";
  }
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "local";
}
