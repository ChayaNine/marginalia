// Accounts: sign-up, sign-in, sessions, guests, password changes, deletion.

import { beforeEach, describe, expect, it } from "vitest";
import { POST as demo } from "@/app/api/auth/demo/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { DELETE as deleteMe, GET as me, PATCH as patchMe } from "@/app/api/auth/me/route";
import { POST as changePassword } from "@/app/api/auth/password/route";
import { DELETE as signOutOthers, GET as listSessions } from "@/app/api/auth/sessions/route";
import { POST as signup } from "@/app/api/auth/signup/route";
import { GET as exportData } from "@/app/api/account/export/route";
import { GET as listDocuments } from "@/app/api/documents/route";
import { GET as listSets } from "@/app/api/question-sets/route";
import { SAMPLE_SET_NAME } from "@/lib/auth/accounts";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/db";

const noCtx = { params: Promise.resolve({}) };

function post(url: string, body?: unknown, cookie?: string, method = "POST") {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return new Request(`http://test${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const get = (url: string, cookie?: string) =>
  new Request(`http://test${url}`, { headers: cookie ? { cookie } : {} });

/** "md_session=abc" from a response's Set-Cookie. */
function cookieFrom(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = /md_session=([^;]*)/.exec(header);
  if (!match) throw new Error(`no session cookie in: ${header}`);
  return `md_session=${match[1]}`;
}

let n = 0;
const email = () => `person${++n}-${Date.now()}@example.com`;

beforeEach(() => resetRateLimits());

describe("passwords", () => {
  it("hashes with a salt and verifies", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery", a)).toBe(true);
    expect(await verifyPassword("wrong horse battery", a)).toBe(false);
    expect(await verifyPassword("anything", null)).toBe(false);
    expect(await verifyPassword("anything", "garbage")).toBe(false);
  });
});

describe("sign-up and sign-in", () => {
  it("creates an account, sets an httpOnly session cookie, and reports the user", async () => {
    const address = email();
    const res = await signup(
      post("/api/auth/signup", {
        name: "Ada",
        email: address.toUpperCase(),
        password: "longenough1",
      }),
      noCtx,
    );
    expect(res.status).toBe(201);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    const body = await res.json();
    expect(body.user).toMatchObject({ name: "Ada", email: address, isGuest: false, plan: "FREE" });
    expect(JSON.stringify(body)).not.toMatch(/passwordHash|scrypt/);

    const who = await (await me(get("/api/auth/me", cookieFrom(res)), noCtx)).json();
    expect(who.user.email).toBe(address);
    // Only a hash of the token is stored.
    const token = cookieFrom(res).split("=")[1];
    expect(await prisma.session.count({ where: { tokenHash: token } })).toBe(0);
  });

  it("rejects duplicate emails, weak passwords and bad emails", async () => {
    const address = email();
    await signup(
      post("/api/auth/signup", { name: "A", email: address, password: "longenough1" }),
      noCtx,
    );
    const dup = await signup(
      post("/api/auth/signup", { name: "B", email: address, password: "longenough2" }),
      noCtx,
    );
    expect(dup.status).toBe(409);
    const weak = await signup(
      post("/api/auth/signup", { name: "C", email: email(), password: "short" }),
      noCtx,
    );
    expect(weak.status).toBe(400);
    const bad = await signup(
      post("/api/auth/signup", { name: "D", email: "not-an-email", password: "longenough1" }),
      noCtx,
    );
    expect(bad.status).toBe(400);
  });

  it("signs in with the right password only, with the same message either way", async () => {
    const address = email();
    await signup(
      post("/api/auth/signup", { name: "Grace", email: address, password: "hopper-1906" }),
      noCtx,
    );
    const ok = await login(
      post("/api/auth/login", { email: address, password: "hopper-1906" }),
      noCtx,
    );
    expect(ok.status).toBe(200);
    const wrong = await login(
      post("/api/auth/login", { email: address, password: "nope-nope" }),
      noCtx,
    );
    const unknown = await login(
      post("/api/auth/login", { email: email(), password: "nope-nope" }),
      noCtx,
    );
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect((await wrong.json()).error.message).toBe((await unknown.json()).error.message);
  });

  it("rate-limits repeated sign-in attempts for one email", async () => {
    const address = email();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      statuses.push(
        (await login(post("/api/auth/login", { email: address, password: "wrong-pass" }), noCtx))
          .status,
      );
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("signs out: the old cookie stops working", async () => {
    const res = await signup(
      post("/api/auth/signup", { name: "Lin", email: email(), password: "longenough1" }),
      noCtx,
    );
    const cookie = cookieFrom(res);
    const out = await logout(post("/api/auth/logout", undefined, cookie), noCtx);
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect((await (await me(get("/api/auth/me", cookie), noCtx)).json()).user).toBeNull();
    expect((await listDocuments(get("/api/documents", cookie), noCtx)).status).toBe(401);
  });

  it("refuses API access without a session", async () => {
    const res = await listDocuments(get("/api/documents"), noCtx);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  });
});

describe("guest demo", () => {
  it("creates a sample workspace with a policy and a questionnaire", async () => {
    const res = await demo(post("/api/auth/demo"), noCtx);
    expect(res.status).toBe(201);
    const cookie = cookieFrom(res);
    const { user } = await res.json();
    expect(user).toMatchObject({ isGuest: true, plan: "GUEST" });

    const docs = await (await listDocuments(get("/api/documents", cookie), noCtx)).json();
    expect(docs.documents).toHaveLength(1);
    expect(docs.documents[0]).toMatchObject({ status: "READY" });
    const sets = await (await listSets(get("/api/question-sets", cookie), noCtx)).json();
    expect(sets.questionSets[0]).toMatchObject({
      name: SAMPLE_SET_NAME,
      stats: { total: 17, pending: 17 },
    });
  });

  it("keeps the guest's work when they sign up, and rotates the session", async () => {
    const guest = await demo(post("/api/auth/demo"), noCtx);
    const guestCookie = cookieFrom(guest);
    const guestId = (await guest.json()).user.id;

    const res = await signup(
      post(
        "/api/auth/signup",
        { name: "Kai", email: email(), password: "longenough1" },
        guestCookie,
      ),
      noCtx,
    );
    expect(res.status).toBe(201);
    const { user } = await res.json();
    expect(user).toMatchObject({ id: guestId, isGuest: false, plan: "FREE" });
    // Old guest cookie is gone, new one works and still sees the sample document.
    expect((await (await me(get("/api/auth/me", guestCookie), noCtx)).json()).user).toBeNull();
    const docs = await (await listDocuments(get("/api/documents", cookieFrom(res)), noCtx)).json();
    expect(docs.documents).toHaveLength(1);
  });

  it("guests can't edit a profile", async () => {
    const cookie = cookieFrom(await demo(post("/api/auth/demo"), noCtx));
    const res = await patchMe(post("/api/auth/me", { name: "X" }, cookie, "PATCH"), noCtx);
    expect(res.status).toBe(403);
  });
});

describe("account management", () => {
  it("changes the password and signs out other sessions", async () => {
    const address = email();
    const first = cookieFrom(
      await signup(
        post("/api/auth/signup", { name: "M", email: address, password: "first-pass-1" }),
        noCtx,
      ),
    );
    const second = cookieFrom(
      await login(post("/api/auth/login", { email: address, password: "first-pass-1" }), noCtx),
    );

    const listed = await (await listSessions(get("/api/auth/sessions", first), noCtx)).json();
    expect(listed.sessions).toHaveLength(2);
    expect(listed.sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    const wrong = await changePassword(
      post("/api/auth/password", { currentPassword: "nope", newPassword: "second-pass-2" }, first),
      noCtx,
    );
    expect(wrong.status).toBe(400);
    const ok = await changePassword(
      post(
        "/api/auth/password",
        { currentPassword: "first-pass-1", newPassword: "second-pass-2" },
        first,
      ),
      noCtx,
    );
    expect(ok.status).toBe(200);
    expect((await (await me(get("/api/auth/me", second), noCtx)).json()).user).toBeNull();
    expect((await (await me(get("/api/auth/me", first), noCtx)).json()).user.email).toBe(address);
    expect(
      (await login(post("/api/auth/login", { email: address, password: "second-pass-2" }), noCtx))
        .status,
    ).toBe(200);
  });

  it("signs out everywhere else", async () => {
    const address = email();
    const a = cookieFrom(
      await signup(
        post("/api/auth/signup", { name: "S", email: address, password: "longenough1" }),
        noCtx,
      ),
    );
    const b = cookieFrom(
      await login(post("/api/auth/login", { email: address, password: "longenough1" }), noCtx),
    );
    const res = await (
      await signOutOthers(post("/api/auth/sessions", undefined, a, "DELETE"), noCtx)
    ).json();
    expect(res.signedOut).toBe(1);
    expect((await (await me(get("/api/auth/me", b), noCtx)).json()).user).toBeNull();
  });

  it("exports the account's data as JSON", async () => {
    const cookie = cookieFrom(await demo(post("/api/auth/demo"), noCtx));
    const res = await exportData(get("/api/account/export", cookie), noCtx);
    expect(res.headers.get("content-disposition")).toMatch(
      /attachment; filename="margidoc-export-/,
    );
    const data = await res.json();
    expect(data.documents).toHaveLength(1);
    expect(data.documents[0].chunks.length).toBeGreaterThan(0);
    expect(data.questionSets[0].questions).toHaveLength(17);
  });

  it("deletes the account and everything in it, after checking the password", async () => {
    const address = email();
    const res = await signup(
      post("/api/auth/signup", { name: "D", email: address, password: "longenough1" }),
      noCtx,
    );
    const cookie = cookieFrom(res);
    const id = (await res.json()).user.id;
    expect(
      (await deleteMe(post("/api/auth/me", { password: "wrong" }, cookie, "DELETE"), noCtx)).status,
    ).toBe(400);
    const ok = await deleteMe(
      post("/api/auth/me", { password: "longenough1" }, cookie, "DELETE"),
      noCtx,
    );
    expect(ok.status).toBe(200);
    expect(await prisma.user.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.session.count({ where: { userId: id } })).toBe(0);
  });
});
