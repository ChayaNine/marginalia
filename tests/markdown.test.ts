import { describe, expect, it } from "vitest";
import { inlineToText, parseInline, parseMarkdown } from "@/lib/chat/markdown";

describe("inline Markdown", () => {
  it("parses bold, italic, code, links and citation markers", () => {
    expect(parseInline("Use **AES-256** for *backups* and `tls` [1][2].")).toEqual([
      { type: "text", text: "Use " },
      { type: "strong", children: [{ type: "text", text: "AES-256" }] },
      { type: "text", text: " for " },
      { type: "em", children: [{ type: "text", text: "backups" }] },
      { type: "text", text: " and " },
      { type: "code", text: "tls" },
      { type: "text", text: " " },
      { type: "cite", n: 1 },
      { type: "cite", n: 2 },
      { type: "text", text: "." },
    ]);
    expect(parseInline("[the docs](https://example.com/a)")).toEqual([
      {
        type: "link",
        href: "https://example.com/a",
        children: [{ type: "text", text: "the docs" }],
      },
    ]);
  });

  it("leaves unsafe links, snake_case and unfinished syntax as text", () => {
    expect(parseInline("[x](javascript:alert(1))")).toEqual([
      { type: "text", text: "[x](javascript:alert(1))" },
    ]);
    expect(parseInline("set max_upload_mb now")).toEqual([
      { type: "text", text: "set max_upload_mb now" },
    ]);
    expect(parseInline("half **writ")).toEqual([{ type: "text", text: "half **writ" }]);
    expect(parseInline("2 * 3 * 4")).toEqual([{ type: "text", text: "2 * 3 * 4" }]);
  });

  it("finds citations inside bold text", () => {
    expect(parseInline("**quarterly [1]**")).toEqual([
      {
        type: "strong",
        children: [
          { type: "text", text: "quarterly " },
          { type: "cite", n: 1 },
        ],
      },
    ]);
  });
});

describe("block Markdown", () => {
  it("parses paragraphs, headings and lists", () => {
    const blocks = parseMarkdown(
      "Intro line [1].\n\n### Details\n\n- one [1]\n- two\n  - nested\n\n1. first\n2. second",
    );
    expect(blocks.map((b) => b.type)).toEqual(["p", "heading", "ul", "ol"]);
    const ul = blocks[2];
    if (ul.type !== "ul") throw new Error();
    expect(ul.items.map((i) => i.depth)).toEqual([0, 0, 1]);
    const ol = blocks[3];
    if (ol.type !== "ol") throw new Error();
    expect(ol.items).toHaveLength(2);
  });

  it("parses code fences, quotes, rules and tables", () => {
    const blocks = parseMarkdown(
      "```ts\nconst a = 1;\n```\n> quoted\n\n---\n\n| Control | Status |\n|---|---|\n| MFA | **Yes** [2] |\n| SSO | No |",
    );
    expect(blocks.map((b) => b.type)).toEqual(["code", "quote", "hr", "table"]);
    const table = blocks[3];
    if (table.type !== "table") throw new Error();
    expect(table.rows).toHaveLength(2);
    expect(inlineToText(table.rows[0][1])).toBe("Yes [2]");
  });

  it("keeps single line breaks inside a paragraph", () => {
    const [p] = parseMarkdown("line one\nline two");
    if (p.type !== "p") throw new Error();
    expect(p.children.map((c) => c.type)).toEqual(["text", "br", "text"]);
  });

  it("handles an unterminated code fence mid-stream", () => {
    const blocks = parseMarkdown("Here:\n```\npartial");
    expect(blocks.map((b) => b.type)).toEqual(["p", "code"]);
  });
});

import { parseSseBuffer } from "@/lib/chat/client";

describe("SSE parsing", () => {
  it("returns complete events and keeps the partial remainder", () => {
    const { events, rest } = parseSseBuffer(
      'event: delta\ndata: {"type":"delta","text":"Hel"}\n\nevent: delta\ndata: {"type":"delta","text":"lo"}\n\nevent: do',
    );
    expect(events).toEqual([
      { type: "delta", text: "Hel" },
      { type: "delta", text: "lo" },
    ]);
    expect(rest).toBe("event: do");
  });
});
