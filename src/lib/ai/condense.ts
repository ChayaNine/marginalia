// Turning a follow-up into a standalone question without a model.
//
// "And for administrators?" after "Do you enforce MFA for employees?" can't be
// searched on its own. A model rewrites it properly (see openai.ts); this is the
// offline fallback: when the message looks like a follow-up, search with the
// previous question's words as well.

import { planQuestion } from "@/lib/rag/overview";
import type { ChatTurn } from "./provider";

const FOLLOW_UP_CUE =
  /^(and|also|but|so|then|what about|how about|why|how so|really|tell me more|more|explain|elaborate|which one|what else|same for|any|anything else|can you|could you)\b/i;
const REFERS_BACK =
  /\b(it|its|they|them|their|this|that|these|those|there|he|she|one|ones|above|previous|earlier)\b/i;

export function looksLikeFollowUp(question: string): boolean {
  // "Summarize this document" is complete on its own, whatever came before.
  const plan = planQuestion(question);
  if (plan.overview && plan.asksForOverview) return false;
  const words = question.trim().split(/\s+/).filter(Boolean);
  return words.length <= 5 || FOLLOW_UP_CUE.test(question.trim()) || REFERS_BACK.test(question);
}

export function condenseHeuristically(history: ChatTurn[], question: string): string {
  const lastUser = [...history].reverse().find((t) => t.role === "user");
  if (!lastUser || !looksLikeFollowUp(question)) return question;
  return `${question} (${lastUser.content.replace(/\s+/g, " ").slice(0, 300)})`;
}
