// POST /api/documents/:id/reprocess — run the current pipeline (and embedding
// model) over the stored original file. Replaces the document's passages.

import { getProvider } from "@/lib/ai";
import { requireUser } from "@/lib/auth/current";
import { json, withErrorHandling, type RouteContext } from "@/lib/http";
import { reprocessDocument } from "@/lib/rag/ingest";

export const dynamic = "force-dynamic";

type Context = RouteContext<{ id: string }>;

export const POST = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  const result = await reprocessDocument(id, getProvider(), user.id);
  return json({ document: result });
});
