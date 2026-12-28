// A small Markdown parser for chat answers.
//
// Models answer in Markdown; we render it as React elements (never as HTML
// strings), so nothing a model or a document says can inject markup or script.
// It covers what answers actually use — paragraphs, headings, bullet and
// numbered lists (with nesting), bold/italic/code, links, block quotes, code
// blocks, tables — plus [n] citation markers. Half-written syntax mid-stream
// ("**bol") simply shows as text until it is closed.

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; text: string }
  | { type: "cite"; n: number }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "br" };

export type ListItem = { depth: number; children: Inline[] };

export type Block =
  | { type: "p"; children: Inline[] }
  | { type: "heading"; level: 1 | 2 | 3 | 4; children: Inline[] }
  | { type: "ul"; items: ListItem[] }
  | { type: "ol"; start: number; items: ListItem[] }
  | { type: "code"; lang: string; text: string }
  | { type: "quote"; children: Inline[] }
  | { type: "hr" }
  | { type: "table"; header: Inline[][]; rows: Inline[][][] };

const INLINE =
  /(`[^`\n]+`)|(\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*)|(\[(\d{1,3})\])|(\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\))|((?<![\w*])\*(?=[^\s*])([^*\n]+?)(?<=\S)\*(?![\w*]))|((?<![\w])_(?=\S)([^_\n]+?)(?<=\S)_(?![\w]))/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  const pushText = (t: string) => {
    if (!t) return;
    const parts = t.split("\n");
    parts.forEach((part, i) => {
      if (i > 0) out.push({ type: "br" });
      if (part) {
        const prev = out[out.length - 1];
        if (prev?.type === "text") prev.text += part;
        else out.push({ type: "text", text: part });
      }
    });
  };
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    pushText(text.slice(last, start));
    if (m[1]) out.push({ type: "code", text: m[1].slice(1, -1) });
    else if (m[2]) out.push({ type: "strong", children: parseInline(m[3]) });
    else if (m[4]) out.push({ type: "cite", n: Number(m[5]) });
    else if (m[6]) out.push({ type: "link", href: m[8], children: parseInline(m[7]) });
    else if (m[9]) out.push({ type: "em", children: parseInline(m[10]) });
    else if (m[11]) out.push({ type: "em", children: parseInline(m[12]) });
    last = start + m[0].length;
  }
  pushText(text.slice(last));
  return out;
}

const HEADING = /^(#{1,4})\s+(.*)$/;
const BULLET = /^(\s*)[-*•+]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const FENCE = /^\s*```(\w*)\s*$/;
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length) {
      blocks.push({ type: "p", children: parseInline(paragraph.join("\n").trim()) });
      paragraph = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      blocks.push({ type: "code", lang: fence[1], text: body.join("\n") });
      continue;
    }

    if (!line.trim()) {
      flush();
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3 | 4,
        children: parseInline(heading[2].trim()),
      });
      continue;
    }

    if (HR.test(line) && !BULLET.test(line.replace(/^(\s*)-{3,}/, ""))) {
      flush();
      blocks.push({ type: "hr" });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      flush();
      const header = cells(line).map(parseInline);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        rows.push(cells(lines[i]).map(parseInline));
        i++;
      }
      i--;
      blocks.push({ type: "table", header, rows });
      continue;
    }

    if (line.startsWith(">")) {
      flush();
      const quote: string[] = [];
      while (i < lines.length && lines[i].startsWith(">"))
        quote.push(lines[i++].replace(/^>\s?/, ""));
      i--;
      blocks.push({ type: "quote", children: parseInline(quote.join("\n")) });
      continue;
    }

    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    if (bullet || numbered) {
      flush();
      const ordered = !bullet;
      const items: ListItem[] = [];
      const start = numbered ? Number(numbered[2]) : 1;
      while (i < lines.length) {
        const b = BULLET.exec(lines[i]);
        const n = NUMBERED.exec(lines[i]);
        const m = ordered ? (n ?? b) : (b ?? n);
        if (m) {
          const indent = m[1].replace(/\t/g, "  ").length;
          const text = (m === n ? n![3] : b![2]).trim();
          items.push({ depth: Math.min(3, Math.floor(indent / 2)), children: parseInline(text) });
          i++;
        } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) {
          // A wrapped continuation line of the previous item.
          const prev = items[items.length - 1];
          prev.children = [
            ...prev.children,
            { type: "text", text: " " },
            ...parseInline(lines[i].trim()),
          ];
          i++;
        } else {
          break;
        }
      }
      i--;
      blocks.push(ordered ? { type: "ol", start, items } : { type: "ul", items });
      continue;
    }

    paragraph.push(line);
  }
  flush();
  return blocks;
}

/** Plain text (for copying an answer without Markdown symbols but with [n] markers). */
export function inlineToText(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case "text":
        case "code":
          return n.text;
        case "cite":
          return `[${n.n}]`;
        case "br":
          return "\n";
        default:
          return inlineToText(n.children);
      }
    })
    .join("");
}
