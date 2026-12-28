// GET /api/usage — today's AI answers, limits, storage and this month's tokens and cost.

import { requireUser } from "@/lib/auth/current";
import { json, withErrorHandling } from "@/lib/http";
import { usageSummary } from "@/lib/usage";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  return json({ usage: await usageSummary(user) });
});
