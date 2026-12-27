// POST /api/auth/logout — end this session.

import { sessionToken } from "@/lib/auth/current";
import { signedOut } from "@/lib/auth/respond";
import { deleteSession } from "@/lib/auth/session";
import { withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request) => {
  await deleteSession(sessionToken(request));
  return signedOut();
});
