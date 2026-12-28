// Starter questions for an empty chat, from the documents' own structure
// (their outline and summary) — free, instant, and specific to what's there.

import type { DocumentSummary } from "@/lib/rag/summary";

const SKIP =
  /^(abstract|introduction|background|references|bibliography|appendix|acknowledg|contents|table of contents|conclusions?|summary|overview|scope|purpose|definitions|document control|revision history)\b/i;

function cleanHeading(heading: string): string {
  return heading
    .replace(/^(?:\d+(?:\.\d+)*|[IVXLC]+|[A-H])[.)]?\s+/, "")
    .replace(/[:.]+$/, "")
    .trim();
}

function lowerFirst(text: string): string {
  // Keep acronyms ("MFA policy") and proper nouns that are all caps.
  return /^[A-Z]{2,}/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

export function starterQuestions(
  documents: { title: string; summary: DocumentSummary | null }[],
  max = 4,
): string[] {
  if (documents.length === 0) return [];
  const out: string[] = [];
  const single = documents.length === 1;
  out.push(single ? "Summarize this document" : "Give me an overview of these documents");

  const headings: string[] = [];
  for (const doc of documents.slice(0, 5)) {
    for (const entry of doc.summary?.outline ?? []) {
      if (entry.level > 2) continue;
      const h = cleanHeading(entry.heading);
      if (h.length < 4 || h.length > 50 || SKIP.test(h) || /\d{4}/.test(h)) continue;
      if (!headings.some((x) => x.toLowerCase() === h.toLowerCase())) headings.push(h);
    }
  }
  // Spread picks across the outline rather than the first few sections.
  const step = Math.max(1, Math.floor(headings.length / (max - 1)));
  for (let i = 0; i < headings.length && out.length < max; i += step) {
    out.push(`What does ${single ? "it" : "it all"} say about ${lowerFirst(headings[i])}?`);
  }
  if (out.length < max)
    out.push(
      single
        ? "What are the most important numbers and facts in it?"
        : "What do these documents have in common?",
    );
  if (out.length < max) out.push("What questions does this leave unanswered?");
  return out.slice(0, max);
}
