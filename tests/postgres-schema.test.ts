import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PostgreSQL deployment schema", () => {
  it("keeps the shared models identical to the local SQLite schema", () => {
    const sqlite = readFileSync("prisma/schema.prisma", "utf8").trim();
    const pg = readFileSync("prisma/postgres/schema.prisma", "utf8");
    const shared = pg.split("/// Shared serverless rate-limit counter")[0].trim()
      .replace("../../src/generated/prisma-pg", "../src/generated/prisma")
      .replace('provider = "postgresql"', 'provider = "sqlite"');
    expect(shared).toBe(sqlite);
  });
  it("keeps all managed tables private with RLS enabled", () => {
    const sql = readFileSync("prisma/postgres/001_initial.sql", "utf8");
    const tables = [...sql.matchAll(/CREATE TABLE "([^"]+)"/g)].map((m) => m[1]);
    expect(tables.length).toBe(14);
    for (const table of tables) {
      expect(sql).toContain(`ALTER TABLE "margidoc"."${table}" ENABLE ROW LEVEL SECURITY`);
    }
    expect(sql).toContain('REVOKE ALL ON SCHEMA "margidoc" FROM PUBLIC');
  });
});
