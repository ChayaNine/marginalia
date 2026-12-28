"use client";

// The message box: Enter to send, Shift+Enter for a new line, Esc to stop.
// IME-safe (Enter while composing Thai/Japanese/Chinese text doesn't send).

import { ArrowUp, Library, Paperclip, Square } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { MAX_QUESTION_CHARS } from "@/lib/limits";
import { SUPPORTED_EXTENSIONS } from "@/lib/file-kinds";
import { cn } from "../ui";

export type ComposerHandle = { focus: () => void; setText: (text: string) => void };

export const Composer = forwardRef<
  ComposerHandle,
  {
    busy: boolean;
    disabled?: boolean;
    placeholder: string;
    scopeLabel: string;
    onSend: (text: string) => void;
    onStop: () => void;
    onFiles: (files: File[]) => void;
    onOpenSources: () => void;
  }
>(function Composer(
  { busy, disabled, placeholder, scopeLabel, onSend, onStop, onFiles, onOpenSources },
  ref,
) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    setText: (t: string) => {
      setText(t);
      requestAnimationFrame(() => area.current?.focus());
    },
  }));

  // Grow with the text, up to ~10 lines.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  const trimmed = text.trim();
  const tooLong = text.length > MAX_QUESTION_CHARS;
  const canSend = !busy && !disabled && trimmed.length > 0 && !tooLong;

  function submit() {
    if (!canSend) return;
    onSend(trimmed);
    setText("");
  }

  return (
    <div className="rounded-3xl border border-line-strong bg-surface p-2 shadow-float focus-within:border-brand/40 focus-within:ring-4 focus-within:ring-brand/10">
      <label htmlFor="chat-input" className="sr-only">
        Message
      </label>
      <textarea
        id="chat-input"
        ref={area}
        rows={1}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape" && busy) {
            e.preventDefault();
            onStop();
          }
        }}
        placeholder={placeholder}
        className="quiet-scroll block max-h-60 w-full resize-none bg-transparent px-3 pt-2 pb-1 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-faint disabled:opacity-50"
      />
      <div className="flex items-center justify-between gap-2 px-1 pt-1">
        <div className="flex min-w-0 items-center gap-1">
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-muted hover:text-ink"
            aria-label="Add files as sources"
            title="Add files as sources"
          >
            <Paperclip className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium text-ink-muted transition hover:bg-muted hover:text-ink"
            title="Choose which sources to search"
          >
            <Library aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="truncate">{scopeLabel}</span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          {text.length > MAX_QUESTION_CHARS * 0.8 && (
            <span
              className={cn("text-[12px] tabular-nums", tooLong ? "text-bad" : "text-ink-faint")}
            >
              {text.length}/{MAX_QUESTION_CHARS}
            </span>
          )}
          {busy ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-ink text-white transition hover:bg-ink/85"
              aria-label="Stop generating"
              title="Stop (Esc)"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand-gradient text-white shadow-brand transition hover:brightness-110 disabled:bg-none disabled:bg-line disabled:text-ink-faint disabled:shadow-none"
              aria-label="Send message"
              title="Send (Enter)"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
