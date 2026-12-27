// Existing VPS only: stop the PM2 process before --apply. Never guess a DB path.
import "dotenv/config";
import Database from "better-sqlite3";
import { chmodSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

function dbFile() {
  const value = process.env.DATABASE_URL || "file:./dev.db";
  if (!value.startsWith("file:") || /[?#]/.test(value)) {
    throw new Error("Expected a plain file: SQLite DATABASE_URL; resolve it manually first.");
  }
  return path.resolve(decodeURIComponent(value.slice(5)));
}

async function main() {
  const file = dbFile();
  const db = new Database(file, { fileMustExist: true });
  try {
    db.pragma("foreign_keys = ON");
    const exists = (table: string) =>
      Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
    const columns = (table: string) =>
      new Set((db.pragma("table_info(" + table + ")") as { name: string }[]).map((c) => c.name));
    const count = (table: "Document" | "QuestionSet") =>
      (db.prepare('SELECT count(*) AS n FROM "' + table + '"').get() as { n: number }).n;
    if (
      !exists("Document") ||
      !exists("QuestionSet") ||
      !exists("DocumentFile") ||
      !columns("Document").has("pipelineVersion")
    ) {
      throw new Error("Expected the v2 schema. Stopping without changes.");
    }
    const newTables = [
      "User",
      "Session",
      "UsageEvent",
      "ProcessedStripeEvent",
      "Conversation",
      "Message",
    ];
    const v3 =
      newTables.every(exists) &&
      columns("Document").has("userId") &&
      columns("QuestionSet").has("userId");
    const partial =
      newTables.some(exists) ||
      columns("Document").has("userId") ||
      columns("QuestionSet").has("userId");
    if (partial && !v3)
      throw new Error("Partially upgraded schema; do not proceed without review.");
    const before = { documents: count("Document"), questionSets: count("QuestionSet") };
    console.log({ database: file, schema: v3 ? "v3" : "v2", ...before });
    if (v3) {
      console.log("Already upgraded. No changes made.");
      return;
    }
    if (
      !db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='Document_sha256_key'")
        .get()
    ) {
      throw new Error("Expected the original document index. Stopping without changes.");
    }
    if (
      db.pragma("integrity_check", { simple: true }) !== "ok" ||
      (db.pragma("foreign_key_check") as unknown[]).length
    ) {
      throw new Error("Existing database did not pass integrity/foreign-key checks.");
    }
    if (!process.argv.includes("--apply")) {
      console.log("Preflight only. Stop the running app, then repeat with --apply.");
      return;
    }
    const backupDir = path.join(path.dirname(file), ".backups");
    mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    const backup = path.join(
      backupDir,
      "before-v3-" + new Date().toISOString().replace(/[:.]/g, "-") + ".db",
    );
    await db.backup(backup);
    chmodSync(backup, 0o600);
    const copy = new Database(backup, { readonly: true, fileMustExist: true });
    try {
      if (copy.pragma("integrity_check", { simple: true }) !== "ok")
        throw new Error("Backup failed integrity check.");
    } finally {
      copy.close();
    }
    console.log("Verified backup:", backup);
    const sql = readFileSync(
      path.resolve("prisma/migrations/20261205000000_accounts_billing_chat/migration.sql"),
      "utf8",
    );
    db.transaction(() => {
      db.exec(sql);
      if (
        count("Document") !== before.documents ||
        count("QuestionSet") !== before.questionSets ||
        (db.pragma("foreign_key_check") as unknown[]).length ||
        db.pragma("integrity_check", { simple: true }) !== "ok"
      ) {
        throw new Error("Validation failed; upgrade rolled back. Backup remains available.");
      }
    })();
    console.log("Upgrade complete. Legacy data is unowned and private.");
  } finally {
    db.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Database upgrade failed.");
  process.exitCode = 1;
});
