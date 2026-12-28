// SQLite remains available for local use. Vercel must use the managed
// PostgreSQL database, so accounts and uploads survive function restarts.
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaClient as PostgresClient } from "@/generated/prisma-pg/client";
import { getEnv } from "@/lib/env";
import { postgresTlsOptions } from "@/lib/postgres-tls";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const usesPostgres = /^postgres(?:ql)?:\/\//i.test(getEnv().DATABASE_URL);

function createClient(): PrismaClient {
  const url = getEnv().DATABASE_URL;
  if (usesPostgres) {
    // A small pool per function instance is appropriate for Supavisor transaction
    // pooling. The pg adapter uses unnamed queries (no cached prepared statements).
    const adapter = new PrismaPg(
      { ...postgresTlsOptions(url), max: 2, connectionTimeoutMillis: 15_000, idleTimeoutMillis: 10_000 },
      { schema: "margidoc" },
    );
    // Both generated clients share the same models and public API; the managed
    // schema additionally has a server-only rate limit table.
    return new PostgresClient({ adapter }) as unknown as PrismaClient;
  }
  if (process.env.VERCEL === "1") {
    throw new Error("Vercel requires a persistent PostgreSQL connection (POSTGRES_PRISMA_URL or DATABASE_URL).");
  }
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createClient();
globalForPrisma.prisma = prisma;
