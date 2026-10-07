# RAG build — progress and remaining plan

Living status of the RAG work (FR72, FR52, FR74, FR75). **Read this first when resuming.**
`docs/rag.md` is the stable interface guide for teammates; this file tracks the build itself.

Branch: `feature/rag-fr72-fr75` (never push to `main`; one PR per phase, confirm before pushing).
Spec: "Build the SANAD RAG System (Course Knowledge Base + Retrieval + Course Chatbot)", in four phases,
each ending with a stop for the user's review.

## Ground rules from the spec and the user
- Ask before: adding a paid service, a breaking change to an existing table, changing an existing RLS
  policy, or deleting anything.
- The codebase wins on conventions; the spec wins on behaviour and security. Report every conflict.
- Security: RLS on every new table; no secrets in the client; AI is server-only; the model never chooses
  the courseId; instructions inside course material are data, never commands.
- Small commits citing FR IDs. JavaScript + JSDoc (no TS). Read `node_modules/next/dist/docs` before
  using a Next 16 API (see AGENTS.md).

## Decisions already made (do not re-ask)
| Topic | Decision |
|---|---|
| `document_embeddings` | Dropped (guarded: refuses if non-empty), replaced by `course_chunks` |
| `chat_messages` | Dropped and recreated with `chat_sessions` |
| Embeddings | `nvidia/nemotron-3-embed-1b:free` on OpenRouter, 2048 dims → `halfvec(2048)`, prefixes `query: ` / `passage: ` |
| Free tier | ~20 req/min, 50 req/day without credits; free endpoints may retain/train on inputs. Fine for dev/demo; switching model = env change + reindex |
| Chat model | `AI_CHAT_MODEL` env; choose in Phase 2 after testing 2–3 candidates (ask the user) |
| Chat writes | Server-only (students read their history, cannot write/delete — protects the daily cap). Deviation from spec, made for security |
| Archived courses | Chunks hidden from students (RLS + function); owner keeps read access |
| Replace without downtime | `course_materials.ai_active_hash`; retrieval only returns chunks of the active hash; atomic swap in `activate_material_chunks` |
| Seed data | No `seed.sql`; integration tests create and delete their own fixtures |
| Database | Local Supabase (Docker). Cloud project `sanad` stays untouched until the user says to push |

## Local environment
- `supabase start -x realtime,logflare,vector,imgproxy,edge-runtime,supavisor,studio --ignore-health-check`
  (Docker VM has only 2 CPUs / 2.8 GB). Ports moved to 553xx because another local project uses 543xx:
  API `http://127.0.0.1:55321`, DB `55322`.
- `npm test` (unit, Supabase mocked) · `npm run test:integration` (real local Postgres + RLS).
- `.env.local` still points at the cloud project; local keys come from `supabase status`.
- Known pre-existing failure, not ours: `tests/onboarding-action.test.js` expects `/welcome` but commit
  `005ad23` changed the redirect to `/dashboard`.

## Status

### Phase 0 — contract ✅ done, waiting for the user's review
- Migrations `supabase/migrations/20261007100000`…`100500`: AI columns on `course_materials`,
  `course_chunks`, `material_ingestion_jobs` (+ `claim_ingestion_job`, `activate_material_chunks`,
  service-role only), `match_course_chunks` (hybrid vector + full-text, RRF k=60, security invoker),
  chat tables, RLS.
- Code: `src/lib/ai/{config,embeddings,tokens}.js`, `src/lib/ai/rag/{types,normalize,retrieve}.js`,
  `src/repositories/rag-repository.js`.
- Tests: unit (`tests/rag-*.test.js`) + 27 integration tests (`tests/integration/`) proving cross-course
  isolation, replace safety, archive/leave/toggle-off hiding, cascade, chat RLS.
- ECC database review done; all findings fixed except: an instructor can set their own material's
  `ai_status` via the existing UPDATE policy (self-harm only, display field) — tell the user.

### Phase 1 — ingestion ⏳ not started (blocked on the user)
Needs: `OPENROUTER_API_KEY` in `.env.local`, two sample PDFs (Arabic + English), approval of Phase 0.
1. `src/lib/ai/rag/extract/` — `unpdf` per-page text; quality gate (chars/page, letter ratio; >60% bad
   pages → `needs_ocr` + `TODO(phase3-ocr)`); strip repeated headers/footers/page numbers; detect
   reversed visual-order Arabic.
2. `src/lib/ai/rag/chunk.js` — headings → paragraphs → sentences (`. ؟ ! ؛ ? \n`), never mid-sentence,
   hard-wrap fallback; 500 tokens / 15% overlap (`js-tiktoken`); records `overlap_chars`, pages,
   heading path, language; contextual header goes into `embedding_text`. TDD.
3. `src/repositories/ingestion-repository.js` (admin client) + `src/lib/ai/rag/ingest.js` worker:
   claim → download → extract → chunk → embed in batches → upsert → `activate_material_chunks`;
   heartbeat refreshes `locked_at`; 3 attempts then `failed`.
4. Triggers: record / replace / toggle / retry actions enqueue a job + `after(() => runWorker())`;
   `src/app/api/rag/worker/route.js` protected by `RAG_WORKER_SECRET` (also sweeps stale jobs).
   Update the comment in `src/lib/supabase/admin.js` (no longer OTP-only).
5. Instructor UI in `src/components/courses/materials-manager.js`: AI toggle, status badge
   (Queued / Processing x% / Ready / Failed + Retry / Needs OCR / Not supported), polling. AR + EN in
   `src/lib/i18n/messages/{ar,en}.json`.
6. E2E on the two real PDFs; verify OpenRouter does not double-prefix embeddings.
7. ECC reviews (`rag-pipeline-reviewer`, `security-reviewer`, `code-reviewer`) → stop for review.

### Phase 2 — chatbot ⏳ not started
- `POST /api/courses/[courseId]/chat`: auth → zod → enrolled + published + ≥1 ready material
  (else `not_ready`) → daily cap (`CHAT_DAILY_CAP`) → rewrite follow-up into a standalone query →
  pre-retrieve → Mastra agent (`@mastra/core`, `@openrouter/ai-sdk-provider`) with a
  `searchCourseMaterials` tool whose courseId comes from `requestContext`, max 2 steps → NDJSON stream
  (citations, deltas, done) → persist via `after()` with tokens + latency.
- Prompt: answer only from context; otherwise refuse and point to the instructor; reply in the
  student's language; cite `[n]`; material fenced as data.
- Student UI at `/dashboard/explore/[courseId]/assistant` + a button on the course page: sessions,
  streaming, citation chips → signed URL `#page=N`, all states, RTL.

### Phase 3 — eval + ops ⏳ not started
`rag-eval/` (2 courses, ≥30 questions incl. cross-language and ≥5 out-of-scope) → recall@8,
faithfulness, refusal accuracy, p50/p95 latency → `rag-eval/reports/<date>.md`. `npm run rag:reindex`.
OCR only if the user approves the cost. QA doc `ragTestCases.md` (same format as `coursesCrudTestCases.md`).

### Side task — copy cloud data to local ⏳ not started (user asked for it)
Script (e.g. `npm run db:pull-cloud`) each colleague runs with their own credentials:
`supabase db dump --linked --data-only --use-copy` (auth + public; exclude `document_embeddings`,
`chat_messages`, migrations table) → restore into local with `session_replication_role = replica` →
re-run the AI backfill (jobs for PDFs, `unsupported` for others) → copy storage bucket files
cloud → local with a node script. Needs `SUPABASE_DB_PASSWORD` in `.env.local`. The dump contains
real users' PII: keep it in gitignored `supabase/.temp`, never commit it.

## Update this file
At the end of each step: mark it done, note deviations and anything the user decided.
