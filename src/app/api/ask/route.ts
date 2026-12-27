// POST /api/ask — answer an ad-hoc question from the user's documents (JSON, not streamed).
// Body: { question: string, documentIds?: string[] }
// Nothing is persisted; this is the "quick check" path. Question sets are the
// reviewed, exportable path.

import { z } from "zod";
import { getProvider } from "@/lib/ai";
import { requireUser } from "@/lib/auth/current";
import { json, parseJsonBody, withErrorHandling } from "@/lib/http";
import { MAX_QUESTION_CHARS, answerQuestion } from "@/lib/rag/answer";
import { createDbRetriever } from "@/lib/rag/retrieve";
import { assertAiAllowance, recordUsage } from "@/lib/usage";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  question: z.string().min(1, "Question is required").max(MAX_QUESTION_CHARS),
  documentIds: z.array(z.string().min(1)).max(100).optional(),
});

export const POST = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  const body = await parseJsonBody(request, bodySchema);
  await assertAiAllowance(user);
  const provider = getProvider();

  const result = await answerQuestion({
    question: body.question,
    documentIds: body.documentIds,
    provider,
    retriever: createDbRetriever(provider.embeddingModel, user.id),
  });
  await recordUsage(user.id, "ask", {
    model: result.usage ? result.model : null,
    inputTokens: result.usage?.inputTokens,
    outputTokens: result.usage?.outputTokens,
  });

  return json({ result });
});
