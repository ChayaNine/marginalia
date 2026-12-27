// Chat: streaming answers over server-sent events, saved conversations,
// follow-up questions, citations, stop/regenerate, feedback.

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import {
  DELETE as deleteConversation,
  GET as getConversation,
  PATCH as renameConversation,
} from "@/app/api/conversations/[id]/route";
import { GET as listConversations } from "@/app/api/conversations/route";
import { POST as uploadDocument } from "@/app/api/documents/route";
import { PATCH as rateMessage } from "@/app/api/messages/[id]/route";
import { GET as suggestions } from "@/app/api/suggestions/route";
import { createMockProvider } from "@/lib/ai/mock";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { runChatTurn } from "@/lib/chat/service";
import type { ChatStreamEvent } from "@/lib/chat/types";
import { prisma } from "@/lib/db";
import { authedRequest, createTestUser, type TestUser } from "./helpers/auth";

const policy = readFileSync(
  path.resolve(__dirname, "../prisma/seed-data/quillfield-security-policy.md"),
  "utf8",
);
const handbook = readFileSync(
  path.resolve(__dirname, "../prisma/seed-data/aurora-housing-handbook.md"),
  "utf8",
);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const noCtx = { params: Promise.resolve({}) };

async function upload(user: TestUser, name: string, content: string) {
  const form = new FormData();
  form.append("file", new File([content], name, { type: "text/markdown" }));
  const res = await uploadDocument(
    authedRequest(user, "/api/documents", { method: "POST", body: form }),
    noCtx,
  );
  return (await res.json()).document.id as string;
}

/** Parses an SSE body into events. */
async function readEvents(res: Response): Promise<ChatStreamEvent[]> {
  const text = await res.text();
  return text
    .split("\n\n")
    .filter((block) => block.trim())
    .map((block) => {
      const data = block.split("\n").find((l) => l.startsWith("data: "));
      return JSON.parse(data!.slice(6)) as ChatStreamEvent;
    });
}

const send = (user: TestUser, body: unknown) =>
  chat(
    authedRequest(user, "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

function doneOf(events: ChatStreamEvent[]) {
  const done = events.find((e) => e.type === "done");
  if (!done || done.type !== "done")
    throw new Error(`no done event: ${JSON.stringify(events.slice(-2))}`);
  return done;
}

describe("chat", () => {
  let user: TestUser;
  let policyId: string;
  let handbookId: string;
  let conversationId: string;

  beforeAll(async () => {
    resetRateLimits();
    user = await createTestUser();
    policyId = await upload(user, "quillfield-security-policy.md", policy);
    handbookId = await upload(user, "aurora-housing-handbook.md", handbook);
  });

  it("streams a cited answer and saves the conversation", async () => {
    const res = await send(user, { message: "How often are user access rights reviewed?" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
    expect(res.headers.get("x-accel-buffering")).toBe("no");

    const events = await readEvents(res);
    const types = events.map((e) => e.type);
    expect(types[0]).toBe("conversation");
    expect(types).toContain("sources");
    expect(types.filter((t) => t === "delta").length).toBeGreaterThan(3); // word by word
    expect(types.at(-1)).toBe("done");

    const streamed = events.flatMap((e) => (e.type === "delta" ? [e.text] : [])).join("");
    const { message, usage } = doneOf(events);
    expect(message.content).toBe(streamed.trim());
    expect(message.content).toMatch(/quarter/i);
    expect(message.content).toMatch(/\[\d\]/);
    expect(message.citations.length).toBeGreaterThan(0);
    expect(message.citations[0]).toMatchObject({ documentId: policyId, verified: true });
    expect(policy).toContain(message.citations[0].quote.replace(/…$/, ""));
    expect(message.sources.length).toBeGreaterThan(0);
    expect(usage).toMatchObject({ used: 1, limit: 50, plan: "FREE" });

    const first = events[0];
    if (first.type !== "conversation") throw new Error();
    conversationId = first.conversation.id;
    expect(first.conversation.title).toBe("How often are user access rights reviewed?");

    const saved = await (
      await getConversation(authedRequest(user, "/x"), ctx(conversationId))
    ).json();
    expect(saved.conversation.messages.map((m: { role: string }) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
  });

  it("understands a follow-up from the conversation", async () => {
    const res = await send(user, { conversationId, message: "And who performs them?" });
    const events = await readEvents(res);
    const sources = events.find((e) => e.type === "sources");
    if (sources?.type !== "sources") throw new Error("no sources");
    // The search query carried the earlier question's words.
    expect(sources.query).toMatch(/access rights/i);
    expect(sources.sources.length).toBeGreaterThan(0);
    const saved = await (
      await getConversation(authedRequest(user, "/x"), ctx(conversationId))
    ).json();
    expect(saved.conversation.messages).toHaveLength(4);
  });

  it("restricts answers to the selected sources", async () => {
    const res = await send(user, { message: "When are quiet hours?", documentIds: [policyId] });
    const { message } = doneOf(await readEvents(res));
    expect(message.sources.every((s) => s.documentId === policyId)).toBe(true);
    const res2 = await send(user, { message: "When are quiet hours?", documentIds: [handbookId] });
    const done2 = doneOf(await readEvents(res2));
    expect(done2.message.content).toMatch(/11 pm/);
    expect(done2.message.sources.every((s) => s.documentId === handbookId)).toBe(true);
  });

  it("summarises a document as an overview with follow-up suggestions", async () => {
    const { message } = doneOf(
      await readEvents(
        await send(user, { message: "Summarize this document", documentIds: [policyId] }),
      ),
    );
    expect(message.mode).toBe("overview");
    expect(message.content).toMatch(/^- /m);
    expect(message.followUps.length).toBeGreaterThan(0);
  });

  it("says so plainly when the sources don't answer it", async () => {
    const { message } = doneOf(
      await readEvents(
        await send(user, { message: "What is the airspeed velocity of an unladen swallow?" }),
      ),
    );
    expect(message.content).toMatch(/couldn't find/i);
    expect(message.citations).toEqual([]);
  });

  it("doesn't use an answer when there is nothing to search", async () => {
    const empty = await createTestUser();
    const { message, usage } = doneOf(
      await readEvents(await send(empty, { message: "What is our password policy?" })),
    );
    expect(message.content).toMatch(/couldn't find/i);
    expect(message.sources).toEqual([]);
    expect(usage.used).toBe(0);
  });

  it("regenerates the last answer in place", async () => {
    const res = await send(user, { conversationId, regenerate: true });
    const events = await readEvents(res);
    expect(events.some((e) => e.type === "done")).toBe(true);
    const saved = await (
      await getConversation(authedRequest(user, "/x"), ctx(conversationId))
    ).json();
    expect(saved.conversation.messages).toHaveLength(4);
  });

  it("stops when the client disconnects and keeps what was written", async () => {
    const slow = createMockProvider({ streamDelayMs: 5 });
    const controller = new AbortController();
    const seen: string[] = [];
    const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    for await (const event of runChatTurn({
      user: { ...me, email: me.email, plan: me.plan },
      provider: slow,
      message: "Summarize this document",
      documentIds: [policyId],
      signal: controller.signal,
    })) {
      seen.push(event.type);
      if (event.type === "delta" && seen.filter((t) => t === "delta").length === 3)
        controller.abort();
      if (event.type === "done") {
        expect(event.message.stopped).toBe(true);
        expect(event.message.content.length).toBeGreaterThan(0);
        expect(event.message.followUps).toEqual([]);
      }
    }
    expect(seen.at(-1)).toBe("done");
  });

  it("lists, searches, renames and deletes conversations", async () => {
    const list = await (
      await listConversations(authedRequest(user, "/api/conversations"), noCtx)
    ).json();
    expect(list.conversations.length).toBeGreaterThanOrEqual(4);
    const found = await (
      await listConversations(authedRequest(user, "/api/conversations?q=quarter"), noCtx)
    ).json();
    expect(found.conversations.map((c: { id: string }) => c.id)).toContain(conversationId);

    const renamed = await renameConversation(
      authedRequest(user, "/x", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Access reviews" }),
      }),
      ctx(conversationId),
    );
    expect((await renamed.json()).conversation.title).toBe("Access reviews");

    const other = await createTestUser();
    expect((await getConversation(authedRequest(other, "/x"), ctx(conversationId))).status).toBe(
      404,
    );
    expect((await send(other, { conversationId, message: "hi there friend" })).status).toBe(404);

    expect(
      (
        await deleteConversation(
          authedRequest(user, "/x", { method: "DELETE" }),
          ctx(conversationId),
        )
      ).status,
    ).toBe(204);
    expect(await prisma.message.count({ where: { conversationId } })).toBe(0);
  });

  it("records thumbs up/down on answers only", async () => {
    const { message } = doneOf(
      await readEvents(await send(user, { message: "Is data encrypted at rest?" })),
    );
    const rate = (id: string, feedback: number, who = user) =>
      rateMessage(
        authedRequest(who, "/x", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ feedback }),
        }),
        ctx(id),
      );
    expect((await rate(message.id, 1)).status).toBe(200);
    expect((await prisma.message.findUnique({ where: { id: message.id } }))?.feedback).toBe(1);
    expect((await rate(message.id, -1, await createTestUser())).status).toBe(404);
  });

  it("rejects empty messages, foreign documents and anonymous callers before streaming", async () => {
    expect((await send(user, { message: "   " })).status).toBe(400);
    const other = await createTestUser();
    const foreign = await send(other, {
      message: "What is the password policy?",
      documentIds: [policyId],
    });
    expect(foreign.status).toBe(400);
    const anon = await chat(
      new Request("http://test/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "hello there" }),
      }),
    );
    expect(anon.status).toBe(401);
  });

  it("returns a 402 (not a stream) when the daily allowance is used up", async () => {
    const capped = await createTestUser();
    await prisma.usageEvent.create({ data: { userId: capped.id, kind: "chat", units: 50 } });
    const res = await send(capped, { message: "What is the password policy?" });
    expect(res.status).toBe(402);
    expect((await res.json()).error.code).toBe("plan_limit");
  });

  it("suggests starter questions from the documents' outline", async () => {
    const res = await (
      await suggestions(authedRequest(user, `/api/suggestions?documentIds=${policyId}`), noCtx)
    ).json();
    expect(res.suggestions[0]).toBe("Summarize this document");
    expect(res.suggestions.length).toBe(4);
    expect(res.suggestions.slice(1).every((s: string) => s.endsWith("?"))).toBe(true);
  });
});
