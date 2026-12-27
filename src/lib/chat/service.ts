// Conversations: a chat turn from question to saved, cited answer.
//
//   message ─▶ condense follow-up ─▶ retrieve (overview or hybrid search) ─▶ stream answer
//          ─▶ attribute [n] markers to quotes ─▶ suggest follow-ups ─▶ save + meter
//
// runChatTurn() is an async generator of ChatStreamEvents; the route turns them
// into server-sent events, tests just iterate it.

import type { AIProvider, ChatTurn, TokenUsage } from "@/lib/ai/provider";
import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  AppError,
  NotFoundError,
  SCHEMA_OUT_OF_DATE_MESSAGE,
  ValidationError,
  isSchemaOutOfDate,
} from "@/lib/errors";
import {
  NOTHING_FOUND_ANSWER,
  cleanQuestion,
  retrieveForQuestion,
  toPromptSources,
} from "@/lib/rag/answer";
import type { RetrievedChunk } from "@/lib/rag/citations";
import { createDbRetriever } from "@/lib/rag/retrieve";
import { aiActionsToday, assertAiAllowance, nextResetAt, recordUsage } from "@/lib/usage";
import { planFor } from "@/lib/plans";
import { attributeCitations, stripInvalidMarkers } from "./attribute";
import type {
  ChatCitation,
  ChatMessage,
  ChatSource,
  ChatStreamEvent,
  ConversationDetail,
  ConversationSummary,
} from "./types";

const HISTORY_TURNS = 6;
const SOURCE_PREVIEW_CHARS = 1500;
export const MAX_CONVERSATIONS_LISTED = 200;

type MessageRow = {
  id: string;
  role: string;
  content: string;
  mode: string | null;
  model: string | null;
  citations: string | null;
  sources: string | null;
  followUps: string | null;
  feedback: number | null;
  stopped: boolean;
  createdAt: Date;
};

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function toChatMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    role: row.role === "assistant" ? "assistant" : "user",
    content: row.content,
    mode: row.mode === "overview" ? "overview" : row.mode === "answer" ? "answer" : null,
    model: row.model,
    citations: parseJson<ChatCitation[]>(row.citations, []),
    sources: parseJson<ChatSource[]>(row.sources, []),
    followUps: parseJson<string[]>(row.followUps, []),
    feedback: row.feedback === 1 || row.feedback === -1 || row.feedback === 0 ? row.feedback : null,
    stopped: row.stopped,
    createdAt: row.createdAt.toISOString(),
  };
}

function toSummary(row: {
  id: string;
  title: string;
  updatedAt: Date;
  documentIds: string | null;
}): ConversationSummary {
  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
    documentIds: parseJson<string[] | null>(row.documentIds, null),
  };
}

export function toChatSources(chunks: RetrievedChunk[]): ChatSource[] {
  return chunks.map((c, i) => ({
    index: i + 1,
    chunkId: c.chunkId,
    documentId: c.documentId,
    documentTitle: c.documentTitle,
    chunkIndex: c.chunkIndex,
    heading: c.heading,
    pageStart: c.pageStart,
    pageEnd: c.pageEnd,
    content:
      c.content.length > SOURCE_PREVIEW_CHARS
        ? `${c.content.slice(0, SOURCE_PREVIEW_CHARS)}…`
        : c.content,
    score: Math.round(c.score * 1000) / 1000,
  }));
}

/** "  what's our MFA policy for admins??  " → "What's our MFA policy for admins?" */
export function titleFrom(message: string): string {
  const oneLine = message
    .replace(/\s+/g, " ")
    .trim()
    .replace(/([?!.])\1+$/, "$1");
  const clipped = oneLine.length > 60 ? `${oneLine.slice(0, 57).replace(/\s+\S*$/, "")}…` : oneLine;
  return clipped.charAt(0).toUpperCase() + clipped.slice(1);
}

export async function listConversations(
  userId: string,
  query?: string,
): Promise<ConversationSummary[]> {
  const q = query?.trim();
  const rows = await prisma.conversation.findMany({
    where: {
      userId,
      ...(q
        ? { OR: [{ title: { contains: q } }, { messages: { some: { content: { contains: q } } } }] }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: MAX_CONVERSATIONS_LISTED,
    select: { id: true, title: true, updatedAt: true, documentIds: true },
  });
  return rows.map(toSummary);
}

export async function getConversation(userId: string, id: string): Promise<ConversationDetail> {
  const row = await prisma.conversation.findFirst({
    where: { id, userId },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!row) throw new NotFoundError("Conversation");
  return { ...toSummary(row), messages: row.messages.map(toChatMessage) };
}

export async function renameConversation(
  userId: string,
  id: string,
  title: string,
): Promise<ConversationSummary> {
  const existing = await prisma.conversation.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError("Conversation");
  const row = await prisma.conversation.update({
    where: { id },
    data: { title: title.trim().slice(0, 120) || "Untitled chat" },
    select: { id: true, title: true, updatedAt: true, documentIds: true },
  });
  return toSummary(row);
}

export async function deleteConversation(userId: string, id: string): Promise<void> {
  const { count } = await prisma.conversation.deleteMany({ where: { id, userId } });
  if (count === 0) throw new NotFoundError("Conversation");
}

export async function setFeedback(
  userId: string,
  messageId: string,
  feedback: -1 | 0 | 1,
): Promise<void> {
  const { count } = await prisma.message.updateMany({
    where: { id: messageId, role: "assistant", conversation: { userId } },
    data: { feedback },
  });
  if (count === 0) throw new NotFoundError("Message");
}

export type ChatTurnInput = {
  user: SessionUser;
  provider: AIProvider;
  /** Continue this conversation; omitted → a new one. */
  conversationId?: string;
  /** The new message. Omit with `regenerate` to answer the last message again. */
  message?: string;
  regenerate?: boolean;
  /** Restrict to these documents (null/empty = all of the user's documents). */
  documentIds?: string[] | null;
  signal?: AbortSignal;
};

const addUsage = (a: TokenUsage, b?: TokenUsage): TokenUsage =>
  b
    ? { inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens }
    : a;

export async function* runChatTurn(input: ChatTurnInput): AsyncGenerator<ChatStreamEvent> {
  const { user, provider, signal } = input;

  // Validate everything before any work or metering.
  const text = input.regenerate && !input.message ? null : cleanQuestion(input.message ?? "");
  if (!text && !input.conversationId)
    throw new ValidationError("Nothing to regenerate in a new chat");

  let documentIds =
    input.documentIds && input.documentIds.length > 0 ? [...new Set(input.documentIds)] : null;
  if (documentIds) {
    const owned = await prisma.document.findMany({
      where: { id: { in: documentIds }, userId: user.id },
      select: { id: true },
    });
    documentIds = owned.map((d) => d.id);
    if (documentIds.length === 0)
      throw new ValidationError("None of the selected sources exist any more");
  }

  await assertAiAllowance(user);

  // Conversation + the user's message.
  let conversation = input.conversationId
    ? await prisma.conversation.findFirst({ where: { id: input.conversationId, userId: user.id } })
    : null;
  if (input.conversationId && !conversation) throw new NotFoundError("Conversation");

  let userMessage: MessageRow;
  if (text) {
    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          userId: user.id,
          title: titleFrom(text),
          documentIds: documentIds ? JSON.stringify(documentIds) : null,
        },
      });
    }
    userMessage = await prisma.message.create({
      data: { conversationId: conversation.id, role: "user", content: text },
    });
  } else {
    // Regenerate: drop the answers after the last question and answer it again.
    const lastUser = await prisma.message.findFirst({
      where: { conversationId: conversation!.id, role: "user" },
      orderBy: { createdAt: "desc" },
    });
    if (!lastUser) throw new ValidationError("There is no question to answer again");
    await prisma.message.deleteMany({
      where: {
        conversationId: conversation!.id,
        role: "assistant",
        createdAt: { gte: lastUser.createdAt },
      },
    });
    userMessage = lastUser;
  }
  const conv = conversation!;
  const question = userMessage.content;

  yield {
    type: "conversation",
    conversation: toSummary(conv),
    userMessage: toChatMessage(userMessage),
  };
  yield { type: "status", status: "searching" };

  // Earlier turns, for follow-ups ("and for admins?") and as context for the model.
  const earlier = await prisma.message.findMany({
    where: {
      conversationId: conv.id,
      createdAt: { lt: userMessage.createdAt },
      id: { not: userMessage.id },
    },
    orderBy: { createdAt: "desc" },
    take: HISTORY_TURNS * 2,
    select: { role: true, content: true },
  });
  const history: ChatTurn[] = earlier
    .reverse()
    .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));

  let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  let model: string | null = null;

  const condensed =
    history.length > 0 ? await provider.condenseQuestion(history, question) : { query: question };
  usage = addUsage(usage, condensed.usage);

  const retrieval = await retrieveForQuestion({
    question: condensed.query,
    provider,
    retriever: createDbRetriever(provider.embeddingModel, user.id),
    documentIds: documentIds ?? undefined,
  });
  const sources = toChatSources(retrieval.sources);
  yield {
    type: "sources",
    sources,
    mode: retrieval.mode,
    notice: retrieval.notice,
    query: condensed.query,
  };

  let answer = "";
  let stopped = false;
  let followUps: string[] = [];

  if (retrieval.sources.length === 0) {
    answer = NOTHING_FOUND_ANSWER;
    yield { type: "delta", text: answer };
  } else {
    yield { type: "status", status: "writing" };
    try {
      for await (const event of provider.chat(
        {
          question,
          standaloneQuestion: condensed.query,
          history,
          sources: toPromptSources(retrieval.sources),
          mode: retrieval.mode,
        },
        { signal },
      )) {
        if (event.type === "text") {
          answer += event.text;
          yield { type: "delta", text: event.text };
        } else {
          usage = addUsage(usage, event.usage);
          model = event.model;
        }
        if (signal?.aborted) break;
      }
    } catch (error) {
      if (!signal?.aborted) {
        // Keep the question; the client offers "Try again" (regenerate).
        await prisma.conversation.update({
          where: { id: conv.id },
          data: { updatedAt: new Date() },
        });
        throw error;
      }
    }
    stopped = Boolean(signal?.aborted);
    answer = stripInvalidMarkers(answer, retrieval.sources.length).trim();
    if (!answer) answer = stopped ? "_Stopped._" : "The model returned an empty answer. Try again.";
    model = model ?? provider.chatModel;

    if (!stopped && !signal?.aborted) {
      const suggested = await provider
        .suggestFollowUps({ question, answer, sources: toPromptSources(retrieval.sources) })
        .catch(() => ({ questions: [] as string[], usage: undefined }));
      followUps = suggested.questions
        .filter((q) => q.toLowerCase() !== question.toLowerCase())
        .slice(0, 3);
      usage = addUsage(usage, suggested.usage);
    }
  }

  const citations: ChatCitation[] = attributeCitations(answer, retrieval.sources).map((c) => ({
    source: c.source,
    documentId: c.documentId,
    documentTitle: c.documentTitle,
    chunkIndex: c.chunkIndex,
    heading: c.heading,
    pageStart: c.pageStart,
    pageEnd: c.pageEnd,
    quote: c.quote,
    verified: c.verified,
  }));

  const saved = await prisma.message.create({
    data: {
      conversationId: conv.id,
      role: "assistant",
      content: answer,
      mode: retrieval.mode,
      model,
      citations: JSON.stringify(citations),
      sources: JSON.stringify(sources),
      followUps: JSON.stringify(followUps),
      stopped,
    },
  });
  await prisma.conversation.update({
    where: { id: conv.id },
    data: {
      updatedAt: new Date(),
      ...(documentIds ? { documentIds: JSON.stringify(documentIds) } : {}),
    },
  });

  // A question that found nothing never reached the model: it doesn't use an answer.
  const reachedModel = retrieval.sources.length > 0;
  await recordUsage(user.id, "chat", {
    units: reachedModel ? 1 : 0,
    model: provider.name === "mock" ? null : model,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
  });

  const plan = planFor(user);
  yield {
    type: "done",
    message: toChatMessage(saved),
    usage: {
      used: await aiActionsToday(user.id),
      limit: plan.dailyAiActions,
      plan: plan.id,
      resetAt: nextResetAt().toISOString(),
    },
  };
}

/** An error as a stream event (the HTTP status is already 200 once streaming starts). */
export function errorEvent(error: unknown): ChatStreamEvent {
  if (error instanceof AppError) {
    return { type: "error", code: error.code, message: error.message, details: error.details };
  }
  if (isSchemaOutOfDate(error))
    return { type: "error", code: "schema_out_of_date", message: SCHEMA_OUT_OF_DATE_MESSAGE };
  console.error("[chat] unhandled error", error);
  return {
    type: "error",
    code: "internal_error",
    message: "Something went wrong while answering. Please try again.",
  };
}
