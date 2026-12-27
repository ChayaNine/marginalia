// Who is making this request?
//
// Route handlers read the cookie from the Request itself (so tests can call them
// with a plain Request); server components use next/headers. Both end in the
// same lookup.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { SESSION_COOKIE, readCookie, userForToken, type SessionUser } from "./session";

export function sessionToken(request: Request): string | undefined {
  return readCookie(request.headers.get("cookie"), SESSION_COOKIE);
}

/** The signed-in user for an API request, or null. */
export function getRequestUser(request: Request): Promise<SessionUser | null> {
  return userForToken(sessionToken(request));
}

/** The signed-in user for an API request; 401 otherwise. */
export async function requireUser(request: Request): Promise<SessionUser> {
  const user = await getRequestUser(request);
  if (!user) throw new UnauthorizedError();
  return user;
}

/** Like requireUser, but guests (demo accounts) are refused. */
export async function requireMember(request: Request, action = "do that"): Promise<SessionUser> {
  const user = await requireUser(request);
  if (user.isGuest) throw new ForbiddenError(`Create a free account to ${action}.`);
  return user;
}

/** The signed-in user for a server component (memoised per request). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  return userForToken(store.get(SESSION_COOKIE)?.value);
});

/** For pages that need an account: redirect to sign-in, then back here. */
export async function requirePageUser(next: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}
