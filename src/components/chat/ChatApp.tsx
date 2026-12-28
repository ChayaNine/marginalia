"use client";

// The chat workspace: past chats on the left, the conversation in the middle,
// sources on the right. Answers stream in over server-sent events; the URL
// follows the open chat (/chat/:id) without reloading the page.

import { FileUp, Library, PanelLeft, Sparkles, SquarePen } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { ApiError, api, messageOf, patchJson, postJson } from "@/lib/api-client";
import { streamChat } from "@/lib/chat/client";
import type {
  ChatMessage,
  ChatSource,
  ConversationDetail,
  ConversationSummary,
  UsageSnapshot,
} from "@/lib/chat/types";
import type { DocumentDTO } from "@/lib/dto";
import { broadcastUsage } from "../app/UsagePill";
import { cn } from "../ui";
import { Composer, type ComposerHandle } from "./Composer";
import { ConversationList } from "./ConversationList";
import { AssistantMessage, UserMessage, type AssistantView } from "./Messages";
import { SourcesPanel, type Focus, type Upload } from "./SourcesPanel";

type Streaming = {
  phase: "searching" | "writing";
  draft: string;
  sources: ChatSource[];
  mode: "answer" | "overview";
  notice: string | null;
};

type ChatError = { message: string; code: string; details?: unknown; retry?: boolean };

export type ChatAppProps = {
  initialConversations: ConversationSummary[];
  initialConversation: ConversationDetail | null;
  initialDocuments: DocumentDTO[];
  initialUsage: UsageSnapshot;
  initialSuggestions: string[];
  preselectDocumentId?: string | null;
  isGuest: boolean;
};

const viewOf = (m: ChatMessage): AssistantView => ({
  id: m.id,
  content: m.content,
  sources: m.sources,
  citations: m.citations,
  followUps: m.followUps,
  feedback: m.feedback,
  stopped: m.stopped,
  mode: m.mode,
  model: m.model,
});

let tempCounter = 0;
const tempId = () => `temp-${Date.now()}-${++tempCounter}`;

export function ChatApp(props: ChatAppProps) {
  const [conversations, setConversations] = useState(props.initialConversations);
  const [activeId, setActiveId] = useState<string | null>(props.initialConversation?.id ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>(
    props.initialConversation?.messages ?? [],
  );
  const [documents, setDocuments] = useState(props.initialDocuments);
  const [selected, setSelected] = useState<Set<string> | null>(() => {
    const ids = props.initialConversation?.documentIds;
    if (ids?.length) return new Set(ids);
    if (props.preselectDocumentId) return new Set([props.preselectDocumentId]);
    return null;
  });
  const [streaming, setStreaming] = useState<Streaming | null>(null);
  const [error, setError] = useState<ChatError | null>(null);
  const [usage, setUsage] = useState(props.initialUsage);
  const [suggestions, setSuggestions] = useState(props.initialSuggestions);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false); // mobile drawer
  const [panelOpen, setPanelOpen] = useState(false); // mobile/tablet drawer
  const [panelVisible, setPanelVisible] = useState(true); // desktop
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ConversationSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  const ready = useMemo(() => documents.filter((d) => d.status === "READY"), [documents]);
  const scopeIds = selected ? [...selected].filter((id) => ready.some((d) => d.id === id)) : null;
  const scopeLabel =
    ready.length === 0
      ? "No sources yet"
      : !scopeIds || scopeIds.length === ready.length
        ? `All ${ready.length} source${ready.length === 1 ? "" : "s"}`
        : scopeIds.length === 1
          ? (ready.find((d) => d.id === scopeIds[0])?.title ?? "1 source")
          : `${scopeIds.length} of ${ready.length} sources`;
  const busy = streaming !== null;
  useEffect(() => broadcastUsage(usage), [usage]);
  const outOfAnswers = usage.used >= usage.limit;

  // ---- Scrolling: follow the answer while it streams, unless the reader scrolled up.
  const scrollToBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);
  useEffect(() => {
    if (stickToBottom.current) scrollToBottom();
  }, [messages, streaming?.draft, streaming?.phase, scrollToBottom]);
  useEffect(() => {
    scrollToBottom();
  }, [activeId, scrollToBottom]);

  // ---- Starter questions follow the selected sources (empty chats only).
  const scopeKey = scopeIds?.join(",") ?? "all";
  const docsKey = ready.map((d) => d.id).join(",");
  useEffect(() => {
    if (messages.length > 0 || ready.length === 0) return;
    let cancelled = false;
    const qs = scopeIds?.length ? `?documentIds=${scopeIds.join(",")}` : "";
    api<{ suggestions: string[] }>(`/api/suggestions${qs}`)
      .then((r) => !cancelled && setSuggestions(r.suggestions))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, docsKey, messages.length === 0]);

  // ---- Chat search (titles and message text), debounced.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      api<{ conversations: ConversationSummary[] }>(`/api/conversations?q=${encodeURIComponent(q)}`)
        .then((r) => setSearchResults(r.conversations))
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  // ---- Browser back/forward between chats.
  useEffect(() => {
    const onPop = () => {
      const match = /^\/chat\/([^/?#]+)/.exec(window.location.pathname);
      const id = match ? decodeURIComponent(match[1]) : null;
      if (id !== activeIdRef.current) void openConversation(id, false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Shortcuts: Ctrl/Cmd+Shift+O new chat, "/" focuses the message box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        newChat();
      } else if (
        e.key === "/" &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        composer.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleAuthError(e: unknown): boolean {
    if (e instanceof ApiError && e.status === 401) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      return true;
    }
    return false;
  }

  async function refreshDocuments() {
    try {
      const { documents: docs } = await api<{ documents: DocumentDTO[] }>("/api/documents");
      setDocuments(docs);
      return docs;
    } catch (e) {
      handleAuthError(e);
      return null;
    }
  }

  async function openConversation(id: string | null, push = true) {
    abortRef.current?.abort();
    setStreaming(null);
    setError(null);
    setFocus(null);
    setSidebarOpen(false);
    if (!id) {
      setActiveId(null);
      setMessages([]);
      setSelected(null);
      if (push) window.history.pushState(null, "", "/chat");
      requestAnimationFrame(() => composer.current?.focus());
      return;
    }
    setLoadingConversation(true);
    try {
      const { conversation } = await api<{ conversation: ConversationDetail }>(
        `/api/conversations/${id}`,
      );
      setActiveId(conversation.id);
      setMessages(conversation.messages);
      setSelected(conversation.documentIds?.length ? new Set(conversation.documentIds) : null);
      stickToBottom.current = true;
      if (push) window.history.pushState(null, "", `/chat/${conversation.id}`);
    } catch (e) {
      if (!handleAuthError(e)) setError({ message: messageOf(e), code: "load_failed" });
    } finally {
      setLoadingConversation(false);
    }
  }

  function newChat() {
    void openConversation(null);
  }

  async function send(text: string | null, options: { regenerate?: boolean } = {}) {
    if (busy) return;
    if (ready.length === 0) {
      setError({
        message: "Add a document first — answers come only from your sources.",
        code: "no_sources",
      });
      return;
    }
    setError(null);
    setFocus(null);
    stickToBottom.current = true;

    const controller = new AbortController();
    abortRef.current = controller;
    const optimisticId = tempId();
    const previous = messages;
    if (options.regenerate) {
      // Drop the answer being replaced.
      const lastUser = messages.map((m) => m.role).lastIndexOf("user");
      setMessages(messages.slice(0, lastUser + 1));
    } else if (text) {
      setMessages((m) => [
        ...m,
        {
          id: optimisticId,
          role: "user",
          content: text,
          mode: null,
          model: null,
          citations: [],
          sources: [],
          followUps: [],
          feedback: null,
          stopped: false,
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    setStreaming({ phase: "searching", draft: "", sources: [], mode: "answer", notice: null });

    let conversationId = activeId;
    let draft = "";
    let sources: ChatSource[] = [];
    let mode: "answer" | "overview" = "answer";
    let gotConversation = false;
    let finished = false;

    try {
      for await (const event of streamChat(
        {
          message: options.regenerate ? undefined : (text ?? undefined),
          regenerate: options.regenerate,
          conversationId: activeId ?? undefined,
          documentIds: scopeIds && scopeIds.length < ready.length ? scopeIds : null,
        },
        controller.signal,
      )) {
        switch (event.type) {
          case "conversation": {
            gotConversation = true;
            conversationId = event.conversation.id;
            setMessages((m) => m.map((x) => (x.id === optimisticId ? event.userMessage : x)));
            if (!activeIdRef.current) {
              setActiveId(event.conversation.id);
              window.history.replaceState(null, "", `/chat/${event.conversation.id}`);
            }
            setConversations((list) => [
              event.conversation,
              ...list.filter((c) => c.id !== event.conversation.id),
            ]);
            break;
          }
          case "status":
            setStreaming((s) => (s ? { ...s, phase: event.status } : s));
            break;
          case "sources":
            sources = event.sources;
            mode = event.mode;
            setStreaming((s) =>
              s ? { ...s, sources: event.sources, mode: event.mode, notice: event.notice } : s,
            );
            break;
          case "delta":
            draft += event.text;
            setStreaming((s) => (s ? { ...s, phase: "writing", draft: s.draft + event.text } : s));
            break;
          case "done":
            finished = true;
            setMessages((m) => [...m, event.message]);
            setUsage(event.usage);
            setStreaming(null);
            setConversations((list) => {
              const current = list.find((c) => c.id === conversationId);
              if (!current) return list;
              return [
                { ...current, updatedAt: new Date().toISOString() },
                ...list.filter((c) => c.id !== conversationId),
              ];
            });
            break;
          case "error":
            finished = true;
            setStreaming(null);
            setError({
              message: event.message,
              code: event.code,
              details: event.details,
              retry: true,
            });
            break;
        }
      }
      if (!finished && controller.signal.aborted) {
        // Stopped: show what was written; the server saved it too. Re-sync ids quietly.
        setStreaming(null);
        if (draft.trim()) {
          setMessages((m) => [
            ...m,
            {
              id: tempId(),
              role: "assistant",
              content: draft.trim(),
              mode,
              model: null,
              citations: [],
              sources,
              followUps: [],
              feedback: null,
              stopped: true,
              createdAt: new Date().toISOString(),
            },
          ]);
        }
        if (conversationId) {
          const id = conversationId;
          setTimeout(() => {
            if (activeIdRef.current !== id) return;
            api<{ conversation: ConversationDetail }>(`/api/conversations/${id}`)
              .then(
                ({ conversation }) =>
                  activeIdRef.current === id && setMessages(conversation.messages),
              )
              .catch(() => undefined);
          }, 600);
        }
      } else if (!finished) {
        setStreaming(null);
        setError({
          message: "The answer was cut off. Try again.",
          code: "incomplete",
          retry: true,
        });
      }
    } catch (e) {
      setStreaming(null);
      if (handleAuthError(e)) return;
      if (!gotConversation)
        setMessages(options.regenerate ? previous : (m) => m.filter((x) => x.id !== optimisticId));
      if (!gotConversation && text) composer.current?.setText(text);
      const err = e instanceof ApiError ? e : null;
      if (err?.code === "plan_limit") {
        const d = err.details as { used?: number; limit?: number } | undefined;
        if (d?.limit)
          setUsage((u) => ({ ...u, used: d.used ?? d.limit ?? u.used, limit: d.limit ?? u.limit }));
      }
      setError({
        message: messageOf(e),
        code: err?.code ?? "error",
        details: err?.details,
        retry: gotConversation,
      });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function rename(id: string, title: string) {
    setConversations((list) => list.map((c) => (c.id === id ? { ...c, title } : c)));
    try {
      await patchJson(`/api/conversations/${id}`, { title });
    } catch (e) {
      handleAuthError(e);
    }
  }

  async function remove(id: string) {
    setConversations((list) => list.filter((c) => c.id !== id));
    setSearchResults((list) => list?.filter((c) => c.id !== id) ?? null);
    if (id === activeId) void openConversation(null);
    try {
      await api(`/api/conversations/${id}`, { method: "DELETE" });
    } catch (e) {
      handleAuthError(e);
    }
  }

  async function feedback(messageId: string, value: -1 | 0 | 1) {
    setMessages((m) => m.map((x) => (x.id === messageId ? { ...x, feedback: value } : x)));
    try {
      await patchJson(`/api/messages/${messageId}`, { feedback: value });
    } catch (e) {
      handleAuthError(e);
    }
  }

  async function uploadFiles(files: File[]) {
    setPanelOpen(true);
    setPanelVisible(true);
    setFocus(null);
    const added: string[] = [];
    for (const file of files) {
      const id = tempId();
      setUploads((u) => [...u, { id, name: file.name, state: "uploading" }]);
      try {
        const form = new FormData();
        form.append("file", file);
        const { document } = await api<{ document: { id: string } }>("/api/documents", {
          method: "POST",
          body: form,
        });
        added.push(document.id);
        setUploads((u) => u.filter((x) => x.id !== id));
      } catch (e) {
        if (handleAuthError(e)) return;
        const existing =
          e instanceof ApiError && e.code === "conflict"
            ? (e.details as { documentId?: string })?.documentId
            : undefined;
        if (existing) {
          added.push(existing);
          setUploads((u) => u.filter((x) => x.id !== id));
        } else {
          setUploads((u) =>
            u.map((x) => (x.id === id ? { ...x, state: "error", error: messageOf(e) } : x)),
          );
          setTimeout(() => setUploads((u) => u.filter((x) => x.id !== id)), 12_000);
        }
      }
    }
    await refreshDocuments();
    // New sources join the current selection, if one is set.
    if (added.length) setSelected((s) => (s ? new Set([...s, ...added]) : s));
  }

  function toggleSource(id: string) {
    setSelected((s) => {
      const all = ready.map((d) => d.id);
      const next = new Set(s ?? all);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (next.size === 0) return s; // keep at least one
      return next.size === all.length ? null : next;
    });
  }

  function openSource(message: AssistantView, n: number) {
    const source = message.sources[n - 1];
    if (!source) return;
    setFocus({ source, citation: message.citations.find((c) => c.source === n) });
    setPanelOpen(true);
    setPanelVisible(true);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length) void uploadFiles(files);
  }

  const lastAssistantIndex = messages.map((m) => m.role).lastIndexOf("assistant");
  const activeTitle = conversations.find((c) => c.id === activeId)?.title;
  const listed = searchResults ?? conversations;
  const empty = messages.length === 0 && !streaming;

  return (
    <div className="flex min-h-0 flex-1 bg-paper">
      {/* Sidebar */}
      <div
        className={cn("fixed inset-0 z-40 bg-ink/30 md:hidden", sidebarOpen ? "block" : "hidden")}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-72 border-r border-line bg-[#fbfbfd] transition-transform md:static md:z-auto md:w-64 md:translate-x-0 lg:w-72",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Chat history"
      >
        <ConversationList
          conversations={listed}
          activeId={activeId}
          onSelect={(id) => void openConversation(id)}
          onNew={newChat}
          onRename={rename}
          onDelete={remove}
          query={query}
          onQuery={setQuery}
          searching={searching}
        />
      </aside>

      {/* Conversation */}
      <section
        className="relative flex min-w-0 flex-1 flex-col"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={onDrop}
      >
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line px-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-ink-muted hover:bg-muted hover:text-ink md:hidden"
              aria-label="Show chats"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <h1 className="truncate text-sm font-semibold text-ink">{activeTitle ?? "New chat"}</h1>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={newChat}
              className="rounded-lg p-2 text-ink-muted hover:bg-muted hover:text-ink"
              aria-label="New chat"
              title="New chat (Ctrl+Shift+O)"
            >
              <SquarePen className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPanelOpen((v) => !v);
                setPanelVisible((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-muted hover:text-ink"
              aria-label="Toggle sources"
            >
              <Library aria-hidden="true" className="h-4 w-4" />
              <span className="hidden sm:inline">Sources</span>
              <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold text-ink-muted ring-1 ring-line">
                {scopeIds?.length ?? ready.length}
              </span>
            </button>
          </div>
        </div>

        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          }}
          className="quiet-scroll min-h-0 flex-1 overflow-y-auto"
        >
          <div
            className={cn(
              "mx-auto w-full max-w-3xl px-4 sm:px-6",
              empty ? "flex h-full flex-col justify-center py-10" : "space-y-8 py-8",
            )}
          >
            {loadingConversation ? (
              <div className="space-y-4" aria-busy="true">
                <div className="ml-auto h-10 w-1/2 animate-pulse rounded-2xl bg-muted" />
                <div className="h-24 animate-pulse rounded-2xl bg-muted" />
              </div>
            ) : empty ? (
              <EmptyChat
                onSamples={async () => {
                  try {
                    await postJson("/api/samples", {});
                    await refreshDocuments();
                  } catch (e) {
                    if (!handleAuthError(e))
                      setError({ message: messageOf(e), code: "samples_failed" });
                  }
                }}
                hasDocuments={documents.length > 0}
                suggestions={suggestions}
                onSuggestion={(q) => void send(q)}
                onFiles={(f) => void uploadFiles(f)}
                isGuest={props.isGuest}
                disabled={outOfAnswers}
              />
            ) : (
              <>
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <UserMessage key={m.id} content={m.content} />
                  ) : (
                    <AssistantMessage
                      key={m.id}
                      message={viewOf(m)}
                      isLast={i === lastAssistantIndex && !streaming}
                      onOpenSource={(n) => openSource(viewOf(m), n)}
                      onRegenerate={
                        m.id.startsWith("temp-")
                          ? undefined
                          : () => void send(null, { regenerate: true })
                      }
                      onFeedback={
                        m.id.startsWith("temp-") ? undefined : (v) => void feedback(m.id, v)
                      }
                      onFollowUp={(q) => void send(q)}
                    />
                  ),
                )}
                {streaming && (
                  <AssistantMessage
                    message={{
                      id: "streaming",
                      content: streaming.draft,
                      sources: streaming.sources,
                      citations: [],
                      followUps: [],
                      feedback: null,
                      stopped: false,
                      mode: streaming.mode,
                      model: null,
                      notice: streaming.notice,
                    }}
                    streaming
                    phase={streaming.phase}
                    isLast
                    onOpenSource={(n) => {
                      const source = streaming.sources[n - 1];
                      if (source) {
                        setFocus({ source });
                        setPanelOpen(true);
                        setPanelVisible(true);
                      }
                    }}
                  />
                )}
              </>
            )}

            {error && (
              <ErrorCard
                error={error}
                isGuest={props.isGuest}
                onRetry={
                  error.retry && activeId ? () => void send(null, { regenerate: true }) : undefined
                }
                onDismiss={() => setError(null)}
                onAddSources={() => {
                  setPanelOpen(true);
                  setPanelVisible(true);
                }}
              />
            )}
          </div>
        </div>

        <div className="shrink-0 px-3 pt-2 pb-3 sm:px-6 sm:pb-5">
          <div className="mx-auto w-full max-w-3xl">
            <Composer
              ref={composer}
              busy={busy}
              disabled={outOfAnswers && !busy}
              placeholder={
                outOfAnswers
                  ? "You've used today's AI answers — they reset at midnight UTC"
                  : ready.length === 0
                    ? "Add a source first, then ask anything about it…"
                    : messages.length
                      ? "Ask a follow-up…"
                      : "Ask anything about your documents…"
              }
              scopeLabel={scopeLabel}
              onSend={(t) => void send(t)}
              onStop={stop}
              onFiles={(f) => void uploadFiles(f)}
              onOpenSources={() => {
                setFocus(null);
                setPanelOpen(true);
                setPanelVisible(true);
              }}
            />
            <p className="mt-2 text-center text-[11px] text-ink-faint">
              Answers come only from your sources and cite them.{" "}
              {usage.limit - usage.used > 0
                ? `${usage.limit - usage.used} of ${usage.limit} AI answers left today.`
                : ""}
            </p>
          </div>
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-brand bg-brand-soft/90 text-brand">
            <FileUp aria-hidden="true" className="h-10 w-10" strokeWidth={1.5} />
            <p className="mt-2 text-sm font-semibold">Drop to add as sources</p>
          </div>
        )}
      </section>

      {/* Sources */}
      <div
        className={cn("fixed inset-0 z-40 bg-ink/30 lg:hidden", panelOpen ? "block" : "hidden")}
        onClick={() => setPanelOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={cn(
          "fixed inset-y-0 right-0 z-50 w-[22rem] max-w-[90vw] border-l border-line bg-surface transition-transform lg:static lg:z-auto lg:max-w-none lg:translate-x-0",
          panelOpen ? "translate-x-0" : "translate-x-full",
          panelVisible ? "lg:block" : "lg:hidden",
        )}
        aria-label="Sources"
      >
        <SourcesPanel
          documents={documents}
          selected={selected}
          onToggle={toggleSource}
          onSelectAll={() => setSelected(null)}
          uploads={uploads}
          onFiles={(f) => void uploadFiles(f)}
          onPasted={async (doc) => {
            await refreshDocuments();
            setSelected((s) => (s ? new Set([...s, doc.id]) : s));
          }}
          focus={focus}
          onCloseFocus={() => setFocus(null)}
          onClose={() => setPanelOpen(false)}
        />
      </aside>
    </div>
  );
}

function EmptyChat({
  hasDocuments,
  suggestions,
  onSuggestion,
  onFiles,
  onSamples,
  isGuest,
  disabled,
}: {
  onSamples: () => Promise<void>;
  hasDocuments: boolean;
  suggestions: string[];
  onSuggestion: (q: string) => void;
  onFiles: (files: File[]) => void;
  isGuest: boolean;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [loadingSamples, setLoadingSamples] = useState(false);
  if (!hasDocuments) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-gradient text-2xl font-extrabold text-white shadow-brand">
          §
        </div>
        <h2 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-ink sm:text-3xl">
          Add a source to start
        </h2>
        <p className="mx-auto mt-2 max-w-md text-[15px] text-ink-muted">
          Upload a PDF, Word file, Markdown or text — or paste notes. Every answer quotes and cites
          the passage it came from.
        </p>
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => onFiles(Array.from(e.target.files ?? []))}
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="mx-auto mt-6 flex w-full max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-brand-line bg-muted/60 px-6 py-8 text-ink-muted transition hover:border-brand hover:bg-brand-soft"
        >
          <FileUp aria-hidden="true" className="h-8 w-8 text-brand" strokeWidth={1.5} />
          <span className="mt-2 text-sm font-semibold text-ink">
            Choose files or drop them here
          </span>
          <span className="mt-1 text-xs">PDF, DOCX, MD, TXT, CSV</span>
        </button>
        <button
          type="button"
          disabled={loadingSamples}
          onClick={async () => {
            setLoadingSamples(true);
            await onSamples();
            setLoadingSamples(false);
          }}
          className="mt-4 text-sm font-semibold text-brand hover:underline disabled:opacity-50"
        >
          {loadingSamples
            ? "Adding sample documents…"
            : "Or try it with a sample security policy →"}
        </button>
      </div>
    );
  }
  return (
    <div>
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-gradient text-xl font-extrabold text-white shadow-brand">
          §
        </div>
        <h2 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-ink sm:text-3xl">
          What do you want to know?
        </h2>
        <p className="mt-2 text-[15px] text-ink-muted">
          {isGuest
            ? "Try the sample security policy — or add your own files."
            : "Ask about anything in your sources. Answers cite the exact passage."}
        </p>
      </div>
      {suggestions.length > 0 && (
        <div className="mx-auto mt-8 grid max-w-2xl gap-2 sm:grid-cols-2">
          {suggestions.map((q) => (
            <button
              key={q}
              type="button"
              disabled={disabled}
              onClick={() => onSuggestion(q)}
              className="group flex items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-left text-[14px] text-ink transition hover:border-brand/30 hover:bg-brand-soft disabled:opacity-50"
            >
              <Sparkles aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              <span>{q}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ErrorCard({
  error,
  isGuest,
  onRetry,
  onDismiss,
  onAddSources,
}: {
  error: ChatError;
  isGuest: boolean;
  onRetry?: () => void;
  onDismiss: () => void;
  onAddSources: () => void;
}) {
  if (error.code === "plan_limit") {
    return (
      <div className="rounded-2xl border border-brand/20 bg-brand-soft p-5" role="alert">
        <p className="font-semibold text-ink">You’ve reached today’s limit</p>
        <p className="mt-1 text-sm text-ink-muted">{error.message}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href={isGuest ? "/signup" : "/pricing"}
            className="inline-flex items-center rounded-full bg-brand-gradient px-4 py-1.5 text-sm font-semibold text-white shadow-brand"
          >
            {isGuest ? "Create a free account" : "Upgrade to Pro"}
          </Link>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-full px-3 py-1.5 text-sm font-medium text-ink-muted hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      </div>
    );
  }
  return (
    <div
      className="flex items-start justify-between gap-3 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad ring-1 ring-inset ring-bad/15"
      role="alert"
    >
      <p className="min-w-0">{error.message}</p>
      <div className="flex shrink-0 gap-2">
        {error.code === "no_sources" && (
          <button
            type="button"
            onClick={onAddSources}
            className="font-semibold underline underline-offset-2"
          >
            Add sources
          </button>
        )}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="font-semibold underline underline-offset-2"
          >
            Try again
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className="font-medium opacity-70 hover:opacity-100"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
