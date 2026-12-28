// Signing in, for tests that call route handlers directly.

import { createSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

export type TestUser = { id: string; cookie: string };

let counter = 0;

export async function createTestUser(
  options: { plan?: "FREE" | "PRO"; isGuest?: boolean; email?: string; name?: string } = {},
): Promise<TestUser> {
  counter++;
  const user = await prisma.user.create({
    data: {
      email: options.isGuest ? null : (options.email ?? `user${counter}-${Date.now()}@example.com`),
      name: options.name ?? `Test User ${counter}`,
      isGuest: options.isGuest ?? false,
      plan: options.plan ?? "FREE",
    },
  });
  const { token } = await createSession(user.id);
  return { id: user.id, cookie: `md_session=${token}` };
}

/** A Request that carries the user's session cookie. */
export function authedRequest(user: TestUser | null, url: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (user) headers.set("cookie", user.cookie);
  return new Request(url.startsWith("http") ? url : `http://test${url}`, { ...init, headers });
}
