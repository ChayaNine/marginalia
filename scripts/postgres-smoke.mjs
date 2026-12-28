// Executes against a throwaway local Postgres service only, never a cloud DB.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import pg from "pg";

const url = process.env.TEST_POSTGRES_URL;
assert.ok(url, "Set TEST_POSTGRES_URL to an empty local test database");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname),
  "Refusing to run smoke tests against a non-local database");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const existing = await client.query("SELECT to_regnamespace('margidoc') AS schema");
  assert.equal(existing.rows[0].schema, null, "Use a fresh disposable database");
  await client.query(readFileSync("prisma/postgres/001_initial.sql", "utf8"));
  const { rows } = await client.query("SELECT count(*)::int AS tables, count(*) FILTER (WHERE rowsecurity)::int AS protected FROM pg_tables WHERE schemaname='margidoc'");
  assert.deepEqual(rows[0], { tables: 14, protected: 14 });
} finally {
  await client.end();
}
const port = 3138;
const base = `http://127.0.0.1:${port}`;
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port), "--hostname", "127.0.0.1"], {
  env: { ...process.env, DATABASE_URL: url, POSTGRES_PRISMA_URL: "", POSTGRES_URL: "", VERCEL: "1", AI_PROVIDER: "mock", COOKIE_SECURE: "false" },
  stdio: "inherit",
});
async function get(path, cookie) {
  return fetch(base + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
}
async function post(path, body, cookie) {
  return fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
}
const cookie = (response) => response.headers.get("set-cookie").split(";")[0];
try {
  let health;
  for (let i = 0; i < 30; i++) {
    health = await get("/api/health").catch(() => undefined);
    if (health?.ok) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.equal(health?.status, 200);
  assert.equal((await health.json()).database, "ok");
  assert.equal((await get("/api/documents")).status, 401);

  const password = "disposable-smoke-test-password";
  const first = await post("/api/auth/signup", { email: "pg-a@example.invalid", name: "Test A", password });
  const second = await post("/api/auth/signup", { email: "pg-b@example.invalid", name: "Test B", password });
  assert.equal(first.status, 201, await first.clone().text());
  assert.equal(second.status, 201, await second.clone().text());
  const a = cookie(first);
  const b = cookie(second);
  const upload = await post("/api/documents", {
    title: "Private test manual",
    text: "The private product manual specifies lavender as the default color and the warranty lasts 24 months.",
  }, a);
  assert.equal(upload.status, 201, await upload.clone().text());
  const { id } = (await upload.json()).document;
  assert.equal((await get("/api/documents/" + id, a)).status, 200);
  assert.equal((await get("/api/documents/" + id, b)).status, 404);
  assert.equal((await get("/api/documents/" + id + "/file", b)).status, 404);

  const stream = await post("/api/chat", { message: "How long is the warranty?", documentIds: [id] }, a);
  assert.equal(stream.status, 200, await stream.clone().text());
  const events = await stream.text();
  assert.match(events, /event: (done|complete)/);
  assert.ok(!events.includes("event: error"));

  const demo = await post("/api/auth/demo", {});
  assert.equal(demo.status, 201, await demo.clone().text());
  const demoDocs = await get("/api/documents", cookie(demo));
  assert.equal(demoDocs.status, 200);
  for (let i = 0; i < 8; i++) {
    const attempt = await post("/api/auth/signup", {});
    assert.equal(attempt.status, 400);
  }
  assert.equal((await post("/api/auth/signup", {})).status, 429);
  console.log("PostgreSQL smoke passed: health, accounts, sessions, upload, tenant isolation, streaming, demo, persistent signup limiting.");
} finally {
  app.kill("SIGTERM");
}
