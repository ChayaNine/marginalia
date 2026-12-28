// Metering: every AI answer, draft and upload is a UsageEvent with the tokens it
// used and an estimated cost. Quotas are checked before work starts.

import { prisma } from "@/lib/db";
import { PlanLimitError } from "@/lib/errors";
import { planFor, type Plan } from "@/lib/plans";
import { estimateCostUsd } from "@/lib/pricing";

export type UsageKind = "chat" | "ask" | "draft" | "upload" | "assist";

export type Metered = { isGuest: boolean; plan: string; id: string };

/** Start of the current usage day (UTC midnight). */
export function usageDayStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function nextResetAt(now = new Date()): Date {
  return new Date(usageDayStart(now).getTime() + 24 * 60 * 60 * 1000);
}

export async function aiActionsToday(userId: string): Promise<number> {
  const agg = await prisma.usageEvent.aggregate({
    where: { userId, createdAt: { gte: usageDayStart() } },
    _sum: { units: true },
  });
  return agg._sum.units ?? 0;
}

/** Throws PlanLimitError when `units` more AI actions would exceed today's allowance. */
export async function assertAiAllowance(user: Metered, units = 1): Promise<Plan> {
  const plan = planFor(user);
  const used = await aiActionsToday(user.id);
  if (used + units > plan.dailyAiActions) {
    throw new PlanLimitError(
      used >= plan.dailyAiActions
        ? `You've used all ${plan.dailyAiActions} AI answers for today on the ${plan.label} plan. It resets at midnight UTC${plan.id === "PRO" ? "" : ", or upgrade for more"}.`
        : `That needs ${units} AI answers and ${plan.dailyAiActions - used} are left today on the ${plan.label} plan.`,
      { limit: plan.dailyAiActions, used, plan: plan.id, resetAt: nextResetAt().toISOString() },
    );
  }
  return plan;
}

export async function recordUsage(
  userId: string,
  kind: UsageKind,
  usage: {
    units?: number;
    model?: string | null;
    inputTokens?: number;
    outputTokens?: number;
  } = {},
): Promise<void> {
  const inputTokens = Math.max(0, Math.round(usage.inputTokens ?? 0));
  const outputTokens = Math.max(0, Math.round(usage.outputTokens ?? 0));
  await prisma.usageEvent.create({
    data: {
      userId,
      kind,
      units: usage.units ?? 1,
      model: usage.model ?? null,
      inputTokens,
      outputTokens,
      costUsd: estimateCostUsd(usage.model, inputTokens, outputTokens),
    },
  });
}

export async function assertDocumentAllowance(user: Metered, sizeBytes: number): Promise<Plan> {
  const plan = planFor(user);
  if (sizeBytes > plan.maxUploadMb * 1024 * 1024) {
    throw new PlanLimitError(
      `Files can be up to ${plan.maxUploadMb} MB on the ${plan.label} plan.`,
      {
        plan: plan.id,
        limit: plan.maxUploadMb,
      },
    );
  }
  const count = await prisma.document.count({ where: { userId: user.id } });
  if (count >= plan.maxDocuments) {
    throw new PlanLimitError(
      `The ${plan.label} plan holds ${plan.maxDocuments} documents. Delete one${plan.id === "PRO" ? "" : " or upgrade"} to add more.`,
      { plan: plan.id, limit: plan.maxDocuments },
    );
  }
  return plan;
}

export async function assertQuestionSetAllowance(
  user: Metered,
  questionCount: number,
): Promise<Plan> {
  const plan = planFor(user);
  if (questionCount > plan.maxQuestionsPerSet) {
    throw new PlanLimitError(
      `Question sets can have up to ${plan.maxQuestionsPerSet} questions on the ${plan.label} plan (this one has ${questionCount}).`,
      { plan: plan.id, limit: plan.maxQuestionsPerSet },
    );
  }
  const count = await prisma.questionSet.count({ where: { userId: user.id } });
  if (count >= plan.maxQuestionSets) {
    throw new PlanLimitError(
      `The ${plan.label} plan holds ${plan.maxQuestionSets} question sets.`,
      {
        plan: plan.id,
        limit: plan.maxQuestionSets,
      },
    );
  }
  return plan;
}

export type UsageSummary = {
  plan: Plan;
  aiActionsToday: number;
  resetAt: string;
  documents: number;
  questionSets: number;
  storageBytes: number;
  month: { aiActions: number; inputTokens: number; outputTokens: number; costUsd: number };
  byModel: { model: string; inputTokens: number; outputTokens: number; costUsd: number }[];
  recent: {
    kind: string;
    units: number;
    model: string | null;
    inputTokens: number;
    outputTokens: number;
    createdAt: string;
  }[];
};

export async function usageSummary(user: Metered): Promise<UsageSummary> {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [today, documents, questionSets, storage, month, byModel, recent] = await Promise.all([
    aiActionsToday(user.id),
    prisma.document.count({ where: { userId: user.id } }),
    prisma.questionSet.count({ where: { userId: user.id } }),
    prisma.document.aggregate({ where: { userId: user.id }, _sum: { sizeBytes: true } }),
    prisma.usageEvent.aggregate({
      where: { userId: user.id, createdAt: { gte: monthStart } },
      _sum: { units: true, inputTokens: true, outputTokens: true, costUsd: true },
    }),
    prisma.usageEvent.groupBy({
      by: ["model"],
      where: { userId: user.id, createdAt: { gte: monthStart }, model: { not: null } },
      _sum: { inputTokens: true, outputTokens: true, costUsd: true },
    }),
    prisma.usageEvent.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        kind: true,
        units: true,
        model: true,
        inputTokens: true,
        outputTokens: true,
        createdAt: true,
      },
    }),
  ]);
  return {
    plan: planFor(user),
    aiActionsToday: today,
    resetAt: nextResetAt(now).toISOString(),
    documents,
    questionSets,
    storageBytes: storage._sum.sizeBytes ?? 0,
    month: {
      aiActions: month._sum.units ?? 0,
      inputTokens: month._sum.inputTokens ?? 0,
      outputTokens: month._sum.outputTokens ?? 0,
      costUsd: month._sum.costUsd ?? 0,
    },
    byModel: byModel
      .map((m) => ({
        model: m.model ?? "",
        inputTokens: m._sum.inputTokens ?? 0,
        outputTokens: m._sum.outputTokens ?? 0,
        costUsd: m._sum.costUsd ?? 0,
      }))
      .sort((a, b) => b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens)),
    recent: recent.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  };
}
