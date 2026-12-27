// GET /api/health — is the app alive, which provider is active, can it reach the DB?
// Public (for uptime monitors), so it reports no per-user data.

import { getProvider } from "@/lib/ai";
import { getBillingConfig } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { json, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling(async () => {
  const provider = getProvider();
  await prisma.user.findFirst({ select: { id: true } });
  return json({
    ok: true,
    provider: provider.name,
    chatModel: provider.chatModel,
    embeddingModel: provider.embeddingModel,
    database: "ok",
    billing: getBillingConfig().mode,
  });
});
