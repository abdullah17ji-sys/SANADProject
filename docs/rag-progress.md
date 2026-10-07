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

### Phase 1 — ingestion ✅ done on branch `feature/rag-phase1` (not pushed), waiting for the user's review
Phase 0 approved by the user. Samples: `docs/1_مذكرة_….pdf` (Arabic, 96 pages) and
`docs/Chapter_4_v8.0_r1.pdf` — **the "English PDF" is really a PPTX renamed to .pdf** (68 slides);
it is used as the not-a-PDF case. A real English PDF is still needed for the E2E check (step 6).
Samples are untracked; never commit them.
1. ✅ `src/lib/ai/rag/extract/` — pdf.js items → lines with restored spaces (Word-exported Arabic PDFs
   have no space glyphs), font size per line; Arabic repairs gated by document signatures (reversed
   lam ligatures `اإل`→`الإ`, tatweel mapped to `ة`); reversed visual-order detection; header/footer/
   page-number stripping; quality gate → `needs_ocr`; format sniffing (`not_pdf`, `corrupt_pdf`).
   Limitation found: the Arabic sample's body font has a broken ToUnicode map (some letters missing or
   swapped in ~10–15% of words, e.g. `أ د` for `أحد`). Not fixable from text; OCR (Phase 3) would.
2. ✅ `src/lib/ai/rag/chunk.js` — headings by font size (+ "Chapter/الفصل" keywords), sections never
   mixed, paragraph-preferred breaks, whole-sentence overlap, word hard-wrap fallback. Arabic sample:
   133 chunks, p50 351 tokens, max 494, ~3 s.
3. ✅ `src/repositories/ingestion-repository.js` + `src/lib/ai/rag/ingest.js`. Job writes are guarded by
   (status = processing, attempts = claimed attempt) → a cancelled/reclaimed worker gets `JobLostError`.
   Unchanged file (same sha256 as the live version) → re-activated without re-embedding (saves quota).
   Terminal outcomes: `unsupported` / `needs_ocr` clear all chunks; `failed` keeps the live version.
4. ✅ Triggers: `recordMaterialAction`, `replaceMaterialAction`, new `setMaterialAiAction`,
   `retryMaterialAiAction` → `scheduleIngestion` (enqueue now, `after(runWorker)`) in
   `src/lib/ai/rag/trigger.js`. Ownership is checked first under the user's RLS (course-repository).
   `/api/rag/worker` (GET/POST, `Bearer RAG_WORKER_SECRET`, 404 when unset) re-queues orphans and runs
   the worker; it needs a scheduler (e.g. Vercel Cron) — not configured yet. Course page `maxDuration=60`.
   A material counts as a PDF if type = pdf OR mime = application/pdf OR path ends .pdf (instructors can
   label a PDF "document"); the byte sniff decides.
5. ✅ Instructor UI: `src/components/courses/material-ai-status.js` (badge with hint, switch with
   `role="switch"`, Retry for failed) inside `materials-manager.js`; polls `router.refresh()` every 5 s
   while a material is queued/processing. Badge logic in `src/lib/courses/material-ai.js` (tested).
   `getOwnCourse` returns `ai: { enabled, status, error, progress }`. AR + EN strings under
   `Courses.materials.ai`. `next build` passes. Not yet checked in a browser.
6. ✅ E2E (local Supabase + real OpenRouter free model, 2026-10-07): Arabic PDF → `ready`, 133 chunks,
   both jobs in 13.3 s (5 embedding requests); PPTX-as-.pdf → `unsupported` / `not_pdf`. Retrieval as an
   enrolled student found the right sections for Arabic and English questions (cross-language works).
   Prefix check: raw / `query:` / `passage:` inputs give distinct vectors (cos 0.95–0.98) → OpenRouter
   adds no prefix; ours is applied once.
   English sample `docs/Chapter_5_v8.0_r1.pdf` (real PDF: 27 pages, slides exported to PDF):
   extraction is clean (`en`, no OCR needed, 2.6 s) but chunking is poor for slides: 43 chunks,
   p50 only 23 tokens, because every slide title (and some large-font bullets) becomes a heading and
   sections are never merged. Fix proposed, not done: merge small neighbouring sections (or treat a
   slide as one unit) up to the token budget, and stop large-font bullets from becoming headings.
7. ✅ ECC reviews (`rag-pipeline-reviewer`, `security-reviewer`, `code-reviewer`), no critical issues.
   Fixed (commit "Fix review findings…"): reversed-Arabic detection now needs impossible word starts
   (ة/ى) + ≥20 words (it fired on clean text full of أولا/مثلا/إلا); repair signatures need a density
   (≥5 hits / 10k Arabic letters); only letters are reversed; keyword headings need a number/ordinal;
   figure/table captions kept; ≤1 page-number line stripped per edge; "1." list numbers stay with
   their item; file-name noise removed from the embedding header; PDFs capped at 1000 pages + real size
   re-checked after download; pdf.js `isEvalSupported:false`; `ai_error`/`last_error` hold short codes
   only (`embedding_failed`, `internal_error`, …; details in server logs — job rows are readable by
   students); worker heartbeats before `markProcessing`, which no longer touches a switched-off
   material; re-enable/replace set `ai_status='queued'` in the same write; the orphan sweep also heals
   `processing` without a job; UI polling stops after 10 min.
   A code-review agent ran a formatter over 6 committed files despite "do not edit"; those changes
   were reverted (formatting-only).
   **Open, for the user:**
   - Instructors can write `ai_active_hash` (and `ai_status`) on their own material through the
     existing UPDATE policy. Self-harm only, but closing it means a column REVOKE or trigger = changing
     an existing policy → needs approval.
   - No scheduler calls `/api/rag/worker` yet (stale-job and orphan recovery). Vercel Hobby cron is
     daily only; options: Vercel Cron daily, an external pinger, or Supabase pg_cron + pg_net.
   - No per-instructor rate limit on toggle/retry. Re-runs of an unchanged file are cheap (no
     re-embedding), so left as is.
   - English PDF received (Chapter_5); slide decks chunk too small, see step 6.
   Follow-ups (not done, by choice): headings that are bold but same size (needs font-name parsing);
   "partially indexed" status for half-scanned PDFs; `activate_material_chunks` doesn't check
   `attempts` (harmless: only same-hash, idempotent); `finish` is several statements, not one SQL
   function.

Tests at the end of Phase 1: `npm test` 462 passed + 1 known pre-existing failure (onboarding);
`npm run test:integration` 40 passed (27 Phase 0 + 13 ingestion); `next build` passes.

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
