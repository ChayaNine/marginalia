// POST /api/samples — add the sample security policy and questionnaire to your
// own workspace (for trying things out on an empty account).

import { getProvider } from "@/lib/ai";
import { SAMPLE_SET_NAME, seedSampleWorkspace } from "@/lib/auth/accounts";
import { requireUser } from "@/lib/auth/current";
import { prisma } from "@/lib/db";
import { ConflictError } from "@/lib/errors";
import { json, withErrorHandling } from "@/lib/http";
import { assertDocumentAllowance, assertQuestionSetAllowance } from "@/lib/usage";

export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  const existing = await prisma.questionSet.findFirst({
    where: { userId: user.id, name: SAMPLE_SET_NAME },
    select: { id: true },
  });
  if (existing) throw new ConflictError("The sample documents are already in your workspace.");
  await assertDocumentAllowance(user, 0);
  await assertQuestionSetAllowance(user, 17);
  await seedSampleWorkspace(user.id, getProvider());
  return json({ ok: true }, { status: 201 });
});
