// POST /api/billing/checkout — start upgrading to Pro. Returns { url } to send the browser to.

import { requireMember } from "@/lib/auth/current";
import { startCheckout } from "@/lib/billing";
import { json, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request) => {
  const user = await requireMember(request, "upgrade");
  return json(await startCheckout(user, request));
});
