// Citations for streamed answers.
//
// A streamed answer is plain Markdown with [n] markers — there is no JSON to
// carry quotes. So after the stream ends, each marker is matched back to its
// source: the claim it follows (the text since the previous sentence end or
// marker) is compared with every sentence of passage n, and the closest
// sentence becomes the citation's quote. It is copied from the source, so it
// is always real text; `verified` says whether it actually supports the claim
// (enough of the claim's words appear in it or around it).

import type { ResolvedCitation, RetrievedChunk } from "@/lib/rag/citations";
import { splitSentences } from "@/lib/text/sentences";
import { tokenize } from "@/lib/text/tokenize";

/** Share of a claim's distinct words the quoted passage must contain to count as support. */
export const SUPPORT_THRESHOLD = 0.34;
const MARKER_GROUP = /(?:\s*\[\d{1,3}\])+/g;

/** Removes markers that point at sources that don't exist (e.g. [9] with 4 sources). */
export function stripInvalidMarkers(text: string, sourceCount: number): string {
  return text
    .replace(/\[(\d{1,3})\]/g, (whole, n: string) => {
      const i = Number(n);
      return i >= 1 && i <= sourceCount ? whole : "";
    })
    .replace(/[ \t]+([.,;:!?])/g, "$1");
}

/** Each marker group with the claim text just before it. */
export function claimsWithMarkers(text: string): { claim: string; sources: number[] }[] {
  const out: { claim: string; sources: number[] }[] = [];
  let last = 0;
  for (const match of text.matchAll(MARKER_GROUP)) {
    const start = match.index ?? 0;
    const before = text.slice(last, start);
    // The claim starts after the last sentence end, line break or bullet in `before`.
    const boundary = Math.max(
      before.lastIndexOf(". "),
      before.lastIndexOf("! "),
      before.lastIndexOf("? "),
      before.lastIndexOf("\n"),
    );
    const claim = (boundary >= 0 ? before.slice(boundary + 1) : before)
      .replace(/[*_`#>]+/g, " ")
      .replace(/^\s*(?:[-•]|\d+[.)])\s+/, "")
      .replace(/\s+/g, " ")
      .trim();
    const sources = [...match[0].matchAll(/\[(\d{1,3})\]/g)].map((m) => Number(m[1]));
    out.push({ claim, sources });
    last = start + match[0].length;
  }
  return out;
}

function support(claimTokens: Set<string>, sentenceTokens: Set<string>): number {
  if (claimTokens.size === 0) return 0;
  let hit = 0;
  for (const t of claimTokens) if (sentenceTokens.has(t)) hit++;
  return hit / claimTokens.size;
}

export function attributeCitations(answer: string, sources: RetrievedChunk[]): ResolvedCitation[] {
  const sentenceCache = new Map<number, { text: string; tokens: Set<string> }[]>();
  const sentencesOf = (n: number) => {
    let cached = sentenceCache.get(n);
    if (!cached) {
      const chunk = sources[n - 1];
      cached = splitSentences(chunk.content)
        .map((text) => text.trim())
        .filter((text) => text.length >= 12)
        .map((text) => ({ text, tokens: new Set(tokenize(text)) }));
      if (cached.length === 0)
        cached = [
          { text: chunk.content.trim().slice(0, 300), tokens: new Set(tokenize(chunk.content)) },
        ];
      sentenceCache.set(n, cached);
    }
    return cached;
  };

  const out: ResolvedCitation[] = [];
  const seen = new Set<string>();
  for (const { claim, sources: numbers } of claimsWithMarkers(answer)) {
    const claimTokens = new Set(tokenize(claim));
    for (const n of numbers) {
      const chunk = sources[n - 1];
      if (!chunk) continue;
      const sentences = sentencesOf(n);
      let best = sentences[0];
      let bestScore = -1;
      sentences.forEach((s, i) => {
        // A claim often paraphrases two adjacent sentences: let neighbours help a little.
        const near = new Set([...s.tokens, ...(sentences[i + 1]?.tokens ?? [])]);
        const score = support(claimTokens, s.tokens) + 0.25 * support(claimTokens, near);
        if (score > bestScore) {
          best = s;
          bestScore = score;
        }
      });
      const chunkTokens = new Set(tokenize(chunk.content));
      const verified =
        claimTokens.size > 0 && support(claimTokens, chunkTokens) >= SUPPORT_THRESHOLD;
      const quote = best.text.length > 400 ? `${best.text.slice(0, 397)}…` : best.text;
      const key = `${n}|${quote}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        order: out.length,
        source: n,
        chunkId: chunk.chunkId,
        documentId: chunk.documentId,
        documentTitle: chunk.documentTitle,
        chunkIndex: chunk.chunkIndex,
        heading: chunk.heading,
        pageStart: chunk.pageStart,
        pageEnd: chunk.pageEnd,
        quote,
        verified,
      });
    }
  }
  return out;
}
