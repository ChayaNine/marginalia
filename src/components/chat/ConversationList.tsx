"use client";

// Left sidebar: new chat, search, and past chats grouped by date.

import { Check, MessageSquarePlus, MoreHorizontal, Pencil, Search, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ConversationSummary } from "@/lib/chat/types";
import { cn } from "../ui";

function groupLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "Previous 7 days";
  if (diff < 30) return "Previous 30 days";
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function ConversationList({
  conversations,
  activeId,
  onSelect,
  onNew,
  onRename,
  onDelete,
  query,
  onQuery,
  searching,
}: {
  conversations: ConversationSummary[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  query: string;
  onQuery: (q: string) => void;
  searching: boolean;
}) {
  const groups: { label: string; items: ConversationSummary[] }[] = [];
  for (const c of conversations) {
    const label = groupLabel(c.updatedAt);
    const group = groups.find((g) => g.label === label);
    if (group) group.items.push(c);
    else groups.push({ label, items: [c] });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 p-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-ink/85"
        >
          <MessageSquarePlus aria-hidden="true" className="h-4 w-4" /> New chat
        </button>
        <label className="relative block">
          <span className="sr-only">Search chats</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
          />
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search chats"
            className="w-full rounded-xl border border-line bg-surface py-2 pr-8 pl-8 text-sm outline-none placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-ink-faint hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
      </div>
      <nav className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-4" aria-label="Chats">
        {conversations.length === 0 ? (
          <p className="px-3 py-6 text-center text-[13px] text-ink-faint">
            {query
              ? searching
                ? "Searching…"
                : "No chats match."
              : "Your chats will appear here."}
          </p>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="mb-3">
              <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
                {g.label}
              </p>
              <ul>
                {g.items.map((c) => (
                  <ConversationItem
                    key={c.id}
                    conversation={c}
                    active={c.id === activeId}
                    onSelect={() => onSelect(c.id)}
                    onRename={(title) => onRename(c.id, title)}
                    onDelete={() => onDelete(c.id)}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
      </nav>
    </div>
  );
}

function ConversationItem({
  conversation,
  active,
  onSelect,
  onRename,
  onDelete,
}: {
  conversation: ConversationSummary;
  active: boolean;
  onSelect: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(conversation.title);
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => setTitle(conversation.title), [conversation.title]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  if (editing) {
    const save = () => {
      setEditing(false);
      if (title.trim() && title.trim() !== conversation.title) onRename(title.trim());
      else setTitle(conversation.title);
    };
    return (
      <li className="flex items-center gap-1 rounded-lg bg-muted px-2 py-1">
        <input
          autoFocus
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              setTitle(conversation.title);
              setEditing(false);
            }
          }}
          onBlur={save}
          aria-label="Chat title"
          className="min-w-0 flex-1 bg-transparent px-1 py-1 text-sm outline-none"
        />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={save}
          aria-label="Save title"
          className="rounded p-1 text-ink-muted hover:text-ink"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
      </li>
    );
  }

  return (
    <li ref={ref} className="group relative">
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "page" : undefined}
        className={cn(
          "block w-full truncate rounded-lg py-2 pr-8 pl-3 text-left text-sm transition-colors",
          active
            ? "bg-muted font-semibold text-ink"
            : "text-ink-muted hover:bg-muted/70 hover:text-ink",
        )}
        title={conversation.title}
      >
        {conversation.title}
      </button>
      <button
        type="button"
        aria-label={`Options for ${conversation.title}`}
        aria-haspopup="menu"
        aria-expanded={menu}
        onClick={() => setMenu((v) => !v)}
        className={cn(
          "absolute top-1/2 right-1 -translate-y-1/2 rounded-md p-1 text-ink-faint hover:bg-line hover:text-ink",
          menu || active ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100",
        )}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {menu && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 w-40 rounded-xl border border-line bg-surface p-1 shadow-float"
        >
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setMenu(false);
              setEditing(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-ink hover:bg-muted"
          >
            <Pencil aria-hidden="true" className="h-3.5 w-3.5" /> Rename
          </button>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setMenu(false);
              if (window.confirm(`Delete “${conversation.title}”? This can't be undone.`))
                onDelete();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-bad hover:bg-bad-soft"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Delete
          </button>
        </div>
      )}
    </li>
  );
}
