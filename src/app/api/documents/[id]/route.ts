// GET    /api/documents/:id — one of the user's documents, with its summary and passages
// PATCH  /api/documents/:id — rename it { title }
// DELETE /api/documents/:id — remove it (passages, stored file and citations cascade)

import { z } from "zod";
import { requireUser } from "@/lib/auth/current";
import { prisma } from "@/lib/db";
import {
  documentWithCountInclude,
  toDocumentDetailDTO,
  toDocumentDTO,
  type ChunkDTO,
} from "@/lib/dto";
import { NotFoundError } from "@/lib/errors";
import { json, parseJsonBody, withErrorHandling, type RouteContext } from "@/lib/http";

export const dynamic = "force-dynamic";

type Context = RouteContext<{ id: string }>;

export const GET = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  const row = await prisma.document.findFirst({
    where: { id, userId: user.id },
    include: {
      ...documentWithCountInclude,
      chunks: {
        orderBy: { index: "asc" },
        select: {
          id: true,
          index: true,
          content: true,
          heading: true,
          pageStart: true,
          pageEnd: true,
          tokenCount: true,
        },
      },
    },
  });
  if (!row) throw new NotFoundError("Document");

  const chunks: ChunkDTO[] = row.chunks;
  return json({ document: toDocumentDetailDTO(row), chunks });
});

const patchSchema = z.object({ title: z.string().trim().min(1, "Title is required").max(200) });

export const PATCH = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  const body = await parseJsonBody(request, patchSchema);
  const existing = await prisma.document.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError("Document");
  const row = await prisma.document.update({
    where: { id },
    data: { title: body.title },
    include: documentWithCountInclude,
  });
  return json({ document: toDocumentDTO(row) });
});

export const DELETE = withErrorHandling<Context>(async (request, { params }) => {
  const user = await requireUser(request);
  const { id } = await params;
  const existing = await prisma.document.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError("Document");
  await prisma.document.delete({ where: { id } });
  return new Response(null, { status: 204 });
});
