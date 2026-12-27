// Responses that start or end a session.

import { json } from "@/lib/http";
import { clearedSessionCookie, createSession, sessionCookie, type SessionUser } from "./session";
import { planFor } from "@/lib/plans";

export function publicUser(user: SessionUser) {
  const plan = planFor(user);
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isGuest: user.isGuest,
    plan: plan.id,
    planLabel: plan.label,
    subscriptionStatus: user.subscriptionStatus,
    currentPeriodEnd: user.currentPeriodEnd?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

export type PublicUser = ReturnType<typeof publicUser>;

/** JSON with the user, setting a fresh session cookie. */
export async function signedIn(
  user: SessionUser,
  request: Request,
  status = 200,
): Promise<Response> {
  const { token, expiresAt } = await createSession(user.id, request.headers.get("user-agent"));
  const response = json({ user: publicUser(user) }, { status });
  response.headers.append("Set-Cookie", sessionCookie(token, expiresAt));
  return response;
}

export function signedOut(body: unknown = { ok: true }, status = 200): Response {
  const response = json(body, { status });
  response.headers.append("Set-Cookie", clearedSessionCookie());
  return response;
}
