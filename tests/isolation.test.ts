// Tenant isolation and plan limits: one user can never see, change or search
// another user's data, and quotas stop work before it costs anything.

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as ask } from "@/app/api/ask/route";
import { PATCH as patchAnswer } from "@/app/api/answers/[id]/route";
import {
  DELETE as deleteDocument,
  GET as getDocument,
  PATCH as renameDocument,
} from "@/app/api/documents/[id]/route";
import { GET as getFile } from "@/app/api/documents/[id]/file/route";
import { POST as reprocess } from "@/app/api/documents/[id]/reprocess/route";
import { GET as listDocuments, POST as uploadDocument } from "@/app/api/documents/route";
import { DELETE as deleteSet, GET as getSet } from "@/app/api/question-sets/[id]/route";
import { POST as draftSet } from "@/app/api/question-sets/[id]/draft/route";
import { GET as exportSet } from "@/app/api/question-sets/[id]/export/route";
import { POST as createSet } from "@/app/api/question-sets/route";
import { POST as draftQuestion } from "@/app/api/questions/[id]/draft/route";
import { GET as usage } from "@/app/api/usage/route";
import { prisma } from "@/lib/db";
import { authedRequest, createTestUser, type TestUser } from "./helpers/auth";

const handbook = readFileSync(
  path.resolve(__dirname, "../prisma/seed-data/aurora-housing-handbook.md"),
  "utf8",
);
const faqCsv = readFileSync(
  path.resolve(__dirname, "../prisma/seed-data/resident-faq.csv"),
  "utf8",
);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const noCtx = { params: Promise.resolve({}) };

const json = (user: TestUser, url: string, method: string, body?: unknown) =>
  authedRequest(user, url, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function upload(
  user: TestUser,
  name: string,
  content: string | Uint8Array,
  type = "text/markdown",
) {
  const form = new FormData();
  form.append("file", new File([content as BlobPart], name, { type }));
  return uploadDocument(
    authedRequest(user, "/api/documents", { method: "POST", body: form }),
    noCtx,
  );
}

describe("tenant isolation", () => {
  let alice: TestUser;
  let bob: TestUser;
  let aliceDoc: string;
  let aliceSet: string;
  let aliceQuestion: string;
  let aliceAnswer: string;

  beforeAll(async () => {
    alice = await createTestUser({ plan: "PRO" });
    bob = await createTestUser({ plan: "PRO" });
    aliceDoc = (await (await upload(alice, "handbook.md", handbook)).json()).document.id;
    const set = await (
      await createSet(
        json(alice, "/api/question-sets", "POST", { name: "FAQ", csv: faqCsv }),
        noCtx,
      )
    ).json();
    aliceSet = set.questionSet.id;
    aliceQuestion = set.questionSet.questions[0].id;
    const drafted = await (
      await draftQuestion(json(alice, "/x", "POST"), ctx(aliceQuestion))
    ).json();
    aliceAnswer = drafted.answer.id;
  });

  it("lists only your own documents", async () => {
    const mine = await (await listDocuments(authedRequest(alice, "/api/documents"), noCtx)).json();
    const theirs = await (await listDocuments(authedRequest(bob, "/api/documents"), noCtx)).json();
    expect(mine.documents.map((d: { id: string }) => d.id)).toEqual([aliceDoc]);
    expect(theirs.documents).toEqual([]);
  });

  it("returns 404 for another user's document, file, set, question and answer", async () => {
    expect((await getDocument(authedRequest(bob, "/x"), ctx(aliceDoc))).status).toBe(404);
    expect((await getFile(authedRequest(bob, "/x"), ctx(aliceDoc))).status).toBe(404);
    expect((await reprocess(json(bob, "/x", "POST"), ctx(aliceDoc))).status).toBe(404);
    expect(
      (await renameDocument(json(bob, "/x", "PATCH", { title: "pwned" }), ctx(aliceDoc))).status,
    ).toBe(404);
    expect((await deleteDocument(json(bob, "/x", "DELETE"), ctx(aliceDoc))).status).toBe(404);
    expect((await getSet(authedRequest(bob, "/x"), ctx(aliceSet))).status).toBe(404);
    expect((await exportSet(authedRequest(bob, "/x?scope=all"), ctx(aliceSet))).status).toBe(404);
    expect((await draftSet(json(bob, "/x", "POST"), ctx(aliceSet))).status).toBe(404);
    expect((await deleteSet(json(bob, "/x", "DELETE"), ctx(aliceSet))).status).toBe(404);
    expect((await draftQuestion(json(bob, "/x", "POST"), ctx(aliceQuestion))).status).toBe(404);
    expect(
      (await patchAnswer(json(bob, "/x", "PATCH", { status: "APPROVED" }), ctx(aliceAnswer)))
        .status,
    ).toBe(404);
    // Nothing changed.
    expect((await prisma.document.findUnique({ where: { id: aliceDoc } }))?.title).not.toBe(
      "pwned",
    );
    expect((await prisma.answer.findUnique({ where: { id: aliceAnswer } }))?.status).toBe("DRAFT");
  });

  it("never searches another user's documents", async () => {
    const res = await (
      await ask(json(bob, "/api/ask", "POST", { question: "When are quiet hours?" }), noCtx)
    ).json();
    expect(res.result.insufficient).toBe(true);
    expect(res.result.sources).toEqual([]);
    // Even when naming Alice's document id explicitly.
    const named = await (
      await ask(
        json(bob, "/api/ask", "POST", {
          question: "When are quiet hours?",
          documentIds: [aliceDoc],
        }),
        noCtx,
      )
    ).json();
    expect(named.result.sources).toEqual([]);
    const hers = await (
      await ask(json(alice, "/api/ask", "POST", { question: "When are quiet hours?" }), noCtx)
    ).json();
    expect(hers.result.sources.length).toBeGreaterThan(0);
  });

  it("lets two users upload the same file independently", async () => {
    const res = await upload(bob, "handbook.md", handbook);
    expect(res.status).toBe(201);
    const bobDoc = (await res.json()).document.id;
    expect(bobDoc).not.toBe(aliceDoc);
    // And the same user uploading it again is still a duplicate.
    expect((await upload(bob, "handbook.md", handbook)).status).toBe(409);
  });
});

describe("plan limits", () => {
  it("stops AI answers at the daily allowance with a 402 and resets info", async () => {
    const user = await createTestUser();
    await upload(user, "handbook.md", handbook);
    // Use up all but one of today's answers.
    await prisma.usageEvent.create({ data: { userId: user.id, kind: "chat", units: 49 } });
    const ok = await ask(
      json(user, "/api/ask", "POST", { question: "When are quiet hours?" }),
      noCtx,
    );
    expect(ok.status).toBe(200);
    const blocked = await ask(
      json(user, "/api/ask", "POST", { question: "When are quiet hours?" }),
      noCtx,
    );
    expect(blocked.status).toBe(402);
    const body = await blocked.json();
    expect(body.error.code).toBe("plan_limit");
    expect(body.error.details).toMatchObject({ limit: 50, used: 50, plan: "FREE" });
    expect(body.error.details.resetAt).toMatch(/T00:00:00/);

    const summary = (await (await usage(authedRequest(user, "/api/usage"), noCtx)).json()).usage;
    expect(summary).toMatchObject({
      aiActionsToday: 50,
      documents: 1,
      plan: { id: "FREE", dailyAiActions: 50 },
    });
  });

  it("stops a draft batch when the allowance runs out, without marking questions failed", async () => {
    const user = await createTestUser();
    await upload(user, "handbook.md", handbook);
    const set = await (
      await createSet(json(user, "/api/question-sets", "POST", { name: "FAQ", csv: faqCsv }), noCtx)
    ).json();
    await prisma.usageEvent.create({ data: { userId: user.id, kind: "chat", units: 48 } });
    const res = await (
      await draftSet(json(user, "/x", "POST", { limit: 5 }), ctx(set.questionSet.id))
    ).json();
    expect(res.drafted).toBe(2);
    expect(res.failed).toEqual([]);
    expect(res.limit.message).toMatch(/used all 50/);
    const again = await draftSet(json(user, "/x", "POST", { limit: 5 }), ctx(set.questionSet.id));
    expect(again.status).toBe(402);
  });

  it("limits the number of documents and question sets, and upload size by plan", async () => {
    const guest = await createTestUser({ isGuest: true });
    for (let i = 0; i < 5; i++) {
      expect(
        (
          await upload(
            guest,
            `note-${i}.md`,
            `# Note ${i}\n\nThis is note number ${i} about topic ${i}.`,
          )
        ).status,
      ).toBe(201);
    }
    const sixth = await upload(
      guest,
      "note-6.md",
      "# Note 6\n\nOne more note than the guest plan allows.",
    );
    expect(sixth.status).toBe(402);
    expect((await sixth.json()).error.message).toMatch(/holds 5 documents/);

    const big = await upload(await createTestUser(), "big.md", "a ".repeat(6 * 1024 * 1024));
    expect(big.status).toBe(402); // 12 MB, over the Free plan's 10 MB
    expect((await big.json()).error.message).toMatch(/up to 10 MB/);

    for (let i = 0; i < 2; i++) {
      expect(
        (
          await createSet(
            json(guest, "/api/question-sets", "POST", { name: `S${i}`, csv: "Question\nWhat?" }),
            noCtx,
          )
        ).status,
      ).toBe(201);
    }
    expect(
      (
        await createSet(
          json(guest, "/api/question-sets", "POST", { name: "S3", csv: "Question\nWhat?" }),
          noCtx,
        )
      ).status,
    ).toBe(402);
  });

  it("records token usage and cost per answer", async () => {
    const user = await createTestUser({ plan: "PRO" });
    await upload(user, "handbook.md", handbook);
    await ask(json(user, "/api/ask", "POST", { question: "When are quiet hours?" }), noCtx);
    const events = await prisma.usageEvent.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    });
    expect(events.map((e) => e.kind)).toEqual(["upload", "ask"]);
    expect(events[0].units).toBe(0); // uploads don't use AI answers
    expect(events[1].units).toBe(1);
    expect(events[1].inputTokens).toBeGreaterThan(0);
  });
});
