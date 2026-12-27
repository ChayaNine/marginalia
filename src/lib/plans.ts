// Plans and their limits, modelled on how comparable document-chat apps meter
// usage: a daily allowance of AI answers, a cap on documents and file size.
// Every number can be changed with an environment variable (see .env.example).
//
// An "AI action" is one answer the model writes: a chat reply, a regenerated
// reply, or one drafted questionnaire answer.

export type PlanId = "GUEST" | "FREE" | "PRO";

export type Plan = {
  id: PlanId;
  label: string;
  priceMonthlyUsd: number;
  dailyAiActions: number;
  maxDocuments: number;
  maxUploadMb: number;
  maxQuestionSets: number;
  maxQuestionsPerSet: number;
  blurb: string;
  features: string[];
};

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

// Reserve room for multipart form overhead under Vercel's 4.5 MB default
// function payload limit. Local/VPS installs retain the original plan limits.
function uploadLimit(name: string, fallback: number): number {
  return Math.min(envInt(name, fallback), process.env.VERCEL === "1" ? 4 : Infinity);
}

export function getPlans(): Record<PlanId, Plan> {
  return {
    GUEST: {
      id: "GUEST",
      label: "Guest",
      priceMonthlyUsd: 0,
      dailyAiActions: envInt("PLAN_GUEST_DAILY_AI", 20),
      maxDocuments: envInt("PLAN_GUEST_MAX_DOCUMENTS", 5),
      maxUploadMb: uploadLimit("PLAN_GUEST_MAX_UPLOAD_MB", 5),
      maxQuestionSets: envInt("PLAN_GUEST_MAX_SETS", 2),
      maxQuestionsPerSet: envInt("PLAN_GUEST_MAX_QUESTIONS", 50),
      blurb: "Try it instantly with a sample workspace. Kept for 7 days.",
      features: ["Sample security policy and questionnaire", "Chat with citations", "No sign-up"],
    },
    FREE: {
      id: "FREE",
      label: "Free",
      priceMonthlyUsd: 0,
      dailyAiActions: envInt("PLAN_FREE_DAILY_AI", 50),
      maxDocuments: envInt("PLAN_FREE_MAX_DOCUMENTS", 20),
      maxUploadMb: uploadLimit("PLAN_FREE_MAX_UPLOAD_MB", 10),
      maxQuestionSets: envInt("PLAN_FREE_MAX_SETS", 5),
      maxQuestionsPerSet: envInt("PLAN_FREE_MAX_QUESTIONS", 100),
      blurb: "For trying it on your own documents.",
      features: [
        "Private workspace and saved chats",
        "Citations with page links",
        "Questionnaire drafting and CSV export",
      ],
    },
    PRO: {
      id: "PRO",
      label: "Pro",
      priceMonthlyUsd: envInt("PLAN_PRO_PRICE_USD", 12),
      dailyAiActions: envInt("PLAN_PRO_DAILY_AI", 1000),
      maxDocuments: envInt("PLAN_PRO_MAX_DOCUMENTS", 500),
      maxUploadMb: uploadLimit("PLAN_PRO_MAX_UPLOAD_MB", 32),
      maxQuestionSets: envInt("PLAN_PRO_MAX_SETS", 200),
      maxQuestionsPerSet: envInt("PLAN_PRO_MAX_QUESTIONS", 500),
      blurb: "For answering questionnaires every week.",
      features: ["Everything in Free", "Cancel anytime from your account"],
    },
  };
}

/** The plan a user is on: guests get GUEST limits; PRO only while the subscription is in good standing. */
export function planFor(user: { isGuest: boolean; plan: string }): Plan {
  const plans = getPlans();
  if (user.isGuest) return plans.GUEST;
  return user.plan === "PRO" ? plans.PRO : plans.FREE;
}
