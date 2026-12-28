// GET /api/suggestions?documentIds=a,b — starter questions for an empty chat.
// Built from the documents' outlines, so it costs no AI usage.

import { requireUser } from "@/lib/auth/current";
import { starterQuestions } from "@/lib/chat/suggest";
import { prisma } from "@/lib/db";
import { json, withErrorHandling } from "@/lib/http";
import { parseSummary } from "@/lib/rag/summary";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  const ids = (new URL(request.url).searchParams.get("documentIds") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);
  const rows = await prisma.document.findMany({
    where: { userId: user.id, status: "READY", ...(ids.length ? { id: { in: ids } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { title: true, summary: true },
  });
  return json({
    suggestions: starterQuestions(
      rows.map((r) => ({ title: r.title, summary: parseSummary(r.summary) })),
    ),
  });
});
