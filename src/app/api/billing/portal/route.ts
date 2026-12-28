// POST /api/billing/portal — manage the subscription (Stripe customer portal). Returns { url }.

import { requireMember } from "@/lib/auth/current";
import { openPortal } from "@/lib/billing";
import { json, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request) => {
  const user = await requireMember(request, "manage billing");
  return json(await openPortal(user, request));
});
