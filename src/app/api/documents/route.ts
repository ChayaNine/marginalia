// GET  /api/documents — the signed-in user's documents (newest first)
// POST /api/documents — add a source, either
//   multipart/form-data with a "file" field, or
//   multipart/form-data / JSON with "text" (and an optional "title"): pasted text.
//   201 with the new document; 200 when the same content was already added and
//   has been re-processed with the current pipeline instead.

import { z } from "zod";
import { getProvider } from "@/lib/ai";
import { requireUser } from "@/lib/auth/current";
import { prisma } from "@/lib/db";
import { documentWithCountInclude, toDocumentDTO } from "@/lib/dto";
import { ValidationError } from "@/lib/errors";
import { json, withErrorHandling } from "@/lib/http";
import { ingestDocument } from "@/lib/rag/ingest";
import { CHARS_PER_TOKEN } from "@/lib/rag/tokens";
import { assertDocumentAllowance, recordUsage } from "@/lib/usage";

export const dynamic = "force-dynamic";

const MAX_PASTE_CHARS = 500_000;

const pasteSchema = z.object({
  text: z
    .string()
    .trim()
    .min(20, "Paste at least a sentence or two")
    .max(MAX_PASTE_CHARS, "That text is too long — upload it as a file instead"),
  title: z.string().trim().max(120).optional(),
});

/** "My notes: Q3!" → "my-notes-q3.md" */
function pastedFilename(title: string | undefined, text: string): string {
  const base = (title || text.split("\n").find((l) => l.trim()) || "Pasted text")
    .replace(/^#+\s*/, "")
    .slice(0, 80);
  const slug = base
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "pasted-text"}.md`;
}

export const GET = withErrorHandling(async (request) => {
  const user = await requireUser(request);
  const rows = await prisma.document.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: documentWithCountInclude,
  });
  return json({ documents: rows.map(toDocumentDTO) });
});

export const POST = withErrorHandling(async (request) => {
  const user = await requireUser(request);

  let filename: string;
  let mimeType: string;
  let bytes: Uint8Array;

  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const body = pasteSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ValidationError(body.error.issues[0]?.message ?? "Invalid text");
    ({ filename, mimeType, bytes } = fromPaste(body.data));
  } else {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ValidationError("Expected multipart/form-data with a 'file' field");
    }
    const file = form.get("file");
    const text = form.get("text");
    if (file instanceof File) {
      if (!file.name) throw new ValidationError("Uploaded file has no name");
      filename = file.name;
      mimeType = file.type;
      bytes = new Uint8Array(await file.arrayBuffer());
    } else if (typeof text === "string") {
      const title = form.get("title");
      const body = pasteSchema.safeParse({
        text,
        title: typeof title === "string" ? title : undefined,
      });
      if (!body.success) throw new ValidationError(body.error.issues[0]?.message ?? "Invalid text");
      ({ filename, mimeType, bytes } = fromPaste(body.data));
    } else {
      throw new ValidationError("Missing 'file' field");
    }
  }

  const plan = await assertDocumentAllowance(user, bytes.byteLength);
  const provider = getProvider();
  const result = await ingestDocument({
    userId: user.id,
    maxMb: plan.maxUploadMb,
    filename,
    mimeType,
    bytes,
    provider,
  });
  // Embedding costs money with a real provider but doesn't use up AI answers.
  await recordUsage(user.id, "upload", {
    units: 0,
    model: provider.name === "mock" ? null : provider.embeddingModel,
    inputTokens: Math.ceil(result.charCount / CHARS_PER_TOKEN),
  });

  return json({ document: result }, { status: result.reprocessed ? 200 : 201 });
});

function fromPaste(data: z.infer<typeof pasteSchema>) {
  const heading = data.title ? `# ${data.title}\n\n` : "";
  return {
    filename: pastedFilename(data.title, data.text),
    mimeType: "text/markdown",
    bytes: new TextEncoder().encode(heading + data.text),
  };
}
