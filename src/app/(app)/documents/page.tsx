// Library: the user's documents. Reads straight from Prisma for the first
// render; upload, paste and delete are client components that call the API and
// then router.refresh().

import { FileText, MessageSquare } from "lucide-react";
import type { Metadata } from "next";
import { DocumentTable } from "@/components/DocumentTable";
import { PasteTextForm } from "@/components/PasteTextForm";
import { UploadForm } from "@/components/UploadForm";
import { AppPage, EmptyState, LinkButton, Notice, PageHero, SectionHeader } from "@/components/ui";
import { getProvider } from "@/lib/ai";
import { requirePageUser } from "@/lib/auth/current";
import { prisma } from "@/lib/db";
import { documentWithCountInclude, toDocumentDTO } from "@/lib/dto";
import { getEnv } from "@/lib/env";
import { formatBytes, pluralize } from "@/lib/format";
import { planFor } from "@/lib/plans";

export const metadata: Metadata = { title: "Library" };
export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await requirePageUser("/documents");
  const provider = getProvider();
  const plan = planFor(user);
  const maxMb = Math.min(plan.maxUploadMb, getEnv().MAX_UPLOAD_MB);

  const rows = await prisma.document.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: documentWithCountInclude,
  });
  const documents = rows.map(toDocumentDTO);
  const storage = documents.reduce((sum, d) => sum + d.sizeBytes, 0);
  const passages = documents.reduce((sum, d) => sum + d.chunkCount, 0);

  const ready = documents.filter((d) => d.status === "READY");
  const stale = ready.filter((d) => d.embeddingModel !== provider.embeddingModel);
  const outdated = ready.filter((d) => d.outdated && d.embeddingModel === provider.embeddingModel);

  return (
    <AppPage className="pt-2">
      <PageHero
        title="Your library"
        description="Everything Margidoc answers from. Add PDFs, Word files, Markdown, text or pasted notes — then chat with them, or draft a questionnaire from them."
      />

      <section id="upload" className="mx-auto max-w-2xl">
        <UploadForm maxUploadMb={maxMb} />
        <div className="mt-4">
          <PasteTextForm />
        </div>
      </section>

      <section className="mt-16">
        <SectionHeader
          title="Documents"
          description={`${pluralize(documents.length, "document")} of ${plan.maxDocuments} · ${pluralize(passages, "passage")} · ${formatBytes(storage)} · files up to ${maxMb} MB on ${plan.label}`}
          actions={
            documents.length > 0 ? (
              <LinkButton href="/chat" variant="dark" size="sm">
                <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" /> Chat with your library
              </LinkButton>
            ) : undefined
          }
        />

        {(stale.length > 0 || outdated.length > 0) && (
          <Notice tone="warn" className="mb-4">
            {stale.length > 0 &&
              `${stale.length === 1 ? "1 document was" : `${stale.length} documents were`} embedded with a different model than the one running now, so they will not be searched. `}
            {outdated.length > 0 &&
              `${outdated.length === 1 ? "1 document was" : `${outdated.length} documents were`} processed by an older version of the app (no pages, sections or overview). `}
            Use “Re-process” on each one below{" "}
            {[...stale, ...outdated].some((d) => !d.hasFile) &&
              "— or upload the same file again where there is no button"}
            .
          </Notice>
        )}

        {documents.length === 0 ? (
          <EmptyState
            title="No documents yet"
            icon={<FileText aria-hidden="true" className="h-8 w-8" strokeWidth={1.4} />}
          >
            Drop a file above or paste some text. A policy, a handbook, a paper, meeting notes —
            anything you want answers from.
          </EmptyState>
        ) : (
          <DocumentTable documents={documents} activeEmbeddingModel={provider.embeddingModel} />
        )}
      </section>
    </AppPage>
  );
}
