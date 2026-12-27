// GET    /api/auth/me — the signed-in user (or { user: null })
// PATCH  /api/auth/me { name } — update the profile
// DELETE /api/auth/me { password } — delete the account and everything in it

import { z } from "zod";
import { deleteAccount, nameSchema } from "@/lib/auth/accounts";
import { getRequestUser, requireMember, requireUser } from "@/lib/auth/current";
import { verifyPassword } from "@/lib/auth/password";
import { publicUser, signedOut } from "@/lib/auth/respond";
import { sessionUserSelect } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { json, parseJsonBody, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling(async (request) => {
  const user = await getRequestUser(request);
  return json({ user: user ? publicUser(user) : null });
});

export const PATCH = withErrorHandling(async (request) => {
  const user = await requireMember(request, "edit your profile");
  const body = await parseJsonBody(request, z.object({ name: nameSchema }));
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { name: body.name },
    select: sessionUserSelect,
  });
  return json({ user: publicUser(updated) });
});

export const DELETE = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  if (!user.isGuest) {
    const body = await parseJsonBody(
      request,
      z.object({ password: z.string().min(1, "Enter your password") }),
    );
    const row = await prisma.user.findUnique({
      where: { id: user.id },
      select: { passwordHash: true },
    });
    if (!row || !(await verifyPassword(body.password, row.passwordHash))) {
      throw new ValidationError("Your password is incorrect.");
    }
  }
  await deleteAccount(user.id);
  return signedOut({ ok: true, deleted: true });
});
