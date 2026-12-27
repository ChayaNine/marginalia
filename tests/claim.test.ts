// Upgrading an existing install: public signups cannot claim pre-account data.
// An offline administrator can explicitly recover verified legacy ownership.

import { describe, expect, it } from "vitest";
import { POST as signup } from "@/app/api/auth/signup/route";
import { createMockProvider } from "@/lib/ai/mock";
import { prisma } from "@/lib/db";
import { claimLegacyWorkspace } from "@/lib/auth/legacy";
import { ingestDocument } from "@/lib/rag/ingest";

const noCtx = { params: Promise.resolve({}) };
const req = (body: unknown) =>
  new Request("http://test/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("legacy workspace recovery", () => {
  it("keeps unowned data private and requires explicit offline recovery", async () => {
    const doc = await ingestDocument({
      filename: "old.md",
      mimeType: "text/markdown",
      bytes: new TextEncoder().encode(
        "# Old notes\n\nThese notes were uploaded before accounts existed.",
      ),
      provider: createMockProvider(),
    });
    const set = await prisma.questionSet.create({ data: { name: "Old set" } });

    const first = await (
      await signup(
        req({ name: "Owner", email: "owner@example.com", password: "longenough1" }),
        noCtx,
      )
    ).json();
    expect((await prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).userId).toBeNull();
    expect(
      (await prisma.questionSet.findUniqueOrThrow({ where: { id: set.id } })).userId,
    ).toBeNull();
    expect(await claimLegacyWorkspace("owner@example.com")).toEqual({
      documents: 1,
      questionSets: 1,
      applied: false,
    });
    expect((await prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).userId).toBeNull();
    expect(await claimLegacyWorkspace("owner@example.com", true)).toEqual({
      documents: 1,
      questionSets: 1,
      applied: true,
    });
    expect((await prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).userId).toBe(
      first.user.id,
    );
    expect((await prisma.questionSet.findUniqueOrThrow({ where: { id: set.id } })).userId).toBe(
      first.user.id,
    );

    const orphan = await prisma.questionSet.create({ data: { name: "Made later without owner" } });
    await signup(
      req({ name: "Second", email: "second@example.com", password: "longenough1" }),
      noCtx,
    );
    expect(
      (await prisma.questionSet.findUniqueOrThrow({ where: { id: orphan.id } })).userId,
    ).toBeNull();
  });
});
