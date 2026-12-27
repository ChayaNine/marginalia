// POST /api/auth/demo — try it without an account: a guest workspace with a
// sample security policy and questionnaire, kept for 7 days.

import { getProvider } from "@/lib/ai";
import { createGuest } from "@/lib/auth/accounts";
import { getRequestUser } from "@/lib/auth/current";
import { clientIp, rateLimit } from "@/lib/auth/rate-limit";
import { publicUser, signedIn } from "@/lib/auth/respond";
import { json, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request) => {
  const current = await getRequestUser(request);
  if (current) return json({ user: publicUser(current) }); // already signed in
  await rateLimit(
    `demo:${clientIp(request)}`,
    5,
    60 * 60_000,
    "Too many demo workspaces from this network. Sign up for free instead.",
  );
  const user = await createGuest(getProvider());
  return signedIn(user, request, 201);
});
