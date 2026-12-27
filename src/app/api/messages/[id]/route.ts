// PATCH /api/messages/:id — rate an answer { feedback: 1 | -1 | 0 }

import { z } from "zod";
import { requireUser } from "@/lib/auth/current";
import { setFeedback } from "@/lib/chat/service";
import { json, parseJsonBody, withErrorHandling, type RouteContext } from "@/lib/http";

export const dynamic = "force-dynamic";

type Context = RouteContext<{ id: string }>;

const bodySchema = z.object({ feedback: z.union([z.literal(1), z.literal(-1), z.literal(0)]) });

export const PATCH = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  const body = await parseJsonBody(request, bodySchema);
  await setFeedback(user.id, id, body.feedback);
  return json({ ok: true });
});
