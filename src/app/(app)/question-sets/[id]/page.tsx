import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewWorkbench } from "@/components/ReviewWorkbench";
import { AppPage } from "@/components/ui";
import { getCurrentUser, requirePageUser } from "@/lib/auth/current";
import { prisma } from "@/lib/db";
import { questionSetInclude, toQuestionSetDTO } from "@/lib/dto";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const set = user
    ? await prisma.questionSet.findFirst({ where: { id, userId: user.id }, select: { name: true } })
    : null;
  return { title: set?.name ?? "Questionnaire" };
}

export default async function QuestionSetPage({ params }: Props) {
  const { id } = await params;
  const user = await requirePageUser(`/question-sets/${id}`);
  const row = await prisma.questionSet.findFirst({
    where: { id, userId: user.id },
    include: questionSetInclude,
  });
  if (!row) notFound();

  return (
    <AppPage>
      <ReviewWorkbench initial={toQuestionSetDTO(row)} />
    </AppPage>
  );
}
