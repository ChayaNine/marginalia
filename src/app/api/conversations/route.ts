// GET /api/conversations?q= — the user's chats, most recent first (optionally searched).

import { requireUser } from "@/lib/auth/current";
import { listConversations } from "@/lib/chat/service";
import { json, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  const q = new URL(request.url).searchParams.get("q")?.slice(0, 200) ?? undefined;
  return json({ conversations: await listConversations(user.id, q) });
});
