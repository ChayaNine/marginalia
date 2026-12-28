# Margidoc

**Chat with your documents and get answers with receipts — every answer cites the exact passage and page it came from, follow-ups understand the conversation, and whole questionnaires are drafted for a person to approve.**

Live at [margidoc.com](https://margidoc.com). The repository is still called `marginalia`, the project's original name.

![Chat with a cited passage open](docs/screenshots/chat-passage.png)

Sign up (or try a demo workspace without an account), add PDFs — including two-column research papers — Word files, Markdown, text or pasted notes, and chat with them. Answers stream in, every claim carries a `[n]` citation you can click to read the passage with the quoted sentence highlighted or to open the original PDF at that page, and suggested follow-ups keep the conversation going. For security questionnaires, RFPs and FAQs, import the questions as CSV, let it draft a cited answer for every row, review each one and export what you approved.

It works the way comparable document-chat apps do: private workspaces per account, saved and searchable chat history, a free plan with a daily allowance of AI answers and a Pro plan through Stripe, and an account page that shows usage, tokens and estimated cost by model.

It runs fully offline in **demo mode** (a deterministic stand-in for a model, so everything works with no key and costs nothing) and switches to **OpenAI** (`gpt-4o-mini` + `text-embedding-3-small`) — or any **OpenAI-compatible** model, including free local ones via Ollama — when you configure one.

## Quick start

```bash
git clone <this repo> margidoc && cd margidoc
npm install                 # also generates the Prisma client
cp .env.example .env        # leave OPENAI_API_KEY empty for demo mode
npm run db:push             # creates dev.db from prisma/schema.prisma
npm run dev                 # http://localhost:3000
```

Open the app and either **create an account** or click **Try the demo** for a guest workspace with a sample security policy and a 17-question vendor questionnaire. Requires Node 20.9+ (`.nvmrc` says 22). `npm run seed` still loads the older sample handbook; use `--user you@example.com` to assign it to your account; unowned records stay private.

**Upgrading an existing install (v2 → accounts)?** Back up the database first (`cp dev.db dev.db.bak`), stop the app, run `npm install` and `npm run db:push`, and start it again. Legacy documents and question sets are preserved as unowned and are not visible to new users. If you verify that all legacy records are yours, create and verify your account, preview with `npm run claim:legacy -- --user you@example.com`, then repeat with `--apply` from the server terminal. Never assign records that belong to different users to one account. On the server, see [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Using a real model

Demo mode answers by _quoting_ the best-matching sentences; it cannot paraphrase, combine, explain or rewrite follow-ups as well as a model. Add to `.env` and restart:

| Option                                       | Settings                                                                                                                                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI                                       | `OPENAI_API_KEY=sk-…`                                                                                                                                                                    |
| Ollama (free, local)                         | `OPENAI_BASE_URL=http://localhost:11434/v1` `OPENAI_CHAT_MODEL=llama3.1` `OPENAI_EMBEDDING_MODEL=nomic-embed-text` (after `ollama pull` of both)                                         |
| Google Gemini                                | `OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/` `OPENAI_API_KEY=…` `OPENAI_CHAT_MODEL=<a current Gemini model>` `OPENAI_EMBEDDING_MODEL=gemini-embedding-001` |
| A chat-only service (no embeddings endpoint) | its `OPENAI_BASE_URL` + key + chat model, and `EMBEDDING_PROVIDER=local` (search stays offline; the model writes the answers)                                                            |

Streaming uses `stream_options.include_usage` for exact token counts and falls back to estimates on servers that reject it. Questionnaire drafts use strict JSON output, falling back to JSON mode and then to a plain prompt on servers without it. Changing the embedding model puts documents in a different vector space: they are flagged in the library with a **Re-process** button.

## What it does

| Page               | What happens                                                                                                                                                                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Landing**        | What it is, a live-looking preview, pricing teaser, and **Try the demo** (no sign-up).                                                                                                                                                                                                                           |
| **Chat**           | Saved, searchable, renameable conversations grouped by date. Streaming answers with clickable `[n]` citations, a sources panel (tick which documents to search, add files or pasted text, read a cited passage in full), copy / regenerate / 👍👎, stop mid-answer, suggested follow-ups, drag-and-drop uploads. |
| **Library**        | Upload or paste sources, with plan limits shown. Each document gets an overview at upload (abstract, key points, contents with pages) and lists every passage the model can cite.                                                                                                                                |
| **Questionnaires** | Import a CSV (column auto-detected), draft cited answers in batches with a progress bar, then approve, edit (the AI draft is kept), reject or regenerate. Export approved answers as CSV with page numbers.                                                                                                      |
| **Account**        | Today's AI answers, documents and questionnaires against the plan's limits; this month's tokens and estimated cost by model; recent activity; plan and billing; profile, password, signed-in devices; export all data as JSON; delete the account.                                                               |
| **Pricing**        | Free and Pro, with Stripe Checkout to upgrade and the Stripe customer portal to manage or cancel.                                                                                                                                                                                                                |

### Plans

| Plan         | AI answers / day | Documents | File size | Questionnaires      |
| ------------ | ---------------- | --------- | --------- | ------------------- |
| Demo (guest) | 20               | 5         | 5 MB      | 2 × 50 questions    |
| Free         | 50               | 20        | 10 MB     | 5 × 100 questions   |
| Pro ($12/mo) | 1,000            | 500       | 32 MB     | 200 × 500 questions |

An AI answer is a chat reply, a one-off answer or a questionnaire draft that reaches the model; questions that find nothing in your documents and uploads don't count. Every number is an environment variable (`.env.example`).

## How it works

```mermaid
flowchart LR
  subgraph Ingest
    F[File] --> X[extract<br/>PDF layout · docx · md · txt] --> C[chunk.ts<br/>sentences, sections, pages] --> E1[embed<br/>title + section + text] --> DB[(SQLite via Prisma<br/>Document · Chunk · File · summary)]
    X --> S[summary.ts<br/>abstract · key points · outline] --> DB
  end
  subgraph Answer
    Q[Question] --> O{about the whole<br/>document?}
    O -- yes --> OV[overview.ts<br/>abstract · intro · conclusion · key sections]
    O -- no --> R[rank.ts<br/>vectors + BM25, fused] --> G{relevant?}
    G -- no --> N[“nothing found” · model not called]
    G -- yes --> P
    OV --> P[prompt.ts<br/>numbered sources with section + page] --> M[provider.chat · streamed<br/>or provider.generate · strict JSON] --> V[attribute.ts / citations.ts<br/>match every marker to a quote] --> A[Answer + citations]
  end
  DB --> R
  DB --> OV
```

### Reading documents properly

Most of the quality of a document Q&A tool is decided before any model is involved: by how the text is read and cut. Flat text extraction from a PDF interleaves the two columns of a paper line by line, keeps every printed line break, splits words at hyphens ("cali- bration"), and mixes in running headers, page numbers and the tick labels of every chart. Fixed-size chunks then cut that through the middle of sentences. `src/lib/text/pdf-layout.ts` reads the page geometry instead:

- **Columns** are found from where text runs start and end on each page, and read left column first; full-width elements (title, wide tables) split the page into bands.
- **Lines become paragraphs, headings, captions and tables** using font size, font, spacing, indentation and numbering ("III. SYSTEM OVERVIEW", "C. Sensor Calibration", "2.1 Data").
- **Clean-up:** de-hyphenation that keeps real compounds ("solid-state"), ligatures and accents fixed, running headers/footers and page numbers removed, figure tick labels and stray fragments dropped, a sentence that continues into the next column re-joined, reference entries kept one per block, table rows labelled with their column headers ("Livox Avia — Range: 450 m; Freq.: 100 Hz").

`src/lib/rag/chunk.ts` then cuts only between whole sentences, starts a new chunk at each section, overlaps neighbouring chunks by one sentence, and records each chunk's section path and pages. Chunks are embedded _with_ the document title and section path, so a passage that never names its topic is still found by it.

### Finding the right passages

- **Hybrid search.** Embeddings capture meaning ("how much does it cost" ≈ "the fee is"); BM25 keyword scoring catches exact tokens embeddings blur (model numbers like "Mid-360", acronyms, names, figures). The two rankings are fused with reciprocal rank fusion. Reference lists are down-weighted unless the question is about references.
- **Overview questions** ("what is this about?", "key findings", "explain the crucial details") have no topic words to search for, so they are routed to the document's own summary material instead of similarity search.
- **Citations are verified, not trusted.** Every quote is checked against the passage it claims to come from; unverified quotes are flagged for the reviewer. Each citation shows its section and page and opens the original PDF at that page.
- **The model is skipped when nothing relevant is found.** Cheaper, and an honest "nothing found" instead of a hallucination.

### Chat on top of retrieval

- **Streaming.** `POST /api/chat` answers over server-sent events: the conversation id, the passages found, then the answer word by word, then the saved message with citations and follow-ups. Nginx is told not to buffer it (`X-Accel-Buffering: no`, and `proxy_buffering off` in `deploy/nginx.conf`).
- **Follow-ups.** "And who performs them?" can't be searched on its own. With a real model it is first rewritten into a standalone question using the last few turns; offline, the previous question's words are added to the search. The model also sees the recent turns, but every fact must still come from the current sources.
- **Citations for streamed text.** A stream can't carry strict JSON, so the model writes Markdown with `[n]` markers and `src/lib/chat/attribute.ts` matches each marker to the sentence of passage _n_ that best supports the claim before it — real text from the source — and flags markers whose passage doesn't support the claim.
- **Suggested follow-up questions** come from the model (or, offline, from the section headings of the passages it used); starter questions for an empty chat come from the documents' own outlines and cost nothing.

The rest of the design — the provider seam that makes everything testable offline, strict JSON output for questionnaires, vectors as raw Float32 bytes in SQLite, human edits never overwriting the AI draft, and how accounts, quotas and billing are built — is discussed in [`NOTES.md`](NOTES.md).

## Evaluation

`npm run eval` ingests a set of documents into a throw-away database and scores retrieval (does an evidence phrase appear in the top 1 / 3 / all passages shown to the model?) and answers (does the answer contain an expected phrase, or correctly say "not found"?). `npm run eval -- path/to/set.json --verbose` runs your own set and prints every answer.

Offline (demo-mode) results, before → after the structure-aware pipeline:

| Set                                                              | hit@1     | hit@3       | hit@k       | answer    |
| ---------------------------------------------------------------- | --------- | ----------- | ----------- | --------- |
| `eval/handbook.json` — sample handbook, 19 questions             | 83% → 94% | 100% → 100% | 100% → 100% | 79% → 95% |
| A 7-page two-column research paper, 20 questions (not committed) | 35% → 55% | 60% → 75%   | 85% → 95%   | 30% → 65% |

The remaining misses on the paper are mostly vocabulary gaps a lexical stand-in cannot bridge ("drones" vs "UAVs", "how long" vs "span 16 m") — exactly what real embeddings and a real model fix.

## Project layout

```
prisma/
  schema.prisma            User · Session · UsageEvent · Conversation · Message · Document · Chunk · QuestionSet · …
  migrations/              checked-in SQL; tests apply these directly
  seed-data/               sample policy + questionnaire (demo workspaces), sample handbook + questions
deploy/                    PM2 process file and Nginx site for a VPS
scripts/                   seed.ts · eval.ts
src/
  middleware.ts            cross-site request blocking + sign-in redirect for app pages
  app/
    (site)/                landing, pricing, login, signup
    (app)/                 chat, chat/[id], documents, question-sets, account (signed in)
    api/                   route handlers (see API below)
  components/
    chat/                  ChatApp · ConversationList · Messages · Composer · SourcesPanel · Markdown
    app/ · site/           app bar, account menu, usage pill, account forms; auth form, demo button
  lib/
    auth/                  password (scrypt) · session (hashed tokens) · accounts · rate-limit · current user
    chat/                  service (a chat turn) · attribute (citations for streamed text) · markdown · suggest · client (SSE)
    ai/                    provider interface; OpenAI(-compatible) + offline implementations; follow-up condensing
    rag/                   chunk · rank · bm25 · overview · summary · prompt · citations · answer · retrieve · ingest
    plans.ts · usage.ts · pricing.ts · billing.ts
tests/                     Vitest: unit tests, tenant isolation, quotas, Stripe webhooks, chat streaming, and an end-to-end run through the route handlers
```

## API

All responses are JSON (except file downloads and the chat stream). Errors always look like `{ "error": { "code", "message", "details"? } }`; `401 unauthorized`, `402 plan_limit` (with `limit`, `used`, `resetAt`), `429 rate_limited`. Every route except auth, health and the webhook needs a session cookie and only ever sees that account's data (another account's ids are `404`).

| Method                 | Path                                                | Purpose                                                                             |
| ---------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `POST`                 | `/api/auth/signup` · `/login` · `/logout` · `/demo` | create account (a guest's workspace carries over) / sign in / out / guest workspace |
| `GET` `PATCH` `DELETE` | `/api/auth/me`                                      | current user / rename / delete account (password required)                          |
| `POST`                 | `/api/auth/password`                                | change password, signs out other sessions                                           |
| `GET` `DELETE`         | `/api/auth/sessions`                                | signed-in devices / sign out everywhere else                                        |
| `GET`                  | `/api/account/export`                               | everything as JSON                                                                  |
| `GET`                  | `/api/usage`                                        | today's answers, limits, storage, month's tokens and cost by model                  |
| `POST`                 | `/api/chat`                                         | `{ message?, conversationId?, documentIds?, regenerate? }` → server-sent events     |
| `GET`                  | `/api/conversations?q=`                             | chats, newest first, optionally searched (titles and messages)                      |
| `GET` `PATCH` `DELETE` | `/api/conversations/:id`                            | one chat with messages / rename / delete                                            |
| `PATCH`                | `/api/messages/:id`                                 | `{ feedback: 1 \| -1 \| 0 }`                                                        |
| `GET`                  | `/api/suggestions?documentIds=`                     | starter questions from the documents' outlines                                      |
| `GET` `POST`           | `/api/documents`                                    | list / add a file (`multipart`, field `file`) or text (`{ text, title? }`)          |
| `GET` `PATCH` `DELETE` | `/api/documents/:id`                                | detail with summary and passages / rename / delete                                  |
| `GET`                  | `/api/documents/:id/file`                           | the original (PDFs inline, so `#page=N` works)                                      |
| `POST`                 | `/api/documents/:id/reprocess`                      | run the current pipeline over the stored file                                       |
| `POST`                 | `/api/samples`                                      | add the sample policy and questionnaire to your workspace                           |
| `POST`                 | `/api/ask`                                          | one-off JSON answer with verified citations                                         |
| `GET` `POST`           | `/api/question-sets`                                | list / create from `{ name, csv, column?, hasHeader? }`                             |
| `GET` `DELETE`         | `/api/question-sets/:id`                            | full set with answers / delete                                                      |
| `POST`                 | `/api/question-sets/:id/draft`                      | draft the next `limit` unanswered questions (stops cleanly at the daily limit)      |
| `GET`                  | `/api/question-sets/:id/export?scope=approved\|all` | CSV download                                                                        |
| `POST`                 | `/api/questions/:id/draft`                          | (re)generate one answer (409 if approved)                                           |
| `PATCH`                | `/api/answers/:id`                                  | `{ status?, finalText? }` — the review step                                         |
| `POST`                 | `/api/billing/checkout` · `/portal`                 | `{ url }` for Stripe Checkout / the customer portal                                 |
| `POST`                 | `/api/billing/webhook`                              | Stripe events (signature-verified, applied once each)                               |
| `GET`                  | `/api/health`                                       | provider, database and billing mode (no user data)                                  |

## Development

```bash
npm run check        # lint + typecheck + tests (what CI runs)
npm test             # vitest — 250 tests, ~10 s, no network, no external DB
npm run eval         # retrieval + answer quality on the golden set
npm run build        # production build
npm run db:studio    # browse the database
```

Tests get a fresh SQLite database per file, built from the checked-in migrations, so they run in parallel and never touch `dev.db`. Beyond the retrieval pipeline (PDF layout, chunking, hybrid ranking, overviews, citation verification, the offline model, the OpenAI provider against a fake client), they cover: sign-up, sign-in, rate limiting, session rotation and revocation, guest workspaces and their conversion; **tenant isolation** (another account's documents, files, sets, answers and chats are 404 and never searched); daily limits, document and questionnaire caps, upload sizes and token metering; Stripe webhooks with real signatures (upgrade, past-due grace, cancellation, duplicates, forged signatures) and dev-mode checkout; the chat stream (events, follow-up rewriting, source scoping, overviews, stop, regenerate, feedback, history search); citation attribution; the Markdown renderer's parser (including unsafe links); and the middleware's CSRF and redirect rules.

The UI was also exercised end to end in a real browser (Playwright, desktop and mobile): demo → chat → citation → follow-up → stop → reload → regenerate → rename/search → upload and scoped answer → sign up keeping the demo work → account → upgrade → library → questionnaire draft/approve/export → sign out/in, plus the daily-limit experience, another account's chat URL, cross-site POSTs and security headers.

## Environment

| Variable                                                       | Default                                  | Notes                                                              |
| -------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------ |
| `DATABASE_URL`                                                 | `file:./dev.db`                          | SQLite path                                                        |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL`                           | _(empty)_                                | neither set ⇒ demo mode                                            |
| `OPENAI_CHAT_MODEL` / `OPENAI_EMBEDDING_MODEL`                 | `gpt-4o-mini` / `text-embedding-3-small` |                                                                    |
| `AI_PROVIDER` / `EMBEDDING_PROVIDER`                           | auto                                     | force `openai`/`mock`; `local` embeddings with a remote chat model |
| `APP_URL`                                                      | from request headers                     | public URL for Stripe redirects                                    |
| `COOKIE_SECURE`                                                | `true` in production                     | set `false` only while the site has no HTTPS                       |
| `STRIPE_SECRET_KEY` `STRIPE_WEBHOOK_SECRET` `STRIPE_PRICE_PRO` | _(empty)_                                | enable real checkout (test keys work)                              |
| `BILLING_DEV_MODE`                                             | on outside production                    | "Upgrade" switches plans instantly, no payment                     |
| `PLAN_*`, `MODEL_PRICES_JSON`, `MAX_UPLOAD_MB`                 | see `.env.example`                       | limits, prices for cost estimates, global upload ceiling (32 MB)   |

## Screenshots

| Landing                                  | Empty chat with starter questions        |
| ---------------------------------------- | ---------------------------------------- |
| ![Landing](docs/screenshots/landing.png) | ![Chat](docs/screenshots/chat-empty.png) |

| Account: usage and cost                  | Questionnaire review                   |
| ---------------------------------------- | -------------------------------------- |
| ![Account](docs/screenshots/account.png) | ![Review](docs/screenshots/review.png) |

| Daily limit reached                  | Mobile                                      |
| ------------------------------------ | ------------------------------------------- |
| ![Limit](docs/screenshots/limit.png) | ![Mobile](docs/screenshots/mobile-chat.png) |

## Status and limits

Built for one server: SQLite, an in-memory rate limiter and in-request ingestion (fine up to tens of MB) assume a single process — `deploy/ecosystem.config.cjs` runs exactly one. There is no email verification or password-reset email yet (no mail provider is configured), no team workspaces, and no OCR for scanned PDFs. [`NOTES.md`](NOTES.md) lists what I would change first, and why.
