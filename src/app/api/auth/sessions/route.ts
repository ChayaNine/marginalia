// GET    /api/auth/sessions — where this account is signed in
// DELETE /api/auth/sessions — sign out everywhere else

import { requireUser, sessionToken } from "@/lib/auth/current";
import { hashToken } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { json, withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  const token = sessionToken(request);
  const current = token ? hashToken(token) : null;
  const rows = await prisma.session.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, tokenHash: true, userAgent: true, createdAt: true, lastSeenAt: true },
  });
  return json({
    sessions: rows.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      current: s.tokenHash === current,
    })),
  });
});

export const DELETE = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  const token = sessionToken(request);
  const { count } = await prisma.session.deleteMany({
    where: { userId: user.id, ...(token ? { tokenHash: { not: hashToken(token) } } : {}) },
  });
  return json({ ok: true, signedOut: count });
});
