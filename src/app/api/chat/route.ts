// POST /api/chat — ask in a conversation; the answer streams back as
// server-sent events (see ChatStreamEvent in src/lib/chat/types.ts).
// Body: { message?: string, conversationId?: string, documentIds?: string[], regenerate?: boolean }
//
// Validation, sign-in and quota errors are ordinary JSON errors (4xx) before the
// stream starts; errors after that arrive as an "error" event. Closing the
// connection (the Stop button) stops generation and saves what was written.

import { z } from "zod";
import { getProvider } from "@/lib/ai";
import { requireUser } from "@/lib/auth/current";
import { rateLimit } from "@/lib/auth/rate-limit";
import { errorEvent, runChatTurn } from "@/lib/chat/service";
import type { ChatStreamEvent } from "@/lib/chat/types";
import { errorResponse, parseJsonBody } from "@/lib/http";
import { MAX_QUESTION_CHARS } from "@/lib/rag/answer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z
  .object({
    message: z
      .string()
      .max(MAX_QUESTION_CHARS, `Messages can be up to ${MAX_QUESTION_CHARS} characters`)
      .optional(),
    conversationId: z.string().min(1).max(64).optional(),
    documentIds: z.array(z.string().min(1).max(64)).max(200).nullable().optional(),
    regenerate: z.boolean().optional(),
  })
  .refine((b) => (b.message && b.message.trim()) || b.regenerate, { message: "Type a message" });

const encoder = new TextEncoder();
const frame = (event: ChatStreamEvent) =>
  encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);

export async function POST(request: Request): Promise<Response> {
  let turn: AsyncGenerator<ChatStreamEvent>;
  let first: IteratorResult<ChatStreamEvent>;
  const abort = new AbortController();
  request.signal?.addEventListener("abort", () => abort.abort());
  try {
    const user = await requireUser(request);
    await rateLimit(
      `chat:${user.id}`,
      30,
      60_000,
      "You're sending messages very quickly. Wait a moment and try again.",
    );
    const body = await parseJsonBody(request, bodySchema);
    turn = runChatTurn({
      user,
      provider: getProvider(),
      conversationId: body.conversationId,
      message: body.message,
      regenerate: body.regenerate,
      documentIds: body.documentIds,
      signal: abort.signal,
    });
    // Run up to the first event so setup errors (quota, not found) are plain HTTP errors.
    first = await turn.next();
  } catch (error) {
    return errorResponse(error);
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatStreamEvent) => {
        try {
          controller.enqueue(frame(event));
        } catch {
          // The client went away; generation stops via the abort signal.
        }
      };
      try {
        if (!first.done) send(first.value);
        for (;;) {
          const next = await turn.next();
          if (next.done) break;
          send(next.value);
        }
      } catch (error) {
        send(errorEvent(error));
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Nginx: pass each event through immediately instead of buffering the answer.
      "X-Accel-Buffering": "no",
    },
  });
}
