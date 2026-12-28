// Browser side of POST /api/chat: sends the message and yields the server-sent
// events as they arrive. Errors before the stream (sign-in, quota, validation)
// throw an ApiError like any other API call.

import { ApiError } from "@/lib/api-client";
import type { ChatStreamEvent } from "./types";

export type ChatRequestBody = {
  message?: string;
  conversationId?: string;
  documentIds?: string[] | null;
  regenerate?: boolean;
};

/** Splits an SSE text buffer into complete events and the unfinished remainder. */
export function parseSseBuffer(buffer: string): { events: ChatStreamEvent[]; rest: string } {
  const events: ChatStreamEvent[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    const data = part
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as ChatStreamEvent);
    } catch {
      /* ignore a malformed frame */
    }
  }
  return { events, rest };
}

export async function* streamChat(
  body: ChatRequestBody,
  signal?: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) return;
    throw new ApiError(
      0,
      "network_error",
      "Could not reach the server. Check your connection and try again.",
      error,
    );
  }

  if (!response.ok || !response.body) {
    let envelope: { error?: { code?: string; message?: string; details?: unknown } } | null = null;
    try {
      envelope = await response.json();
    } catch {
      /* not JSON */
    }
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? "http_error",
      envelope?.error?.message ?? `Request failed with status ${response.status}`,
      envelope?.error?.details,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSseBuffer(buffer);
      buffer = rest;
      for (const event of events) yield event;
    }
    buffer += decoder.decode();
    const { events } = parseSseBuffer(`${buffer}\n\n`);
    for (const event of events) yield event;
  } catch (error) {
    if (signal?.aborted) return;
    throw new ApiError(
      0,
      "network_error",
      "The connection dropped while answering. Try again.",
      error,
    );
  } finally {
    reader.releaseLock();
  }
}
