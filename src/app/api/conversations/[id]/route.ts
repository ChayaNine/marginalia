// GET    /api/conversations/:id — a chat with all its messages
// PATCH  /api/conversations/:id — rename { title }
// DELETE /api/conversations/:id

import { z } from "zod";
import { requireUser } from "@/lib/auth/current";
import { deleteConversation, getConversation, renameConversation } from "@/lib/chat/service";
import { json, parseJsonBody, withErrorHandling, type RouteContext } from "@/lib/http";

export const dynamic = "force-dynamic";

type Context = RouteContext<{ id: string }>;

export const GET = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  return json({ conversation: await getConversation(user.id, id) });
});

const patchSchema = z.object({ title: z.string().trim().min(1, "Title is required").max(120) });

export const PATCH = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  const body = await parseJsonBody(request, patchSchema);
  return json({ conversation: await renameConversation(user.id, id, body.title) });
});

export const DELETE = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  await deleteConversation(user.id, id);
  return new Response(null, { status: 204 });
});
