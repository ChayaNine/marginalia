import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "@/middleware";

const req = (url: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(new URL(url), { method: init.method ?? "GET", headers: init.headers });

describe("middleware", () => {
  it("blocks cross-site state-changing API requests", async () => {
    const res = middleware(
      req("https://margidoc.com/api/documents", {
        method: "POST",
        headers: { origin: "https://evil.example", host: "margidoc.com" },
      }),
    );
    expect(res.status).toBe(403);
  });

  it("allows same-site, origin-less and webhook requests", () => {
    const same = middleware(
      req("https://margidoc.com/api/chat", {
        method: "POST",
        headers: { origin: "https://margidoc.com", host: "margidoc.com" },
      }),
    );
    expect(same.status).toBe(200);
    const none = middleware(
      req("https://margidoc.com/api/chat", { method: "POST", headers: { host: "margidoc.com" } }),
    );
    expect(none.status).toBe(200);
    const hook = middleware(
      req("https://margidoc.com/api/billing/webhook", {
        method: "POST",
        headers: { origin: "https://stripe.com", host: "margidoc.com" },
      }),
    );
    expect(hook.status).toBe(200);
    const read = middleware(
      req("https://margidoc.com/api/documents", {
        headers: { origin: "https://evil.example", host: "margidoc.com" },
      }),
    );
    expect(read.status).toBe(200);
  });

  it("sends signed-out visitors of app pages to sign-in and back", () => {
    const res = middleware(req("https://margidoc.com/chat/abc?x=1"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://margidoc.com/login?next=%2Fchat%2Fabc%3Fx%3D1",
    );
    const withCookie = middleware(
      req("https://margidoc.com/chat", { headers: { cookie: "md_session=abc" } }),
    );
    expect(withCookie.status).toBe(200);
    expect(middleware(req("https://margidoc.com/pricing")).status).toBe(200);
  });
});
