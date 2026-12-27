"use client";

// Right panel: which documents the chat searches (tick to narrow it down), add
// new sources, and read a cited passage in full.

import { AlertCircle, ArrowLeft, ExternalLink, FileText, Loader2, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import type { ChatCitation, ChatSource } from "@/lib/chat/types";
import type { DocumentDTO } from "@/lib/dto";
import { SUPPORTED_EXTENSIONS } from "@/lib/file-kinds";
import { pluralize } from "@/lib/format";
import { fileHref, formatPages, passageHref } from "@/lib/locate";
import { PasteTextForm } from "../PasteTextForm";
import { cn } from "../ui";

export type Upload = { id: string; name: string; state: "uploading" | "error"; error?: string };
export type Focus = { source: ChatSource; citation?: ChatCitation };

/** The passage with the quoted sentence highlighted. */
function highlight(content: string, quote?: string): ReactNode {
  if (!quote) return content;
  const q = quote.replace(/…$/, "").trim();
  const at = content.toLowerCase().indexOf(q.toLowerCase());
  if (q.length < 8 || at < 0) return content;
  return (
    <>
      {content.slice(0, at)}
      <mark className="rounded bg-brand-soft px-0.5 text-ink ring-1 ring-brand/20">
        {content.slice(at, at + q.length)}
      </mark>
      {content.slice(at + q.length)}
    </>
  );
}

export function SourcesPanel({
  documents,
  selected,
  onToggle,
  onSelectAll,
  uploads,
  onFiles,
  onPasted,
  focus,
  onCloseFocus,
  onClose,
}: {
  documents: DocumentDTO[];
  /** null = all documents. */
  selected: Set<string> | null;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  uploads: Upload[];
  onFiles: (files: File[]) => void;
  onPasted: (doc: { id: string }) => void;
  focus: Focus | null;
  onCloseFocus: () => void;
  onClose: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const ready = documents.filter((d) => d.status === "READY");
  const isOn = (id: string) => selected === null || selected.has(id);

  if (focus) {
    const { source, citation } = focus;
    const pages = formatPages(source.pageStart, source.pageEnd);
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <button
            type="button"
            onClick={onCloseFocus}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-ink-muted hover:bg-muted hover:text-ink"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Sources
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-lg p-1.5 text-ink-faint hover:bg-muted hover:text-ink lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto p-4" data-testid="passage-view">
          <p className="text-[11px] font-semibold tracking-wide text-brand uppercase">
            Source {source.index}
          </p>
          <h3 className="mt-1 text-[15px] font-bold text-ink">{source.documentTitle}</h3>
          <p className="mt-0.5 text-[12px] text-ink-faint">
            {[source.heading, pages, `passage ${source.chunkIndex + 1}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {citation && !citation.verified && (
            <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-warn-soft px-3 py-2 text-[12px] text-warn">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> The
              answer’s wording isn’t clearly in this passage. Read it before relying on that
              sentence.
            </p>
          )}
          <div className="mt-4 rounded-xl bg-muted/70 p-4 text-[14px] leading-relaxed whitespace-pre-wrap text-ink/90 ring-1 ring-inset ring-line">
            {highlight(source.content, citation?.quote)}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {source.pageStart && (
              <a
                href={fileHref(source.documentId, source.pageStart)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-semibold text-white hover:bg-ink/85"
              >
                Open original at {pages} <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
              </a>
            )}
            <Link
              href={passageHref(source.documentId, source.chunkIndex)}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-ink ring-1 ring-inset ring-line-strong hover:bg-muted"
            >
              See it in the document
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-ink">Sources</h2>
          <p className="text-[12px] text-ink-faint">
            {selected === null
              ? `Searching all ${ready.length}`
              : `Searching ${selected.size} of ${ready.length}`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={SUPPORTED_EXTENSIONS.join(",")}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length) onFiles(files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-ink/85"
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" /> Add
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-lg p-1.5 text-ink-faint hover:bg-muted hover:text-ink lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto p-2">
        {ready.length > 1 && (
          <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-[13px] font-semibold text-ink-muted hover:bg-muted">
            <input
              type="checkbox"
              checked={selected === null}
              onChange={onSelectAll}
              className="h-4 w-4 accent-[#6d4aff]"
            />
            Select all sources
          </label>
        )}
        <ul className="space-y-0.5">
          {uploads.map((u) => (
            <li key={u.id} className="flex items-start gap-3 rounded-lg px-2 py-2">
              {u.state === "uploading" ? (
                <Loader2
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-brand"
                />
              ) : (
                <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-bad" />
              )}
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-ink">{u.name}</p>
                <p
                  className={cn("text-[12px]", u.state === "error" ? "text-bad" : "text-ink-faint")}
                >
                  {u.state === "uploading" ? "Reading and indexing…" : u.error}
                </p>
              </div>
            </li>
          ))}
          {documents.map((d) => {
            const disabled = d.status !== "READY";
            return (
              <li key={d.id}>
                <label
                  className={cn(
                    "flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted",
                    disabled ? "cursor-default opacity-70" : "cursor-pointer",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={!disabled && isOn(d.id)}
                    disabled={disabled}
                    onChange={() => onToggle(d.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#6d4aff]"
                    aria-label={`Search ${d.title}`}
                  />
                  <FileText aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" />
                  <span className="min-w-0">
                    <span
                      className="block truncate text-[13px] font-medium text-ink"
                      title={d.title}
                    >
                      {d.title}
                    </span>
                    <span
                      className={cn(
                        "block text-[12px]",
                        d.status === "FAILED" ? "text-bad" : "text-ink-faint",
                      )}
                    >
                      {d.status === "FAILED"
                        ? `Couldn't read: ${d.error ?? "unknown error"}`
                        : d.status === "PROCESSING"
                          ? "Processing…"
                          : [
                              d.pageCount ? pluralize(d.pageCount, "page") : null,
                              pluralize(d.chunkCount, "passage"),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        {documents.length === 0 && uploads.length === 0 && (
          <p className="px-3 py-6 text-center text-[13px] text-ink-muted">
            No sources yet. Add a file or paste text to start.
          </p>
        )}
        <div className="mt-3 border-t border-line px-2 pt-3">
          <PasteTextForm compact onAdded={onPasted} />
        </div>
      </div>
      <div className="border-t border-line px-4 py-2.5 text-[12px] text-ink-faint">
        <Link href="/documents" className="font-medium text-ink-muted hover:text-ink">
          Manage library →
        </Link>
      </div>
    </div>
  );
}
