// GET /api/account/export — download everything stored for this account as JSON.

import { exportUserData } from "@/lib/auth/accounts";
import { requireUser } from "@/lib/auth/current";
import { rateLimit } from "@/lib/auth/rate-limit";
import { withErrorHandling } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`export:${user.id}`, 10, 60 * 60_000);
  const data = await exportUserData(user.id);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="margidoc-export-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
