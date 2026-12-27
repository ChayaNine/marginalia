// POST /api/auth/password { currentPassword, newPassword } — change the password.
// Signs out every other session.

import { z } from "zod";
import { changePassword } from "@/lib/auth/accounts";
import { requireMember, sessionToken } from "@/lib/auth/current";
import { rateLimit } from "@/lib/auth/rate-limit";
import { hashToken } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { json, parseJsonBody, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().max(200),
});

export const POST = withErrorHandling(async (request) => {
  const user = await requireMember(request, "set a password");
  await rateLimit(
    `password:${user.id}`,
    10,
    15 * 60_000,
    "Too many attempts. Wait a few minutes and try again.",
  );
  const body = await parseJsonBody(request, bodySchema);
  await changePassword(user.id, body.currentPassword, body.newPassword);
  const token = sessionToken(request);
  await prisma.session.deleteMany({
    where: { userId: user.id, ...(token ? { tokenHash: { not: hashToken(token) } } : {}) },
  });
  return json({ ok: true });
});
