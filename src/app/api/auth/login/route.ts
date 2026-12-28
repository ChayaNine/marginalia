// POST /api/auth/login { email, password } — sign in.

import { loginSchema, signIn } from "@/lib/auth/accounts";
import { sessionToken } from "@/lib/auth/current";
import { clientIp, rateLimit } from "@/lib/auth/rate-limit";
import { signedIn } from "@/lib/auth/respond";
import { deleteSession } from "@/lib/auth/session";
import { parseJsonBody, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

const TOO_MANY = "Too many sign-in attempts. Wait 15 minutes and try again.";

export const POST = withErrorHandling(async (request) => {
  const body = await parseJsonBody(request, loginSchema);
  await rateLimit(`login-ip:${clientIp(request)}`, 30, 15 * 60_000, TOO_MANY);
  await rateLimit(`login-email:${body.email}`, 10, 15 * 60_000, TOO_MANY);
  const user = await signIn(body);
  await deleteSession(sessionToken(request)); // a previous (guest) session on this browser
  return signedIn(user, request);
});
