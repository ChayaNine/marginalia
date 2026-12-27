import { describe, expect, it } from "vitest";
import { attributeCitations, claimsWithMarkers, stripInvalidMarkers } from "@/lib/chat/attribute";
import type { RetrievedChunk } from "@/lib/rag/citations";
import { followUpsFromSources, toChatMarkdown } from "@/lib/ai/mock";
import { condenseHeuristically, looksLikeFollowUp } from "@/lib/ai/condense";
import { starterQuestions } from "@/lib/chat/suggest";
import { titleFrom } from "@/lib/chat/service";

const chunk = (content: string, i: number, heading: string | null = null): RetrievedChunk => ({
  chunkId: `c${i}`,
  documentId: "d1",
  documentTitle: "Security policy",
  chunkIndex: i,
  content,
  heading,
  pageStart: i + 1,
  pageEnd: i + 1,
  score: 1,
  vectorScore: 0.5,
  keywordScore: 0.5,
});

const sources = [
  chunk(
    "All laptops use full-disk encryption. Backups are encrypted with AES-256 and kept for 35 days.",
    0,
  ),
  chunk(
    "Multi-factor authentication is required for all employees. Administrators must use hardware security keys.",
    1,
  ),
];

describe("citation attribution for streamed answers", () => {
  it("splits an answer into claims with their markers", () => {
    expect(
      claimsWithMarkers(
        "Backups are encrypted [1]. MFA is required [2][1].\n- Admins use keys [2]",
      ),
    ).toEqual([
      { claim: "Backups are encrypted", sources: [1] },
      { claim: "MFA is required", sources: [2, 1] },
      { claim: "Admins use keys", sources: [2] },
    ]);
  });

  it("quotes the sentence of the source that supports each claim", () => {
    const citations = attributeCitations(
      "Backups are encrypted with **AES-256** [1]. Administrators need hardware security keys [2].",
      sources,
    );
    expect(citations.map((c) => [c.source, c.quote, c.verified])).toEqual([
      [1, "Backups are encrypted with AES-256 and kept for 35 days.", true],
      [2, "Administrators must use hardware security keys.", true],
    ]);
    expect(citations[0]).toMatchObject({ documentId: "d1", chunkId: "c0", pageStart: 1 });
  });

  it("flags a marker whose source doesn't support the claim", () => {
    const [c] = attributeCitations("The office cafeteria serves vegan lunches [2].", sources);
    expect(c.verified).toBe(false);
  });

  it("drops markers for sources that don't exist", () => {
    expect(stripInvalidMarkers("Yes [1][7]. No [3] .", 2)).toBe("Yes [1]. No.");
    expect(attributeCitations("Yes [5].", sources)).toEqual([]);
  });
});

describe("follow-ups", () => {
  it("detects follow-up questions and carries the previous question's words", () => {
    expect(looksLikeFollowUp("And for admins?")).toBe(true);
    expect(looksLikeFollowUp("What does it cost?")).toBe(true);
    expect(looksLikeFollowUp("What encryption standard protects customer backups at rest?")).toBe(
      false,
    );
    const history = [
      { role: "user" as const, content: "Do employees need MFA?" },
      { role: "assistant" as const, content: "Yes [1]." },
    ];
    expect(condenseHeuristically(history, "And administrators?")).toBe(
      "And administrators? (Do employees need MFA?)",
    );
    expect(
      condenseHeuristically(history, "What encryption standard protects customer backups at rest?"),
    ).toBe("What encryption standard protects customer backups at rest?");
  });

  it("suggests next questions from section headings not yet asked about", () => {
    const qs = followUpsFromSources("How are backups encrypted?", [
      {
        index: 1,
        documentTitle: "P",
        chunkIndex: 0,
        content: "x",
        heading: "Policy › 4. Encryption and backups",
      },
      {
        index: 2,
        documentTitle: "P",
        chunkIndex: 1,
        content: "x",
        heading: "Policy › 5. Incident response",
      },
      { index: 3, documentTitle: "P", chunkIndex: 2, content: "x", heading: "Policy › References" },
    ]);
    expect(qs).toEqual(["What does it say about incident response?"]);
  });

  it("builds starter questions from a document outline", () => {
    const qs = starterQuestions([
      {
        title: "Policy",
        summary: {
          abstract: null,
          keyPoints: [],
          outline: [
            { heading: "1. Purpose", level: 1, page: null, chunkIndex: 0 },
            { heading: "2. Access control", level: 1, page: null, chunkIndex: 1 },
            { heading: "3. Encryption", level: 1, page: null, chunkIndex: 2 },
            { heading: "4. MFA enrolment", level: 1, page: null, chunkIndex: 3 },
          ],
        },
      },
    ]);
    expect(qs[0]).toBe("Summarize this document");
    expect(qs).toContain("What does it say about access control?");
    expect(qs).toContain("What does it say about MFA enrolment?");
    expect(qs.some((q) => /purpose/i.test(q))).toBe(false);
  });
});

describe("chat formatting", () => {
  it("titles a conversation from its first message", () => {
    expect(titleFrom("  how often are access rights reviewed??  ")).toBe(
      "How often are access rights reviewed?",
    );
    expect(titleFrom("a".repeat(100)).length).toBeLessThanOrEqual(61);
  });

  it("turns an extractive overview into Markdown", () => {
    const md = toChatMarkdown(
      {
        answer: "It is a policy. [1]\n\nKey points:\n• One. [1]\n• Two. [2]",
        citations: [],
        confidence: "medium",
        insufficient: false,
        model: "m",
      },
      "overview",
    );
    expect(md).toBe("It is a policy. [1]\n\n**Key points**\n\n- One. [1]\n- Two. [2]");
  });
});

describe("follow-up detection edge cases", () => {
  it("treats a request for a summary as complete on its own", () => {
    expect(looksLikeFollowUp("Summarize this document")).toBe(false);
    expect(looksLikeFollowUp("Who does them?")).toBe(true);
  });
});
