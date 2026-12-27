// Offline server-admin operation. No public route invokes this function.
// Unowned pre-account documents stay private until ownership is verified.
import { prisma } from "@/lib/db";

export async function claimLegacyWorkspace(email: string, apply = false) {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, isGuest: true },
  });
  if (!user || user.isGuest) throw new Error("Choose an existing registered account.");
  return prisma.$transaction(async (tx) => {
    const documents = await tx.document.count({ where: { userId: null } });
    const questionSets = await tx.questionSet.count({ where: { userId: null } });
    if (apply) {
      await tx.document.updateMany({ where: { userId: null }, data: { userId: user.id } });
      await tx.questionSet.updateMany({ where: { userId: null }, data: { userId: user.id } });
    }
    return { documents, questionSets, applied: apply };
  });
}
