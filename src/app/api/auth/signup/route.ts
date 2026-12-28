// POST /api/auth/signup { name, email, password } — create an account and sign in.
// From a guest (demo) session, the demo workspace becomes the new account.

import { getRequestUser, sessionToken } from "@/lib/auth/current";
import { signUp, signupSchema } from "@/lib/auth/accounts";
import { clientIp, rateLimit } from "@/lib/auth/rate-limit";
import { signedIn } from "@/lib/auth/respond";
import { deleteSession } from "@/lib/auth/session";
import { parseJsonBody, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request) => {
  await rateLimit(
    `signup:${clientIp(request)}`,
    10,
    60 * 60_000,
    "Too many sign-ups from this network. Try again later.",
  );
  const body = await parseJsonBody(request, signupSchema);
  const current = await getRequestUser(request);
  const user = await signUp(body, current?.isGuest ? current.id : null);
  if (current) await deleteSession(sessionToken(request)); // rotate the session on privilege change
  return signedIn(user, request, 201);
});
