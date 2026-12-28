"use client";

// "Paste text" as a source: notes, an email, a web page's text. Saved as a
// Markdown document and indexed like any upload.

import { ClipboardPaste } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson, messageOf } from "@/lib/api-client";
import { Button, ErrorBox, Notice } from "./ui";

type Created = { document: { id: string; title: string; chunkCount: number } };

export function PasteTextForm({
  onAdded,
  compact = false,
}: {
  onAdded?: (doc: Created["document"]) => void;
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const { document } = await postJson<Created>("/api/documents", {
        title: title.trim() || undefined,
        text,
      });
      setDone(
        `Added “${document.title}” (${document.chunkCount} passage${document.chunkCount === 1 ? "" : "s"}).`,
      );
      setTitle("");
      setText("");
      setOpen(false);
      onAdded?.(document);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className={compact ? "" : "text-center"}>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setDone(null);
          }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
        >
          <ClipboardPaste aria-hidden="true" className="h-4 w-4" />{" "}
          {compact ? "Paste text as a source" : "Paste text instead"}
        </button>
        {done && (
          <Notice tone="ok" className="mt-3 text-left">
            {done}
          </Notice>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <label className="block text-xs font-semibold text-ink-muted" htmlFor="paste-title">
        Title (optional)
      </label>
      <input
        id="paste-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={120}
        placeholder="e.g. Meeting notes, 3 March"
        className="mt-1 w-full rounded-xl border border-line-strong px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      />
      <label className="mt-3 block text-xs font-semibold text-ink-muted" htmlFor="paste-text">
        Text
      </label>
      <textarea
        id="paste-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={compact ? 6 : 8}
        placeholder="Paste anything you want answers from…"
        className="mt-1 w-full resize-y rounded-xl border border-line-strong px-3 py-2 text-sm leading-relaxed outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      />
      {error && <ErrorBox className="mt-3">{error}</ErrorBox>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-xs text-ink-faint">{text.length.toLocaleString()} characters</span>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={save}
            loading={busy}
            disabled={text.trim().length < 20}
          >
            Add source
          </Button>
        </div>
      </div>
    </div>
  );
}
