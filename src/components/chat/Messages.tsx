"use client";

// One user message or one assistant answer, with its citations, actions and
// follow-up suggestions.

import {
  AlertTriangle,
  Check,
  Copy,
  CornerDownRight,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ChatCitation, ChatMessage, ChatSource } from "@/lib/chat/types";
import { formatPages, lastHeading } from "@/lib/locate";
import { cn } from "../ui";
import { Markdown } from "./Markdown";

export function UserMessage({ content }: { content: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-muted px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-ink ring-1 ring-inset ring-line">
        {content}
      </div>
    </div>
  );
}

export function AssistantAvatar({ busy = false }: { busy?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-[15px] font-extrabold text-white shadow-brand",
        busy && "animate-pulse",
      )}
    >
      §
    </div>
  );
}

function CiteChip({
  n,
  source,
  citation,
  onOpen,
}: {
  n: number;
  source?: ChatSource;
  citation?: ChatCitation;
  onOpen: (n: number) => void;
}) {
  if (!source) return <span className="cite-marker opacity-50">{n}</span>;
  const pages = formatPages(source.pageStart, source.pageEnd);
  const preview = citation?.quote ?? source.content.slice(0, 220);
  return (
    <span className="group relative inline-block">
      <button
        type="button"
        onClick={() => onOpen(n)}
        className={cn(
          "cite-marker cursor-pointer transition hover:bg-brand hover:text-white",
          citation && !citation.verified && "ring-1 ring-warn/40",
        )}
        aria-label={`Source ${n}: ${source.documentTitle}${pages ? `, ${pages}` : ""}`}
      >
        {n}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-30 mb-2 w-72 -translate-x-1/2 rounded-xl border border-line bg-surface p-3 text-left text-[13px] leading-snug text-ink opacity-0 shadow-float transition group-hover:visible group-hover:opacity-100"
      >
        <span className="block font-semibold">{source.documentTitle}</span>
        <span className="mt-0.5 block text-[11px] text-ink-faint">
          {[lastHeading(source.heading), pages].filter(Boolean).join(" · ") ||
            `Passage ${source.chunkIndex + 1}`}
        </span>
        <span className="mt-1.5 line-clamp-4 block text-ink-muted">“{preview}”</span>
      </span>
    </span>
  );
}

export type AssistantView = {
  id: string;
  content: string;
  sources: ChatSource[];
  citations: ChatCitation[];
  followUps: string[];
  feedback: ChatMessage["feedback"];
  stopped: boolean;
  mode: ChatMessage["mode"];
  model: string | null;
  notice?: string | null;
};

export function AssistantMessage({
  message,
  streaming = false,
  phase,
  isLast,
  onOpenSource,
  onRegenerate,
  onFeedback,
  onFollowUp,
}: {
  message: AssistantView;
  streaming?: boolean;
  phase?: "searching" | "writing";
  isLast: boolean;
  onOpenSource: (n: number) => void;
  onRegenerate?: () => void;
  onFeedback?: (value: -1 | 0 | 1) => void;
  onFollowUp?: (q: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const citationFor = (n: number) => message.citations.find((c) => c.source === n);
  const renderCite = (n: number, key: string): ReactNode => (
    <CiteChip
      key={key}
      n={n}
      source={message.sources[n - 1]}
      citation={citationFor(n)}
      onOpen={onOpenSource}
    />
  );

  // Cited sources, in order of first citation.
  const cited: number[] = [];
  for (const c of message.citations) if (!cited.includes(c.source)) cited.push(c.source);
  const chips = (streaming ? [] : cited).map((n) => message.sources[n - 1]).filter(Boolean);
  // All from one document: name the section instead of repeating the title.
  const oneDocument = chips.length > 1 && new Set(chips.map((s) => s.documentId)).size === 1;
  const unverified = message.citations.filter((c) => !c.verified).length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  const action =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-faint transition hover:bg-muted hover:text-ink";

  return (
    <div
      className="flex gap-3"
      data-testid="assistant-message"
      data-streaming={streaming ? "true" : undefined}
    >
      <AssistantAvatar busy={streaming} />
      <div className="min-w-0 flex-1 pt-0.5">
        {streaming && phase === "searching" && !message.content ? (
          <p className="flex items-center gap-2 pt-1 text-[15px] text-ink-muted">
            <span className="inline-flex gap-1" aria-hidden="true">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:-0.2s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:-0.1s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand" />
            </span>
            {message.sources.length
              ? `Reading ${message.sources.length} passages…`
              : "Searching your documents…"}
          </p>
        ) : (
          <Markdown source={message.content} renderCite={renderCite} cursor={streaming} />
        )}

        {message.notice && <p className="mt-2 text-[13px] text-ink-faint">{message.notice}</p>}
        {message.stopped && (
          <p className="mt-2 text-[13px] text-ink-faint">Stopped before the answer was finished.</p>
        )}

        {chips.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Sources">
            {chips.map((s) => (
              <button
                key={s.index}
                type="button"
                onClick={() => onOpenSource(s.index)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface py-1 pr-3 pl-1 text-[12px] text-ink-muted transition hover:border-line-strong hover:text-ink"
              >
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-soft px-1 text-[11px] font-semibold text-brand">
                  {s.index}
                </span>
                <span className="truncate font-medium" title={s.documentTitle}>
                  {(oneDocument && lastHeading(s.heading)) || s.documentTitle}
                </span>
                {formatPages(s.pageStart, s.pageEnd) && (
                  <span className="shrink-0 text-ink-faint">
                    {formatPages(s.pageStart, s.pageEnd)}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {!streaming && unverified > 0 && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-warn">
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
            {unverified === 1 ? "One citation" : `${unverified} citations`} may not fully support{" "}
            {unverified === 1 ? "its" : "their"} claim — check the passage.
          </p>
        )}

        {!streaming && (
          <div className="mt-2 flex items-center gap-0.5">
            <button
              type="button"
              onClick={copy}
              className={action}
              aria-label="Copy answer"
              title="Copy"
            >
              {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
            </button>
            {onFeedback && (
              <>
                <button
                  type="button"
                  onClick={() => onFeedback(message.feedback === 1 ? 0 : 1)}
                  className={cn(action, message.feedback === 1 && "text-ok")}
                  aria-label="Good answer"
                  aria-pressed={message.feedback === 1}
                  title="Good answer"
                >
                  <ThumbsUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(message.feedback === -1 ? 0 : -1)}
                  className={cn(action, message.feedback === -1 && "text-bad")}
                  aria-label="Bad answer"
                  aria-pressed={message.feedback === -1}
                  title="Bad answer"
                >
                  <ThumbsDown className="h-4 w-4" />
                </button>
              </>
            )}
            {isLast && onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                className={action}
                aria-label="Regenerate answer"
                title="Regenerate"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            {message.model && (
              <span className="ml-2 hidden text-[11px] text-ink-faint sm:inline">
                {message.model}
              </span>
            )}
          </div>
        )}

        {!streaming && isLast && message.followUps.length > 0 && onFollowUp && (
          <div className="mt-3 flex flex-col items-start gap-1.5">
            {message.followUps.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onFollowUp(q)}
                className="inline-flex max-w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 text-left text-[13px] text-ink-muted transition hover:border-brand/30 hover:bg-brand-soft hover:text-ink"
              >
                <CornerDownRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-brand" />
                <span className="truncate">{q}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
