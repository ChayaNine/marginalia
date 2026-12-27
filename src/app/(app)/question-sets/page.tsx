import { ArrowRight, ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ProgressBar } from "@/components/ProgressBar";
import { QuestionSetForm } from "@/components/QuestionSetForm";
import { AppPage, EmptyState, PageHero, SectionHeader } from "@/components/ui";
import { requirePageUser } from "@/lib/auth/current";
import { planFor } from "@/lib/plans";
import { prisma } from "@/lib/db";
import { toQuestionSetSummaryDTO } from "@/lib/dto";
import { formatRelative, pluralize } from "@/lib/format";

export const metadata: Metadata = { title: "Questionnaires" };
export const dynamic = "force-dynamic";

export default async function QuestionSetsPage() {
  const user = await requirePageUser("/question-sets");
  const plan = planFor(user);
  const rows = await prisma.questionSet.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { questions: { select: { answer: { select: { status: true } } } } },
  });
  const sets = rows.map(toQuestionSetSummaryDTO);

  return (
    <AppPage className="pt-2">
      <PageHero
        title="Questionnaires"
        description="Import a security questionnaire, RFP or FAQ as CSV. Every question gets a cited draft from your library; you review, edit, approve and export."
      />

      <section id="new" className="mx-auto max-w-2xl">
        <QuestionSetForm />
      </section>

      <section className="mt-20">
        <SectionHeader
          title="Your questionnaires"
          description={`${pluralize(sets.length, "set")} of ${plan.maxQuestionSets} on the ${plan.label} plan · up to ${plan.maxQuestionsPerSet} questions each`}
        />
        {sets.length === 0 ? (
          <EmptyState
            title="No questionnaires yet"
            icon={<ListChecks aria-hidden="true" className="h-8 w-8" strokeWidth={1.4} />}
          >
            Create one above — or use the sample to try it.
          </EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {sets.map((set) => (
              <li key={set.id}>
                <Link
                  href={`/question-sets/${set.id}`}
                  className="group block h-full rounded-2xl border border-line bg-surface p-6 transition hover:border-line-strong hover:shadow-soft"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-[17px] font-bold tracking-[-0.01em] text-ink">
                        {set.name}
                      </h3>
                      <p className="mt-1 text-[13px] text-ink-muted">
                        {pluralize(set.stats.total, "question")} · created{" "}
                        {formatRelative(set.createdAt)}
                      </p>
                    </div>
                    <ArrowRight
                      aria-hidden="true"
                      className="mt-1 h-4 w-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                    />
                  </div>
                  <ProgressBar stats={set.stats} className="mt-5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppPage>
  );
}
