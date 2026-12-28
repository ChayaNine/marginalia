// Everything the chat page needs for its first render, in one place.

import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { documentWithCountInclude, toDocumentDTO } from "@/lib/dto";
import { planFor } from "@/lib/plans";
import { parseSummary } from "@/lib/rag/summary";
import { aiActionsToday, nextResetAt } from "@/lib/usage";
import { getConversation, listConversations } from "./service";
import { starterQuestions } from "./suggest";
import type { ChatAppProps } from "@/components/chat/ChatApp";

export async function chatPageData(
  user: SessionUser,
  options: { conversationId?: string; preselectDocumentId?: string | null } = {},
): Promise<ChatAppProps | null> {
  const plan = planFor(user);
  const [conversations, rows, used, conversation] = await Promise.all([
    listConversations(user.id),
    prisma.document.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: documentWithCountInclude,
    }),
    aiActionsToday(user.id),
    options.conversationId
      ? getConversation(user.id, options.conversationId).catch(() => null)
      : Promise.resolve(null),
  ]);
  if (options.conversationId && !conversation) return null;

  const documents = rows.map(toDocumentDTO);
  const preselect =
    options.preselectDocumentId && documents.some((d) => d.id === options.preselectDocumentId)
      ? options.preselectDocumentId
      : null;
  const forSuggestions = rows
    .filter((r) => r.status === "READY" && (!preselect || r.id === preselect))
    .slice(0, 5);

  return {
    initialConversations: conversations,
    initialConversation: conversation,
    initialDocuments: documents,
    initialUsage: {
      used,
      limit: plan.dailyAiActions,
      plan: plan.id,
      resetAt: nextResetAt().toISOString(),
    },
    initialSuggestions: starterQuestions(
      forSuggestions.map((r) => ({ title: r.title, summary: parseSummary(r.summary) })),
    ),
    preselectDocumentId: preselect,
    isGuest: user.isGuest,
  };
}
