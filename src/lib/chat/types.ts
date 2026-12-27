// Chat data as the browser sees it (safe to import from client components).

export type ChatSource = {
  /** 1-based, as in the answer's [n] markers. */
  index: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  heading: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  content: string;
  score: number;
};

export type ChatCitation = {
  source: number;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  heading: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  quote: string;
  verified: boolean;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode: "answer" | "overview" | null;
  model: string | null;
  citations: ChatCitation[];
  sources: ChatSource[];
  followUps: string[];
  feedback: -1 | 0 | 1 | null;
  stopped: boolean;
  createdAt: string;
};

export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  documentIds: string[] | null;
};

export type ConversationDetail = ConversationSummary & { messages: ChatMessage[] };

export type UsageSnapshot = { used: number; limit: number; plan: string; resetAt: string };

/** Server-sent events of POST /api/chat, in order. */
export type ChatStreamEvent =
  | { type: "conversation"; conversation: ConversationSummary; userMessage: ChatMessage }
  | { type: "status"; status: "searching" | "writing" }
  | {
      type: "sources";
      sources: ChatSource[];
      mode: "answer" | "overview";
      notice: string | null;
      query: string;
    }
  | { type: "delta"; text: string }
  | { type: "done"; message: ChatMessage; usage: UsageSnapshot }
  | { type: "error"; code: string; message: string; details?: unknown };
