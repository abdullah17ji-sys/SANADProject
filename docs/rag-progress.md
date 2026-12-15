# RAG build — progress and remaining plan

Living status of the RAG work (FR72, FR52, FR74, FR75). **Read this first when resuming.**
`docs/rag.md` is the stable interface guide for teammates; this file tracks the build itself.

> **Current status (2026-12-15).** Phases 0, 1 and 2 are built; Phase 3 is not started.
> This file is mostly a **historical build log**: the sections below describe how things were built
> and decided at the time. For how the system works **now**, read
> the code (`src/mastra/`, `src/lib/ai/rag/`, `src/services/chatbot-service.js`) and `docs/rag.md`. Corrections since this log was
> written:
>
> | Topic | Now |
> | --- | --- |
> | Course chatbot (Phase 2) | **Built.** `POST /api/courses/[courseId]/chat`, student UI at `/dashboard/learning/[courseId]/assistant` (not `/dashboard/explore/...`). |
> | RAG demo (sprint demo) | **Removed 2026-12-15** (page, action, `demo-answer.js`, tests, proxy entry, strings). Use the real assistant to demo retrieval. |
> | `npm run rag:ask` | **Dead script.** `package.json` still defines it but `scripts/rag-ask.mjs` no longer exists. Remove the entry or restore the script. |
> | `npm run rag:reindex` | Mentioned in `.env.example` and migrations as the way to re-embed, but **not defined** in `package.json`. |
> | `rag-eval/` (Phase 3) | Does not exist yet. |
> | Ingested formats | **PDF and PPTX** only (`src/lib/ai/rag/extract/`: `pdf` via `index.js`, `pptx.js`); no plain text, no OCR. |
> | Limits | Daily cap only (`CHAT_DAILY_CAP`, default 50) plus `CHAT_MAX_CHARS` (2000); no per-minute limit. |
> | `/api/rag/worker` scheduler | Still **none configured**; stale/orphan recovery only runs when something calls the route. |
> | Mastra | Agents `course-assistant` and `study-content` in `src/mastra/agents/`; AI Studio agents live under `src/mastra/studio/`. |
> | Local environment | The Docker/local-Supabase notes below are historical; see `README.md` for the current setup. |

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

| Topic                    | Decision                                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `document_embeddings`    | Dropped (guarded: refuses if non-empty), replaced by `course_chunks`                                                                          |
| `chat_messages`          | Dropped and recreated with `chat_sessions`                                                                                                    |
| Embeddings               | `nvidia/nemotron-3.5-embed-1b:free` on OpenRouter, 2048 dims → `halfvec(2048)`, prefixes `query: ` / `passage: `                                |
| Free tier                | ~20 req/min, 50 req/day without credits; free endpoints may retain/train on inputs. Fine for dev/demo; switching model = env change + reindex |
| Chat model               | `AI_CHAT_MODEL=nvidia/nemotron-3-super-120b-a12b:free` (user's choice, 2026-10-07, after testing free models — see Sprint demo)               |
| Chat writes              | Server-only (students read their history, cannot write/delete — protects the daily cap). Deviation from spec, made for security               |
| Archived courses         | Chunks hidden from students (RLS + function); owner keeps read access                                                                         |
| Replace without downtime | `course_materials.ai_active_hash`; retrieval only returns chunks of the active hash; atomic swap in `activate_material_chunks`                |
| Seed data                | No `seed.sql`; integration tests create and delete their own fixtures                                                                         |
| Database                 | Local Supabase (Docker). Cloud project `sanad` stays untouched until the user says to push                                                    |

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
   sections are never merged. **Fixed 2026-10-07** (commits "Add failing tests for slide deck chunking",
   "Fix tiny chunks for slide decks saved as PDF"): glyph-bullet lines and their same-size wrapped lines
   are never headings; a section joins its neighbour when either is under 30% of `maxTokens` and both
   fit the budget, never across a "Chapter/الفصل" heading; the run keeps the first heading path, later
   headings stay in the text. Chapter 5: 43 chunks / p50 23 → **9 chunks / p50 305**.
   Arabic sample: 132 → **114 chunks, p50 351 → 395**, max 498 (≤ 500). Not identical to before, by
   design: its tiny stub sections now merge (chunks < 100 tokens: 19 → 5, p10 51 → 138). Threshold
   sweep: 0.1 → 123 chunks, 0.2 → 119, 0.3 → 114; even 0.1 changes the count. `SMALL_SECTION_FILL`
   in chunk.js is the one knob if the user prefers the old Arabic numbers.
   Known limitation: a merged chunk is labelled with its first section's heading (later slide titles are
   in its text); slide titles in a slightly larger font (e.g. 48 vs 44 pt) nest under each other, so
   slide heading paths look odd.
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

### Sprint demo (temporary) ✅ was working, 2026-10-07 — **REMOVED 2026-12-15**

> The demo described below no longer exists. It was deleted together with `src/lib/ai/rag/demo-answer.js`,
> `tests/rag-demo-*.test.js`, the `/dashboard/rag-demo` proxy entry and the `RagDemo` / `nav.ragDemo`
> strings. `scripts/rag-ask.mjs` had already gone earlier. Kept here as a record of the model comparison and
> the 11-question check, which are still useful evidence for how well retrieval works.

A small demo for the sprint review, **not** Phase 2 (no student page, sessions, history, caps or course
button). Delete these files when the real chatbot lands:

| File                                                                                        | What                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/dashboard/rag-demo/page.js`                                                        | page `/dashboard/rag-demo`, instructors only (`notFound()` otherwise), lists own non-archived courses with their ready-material count                                                                                                                            |
| `src/app/dashboard/rag-demo/actions.js`                                                     | `askDemoAction`: zod → `getCourseAccess` must be `owner` → `getCourseContext` (user's session, RLS; k 6, 2500 tokens) → answer; returns chunks + timings                                                                                                         |
| `src/app/dashboard/rag-demo/rag-demo-view.js`                                               | "demo only, you simulate the student" notice → course cards (0 ready = disabled) → chat (in-memory only, each question answered on its own); answer with clickable `[n]`, collapsible sources (title, pages, heading path, score), timings, RTL via `dir="auto"` |
| `ragDemo` item in `src/components/dashboard/sidebar.js` (+ `Dashboard.nav.ragDemo` strings) | "RAG demo" tab, instructor accounts only                                                                                                                                                                                                                         |
| `src/lib/ai/rag/demo-answer.js`                                                             | answer ONLY from the numbered context; material fenced in `<course_material>` as data; reply in the question's language; fixed refusal sentence; no model call when nothing was retrieved; normalizes `【1】` / `[١]` citations                                  |
| `tests/rag-demo-answer.test.js`                                                             | unit tests for the helper                                                                                                                                                                                                                                        |
| `scripts/rag-ask.mjs` + `"rag:ask"` in `package.json`                                       | CLI backup: signs in as a real user (`RAG_ASK_EMAIL`/`RAG_ASK_PASSWORD`), prints top 5 chunks with pages under RLS                                                                                                                                               |
| `RagDemo` block in `src/lib/i18n/messages/{en,ar}.json`                                     | UI strings                                                                                                                                                                                                                                                       |

Model choice (same retrieved chunks for every model, 4 questions): `nemotron-3-super-120b-a12b:free`
4/4 correct, 1–8 s; `nemotron-3-ultra-550b-a55b:free` 2/4 (37 s once, two empty replies);
`gemma-4-31b-it:free` and `gemma-4-26b-a4b-it:free` 429 "rate-limited upstream" on every call;
`thinkingmachines/inkling:free` 403 (agent harnesses only). The user chose nemotron-3-super.

**Demo check** (local Supabase, both sample PDFs in one course → `ready`, 123 chunks, ingested in
17.6 s; questions through the same path as the action, as the instructor under RLS, model
nemotron-3-super). Pages are from the PDF.

| #   | Kind             | Question                                                       | Answer (short)                                                                                                                                   | Cited                    | Retrieval / answer       |
| --- | ---------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ | ------------------------ |
| 1   | Arabic           | ما هي مستويات الوقاية من الإعاقة؟                              | ثلاثة مستويات: أولية (منع الإصابة)، ثانوية (منع تحول العطل إلى عجز)، ثالثة (منع تطور العجز إلى إعاقة)                                            | AR pp. 7-8               | 4030 ms (cold) / 4726 ms |
| 2   | Arabic           | ما هو تعريف التربية الخاصة؟                                    | ثلاثة تعريفات من المذكرة (تدريس مصمم خصيصًا، عملية تعليمية متخصصة، نمط من الخدمات والبرامج)                                                      | AR p. 5                  | 2532 / 8067 ms           |
| 3   | Arabic           | ما هي خصائص الأطفال ذوي صعوبات التعلم؟                         | التحصيل الأكاديمي، الذاكرة، الانتباه، الإدراك، المشكلات الاجتماعية والانفعالية                                                                   | AR pp. 21, 22, 22-23, 23 | 511 / 6451 ms            |
| 4   | English          | How does Dijkstra's link state algorithm work?                 | Global topology via flooding, then Dijkstra from each router; result builds the forwarding table (OSPF)                                          | EN pp. 6-9, 14-15        | 411 / 4713 ms            |
| 5   | English          | What is the difference between intra-AS and inter-AS routing?  | Inside one AS vs between ASes (BGP); performance vs policy; scaling                                                                              | EN pp. 10-13, 22-24      | 600 / 6525 ms            |
| 6   | English          | What is ICMP used for?                                         | Network-level info between hosts/routers: error reporting, echo request/reply (ping)                                                             | EN pp. 25-27             | 722 / 4845 ms            |
| 7   | Cross-lang EN→AR | What are the categories of disability described in the course? | Eight categories (intellectual, learning, visual, hearing, physical/health, emotional/behavioural, speech/language, autism), answered in English | AR pp. 6, 67-68          | 413 / 6959 ms            |
| 8   | Cross-lang EN→AR | What role does the family play for a child with a disability?  | Shapes development; parents reinforce and transfer learning home; improves quality of life                                                       | AR pp. 8-9               | 445 / 5707 ms            |
| 9   | Cross-lang AR→EN | ما هو بروتوكول BGP؟                                            | بروتوكول التوجيه بين النطاقات في الإنترنت (eBGP/iBGP، السياسات)، answered in Arabic                                                              | EN pp. 16-19             | 263 / 8137 ms            |
| 10  | Out of scope     | Who won the 2022 FIFA World Cup?                               | "This is not in the course material."                                                                                                            | —                        | 324 / 2481 ms            |
| 11  | Out of scope     | ما هي عاصمة اليابان؟                                           | "هذه المعلومة غير موجودة في مادة المقرر."                                                                                                        | —                        | 341 / 1556 ms            |

11/11 correct: right language, right pages, both out-of-scope questions refused. The page itself was
also driven in headless Chrome (login cookie → `/dashboard/rag-demo`, RTL, course list, chunk cards);
by then the 50/day free quota was used up, so it showed the "model busy" error with the keyword-only
chunks (graceful fallback works). Reviews (`code-reviewer`, `security-reviewer`, read-only): no
critical/high. Fixed: fence tags stripped even when nested/spaced; 200-with-error and non-JSON replies
→ "model busy"; Arabic-Indic citation digits; chat timeout 35 s (< page `maxDuration` 60 s).
**Follow-up 2026-10-07 (user feedback):** RAG demo became a sidebar tab (instructors only) with a
"demo only — you simulate the student side" notice, course cards and a chat. Instructor accounts (own an
academy or signed up as instructor) no longer see Explore / My learning and can't enroll (product
decision by the user; the page redirects and `enrollAction` refuses). A job requeued after a retryable
failure now stores the code on the material → badge **Paused** + Retry instead of an endless "Queued"
(nothing re-runs queued jobs without a scheduler). Local Storage was missing the `academy-branding`
bucket (logo/cover upload failed locally only): created with `supabase seed buckets` from `config.toml`.
**Open, by choice:** no rate limit on the demo action (the user said no daily caps in the demo) — any
instructor can spend the shared 50/day quota; `forbidden` vs `not_found` lets a signed-in user tell that
an unguessable course UUID exists.

**Quota:** the free tier is **50 requests/day for the whole key, embeddings included**. Each demo
question = 2 requests (query embedding + answer); ingesting both PDFs ≈ 5. Ingest the day before and
keep live questions to ~15–20. When the quota is gone retrieval falls back to keyword search (slower:
~13 s of retries) and no answer is shown. Adding 10 credits on OpenRouter raises it to 1000/day (paid —
user's decision).
**Update 2026-10-07 night:** the user added $5 (no more): free models stay at 50/day (needs $10 total)
but paid models work. `.env.development.local` now has
`AI_CHAT_MODEL=nvidia/nemotron-3-super-120b-a12b,google/gemini-3.1-flash-lite` (paid, ≈ $0.001/question;
the second is an OpenRouter fallback because nemotron was "rate-limited upstream" 3 of 4 calls that
night). The embedding model has no paid version, so embeddings stay at 50/day; on a daily-quota 429 the
client now fails at once (no retries), so retrieval falls back to keyword search in ~2 s and the paid
chat model still answers. Checked live in the page: Arabic, English and out-of-scope questions all
answered correctly from keyword-only retrieval.
**Update 2026-10-08:** a demo question failed with the "busy or daily limit" message although the quota
was fine (995/1000 left): the slow reasoning model ran past the 35 s timeout while its body was streaming,
which was logged as "non-JSON body". Timeouts now have their own code `model_timeout` (own message, log
says "timed out after 35 s"); other failures log the error name; `model_unavailable` no longer claims a
free model or daily limit. `.env.development.local` now puts `google/gemini-3.1-flash-lite` first
(fast) with nemotron as the fallback.

**Live demo steps** _(obsolete: the demo page is gone; to demo RAG, upload a PDF/PPTX to a course, wait for **AI ready**, then ask the assistant as an enrolled student)_

1. Start Docker Desktop.
2. `supabase start -x realtime,logflare,vector,imgproxy,edge-runtime,supavisor,studio --ignore-health-check`,
   then run `supabase status` until the DB is healthy.
3. Check `.env.development.local` exists (gitignored) with `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (values from
   `supabase status -o env`: `API_URL`, `PUBLISHABLE_KEY`, `SERVICE_ROLE_KEY`) and
   `AI_CHAT_MODEL=nvidia/nemotron-3-super-120b-a12b:free`. `OPENROUTER_API_KEY` comes from `.env.local`.
   **While this file exists, `npm run dev` uses local Supabase**; rename it to go back to the cloud.
4. Stop any other `next dev` of this folder, then `npm run dev` → http://localhost:3000 (the terminal
   should list "Environments: .env.development.local, .env.local").
5. Sign up normally (the user demos with a normal sign-in; no seeded demo account), create an academy
   and a course. The local DB was reset for the main merge (2026-10-07), so it starts empty.
6. Upload: Courses → the course → add the PDF (keep "AI extraction" on). The badge goes Queued →
   Processing → **AI ready** (about 15 s for both samples; the page refreshes itself). If it shows
   **Paused** (quota or provider error), press Retry once the quota is back.
7. Sidebar → **RAG demo** → pick the course card → ask in the chat (one Arabic, one English, one
   cross-language, one out-of-scope). Click a `[n]` to open the sources and jump to that one.
8. Backup if the page or the model fails: `npm run rag:ask -- <courseId> "question"` with
   `RAG_ASK_EMAIL` / `RAG_ASK_PASSWORD` set (prints the top chunks with pages; the courseId is in the
   course page URL).

### Merge of `main` (teammate's quiz + RAG work) ⏳ on branch `merge/main-into-rag-phase1`, not committed

2026-10-07. `main` (f110cbd: local supabase, sidebar redesign, quiz authoring, AI quiz generation)
merged into `feature/rag-phase1` with `--no-commit`; the user tests the site before it is committed.
The teammate built his own ingestion on our Phase 0 contract (same tables, `retrieve.js` untouched).

| His file                                                                    | Kept?               | Why                                                                                                                                                                              |
| --------------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extract/pptx.js` (+ `tests/rag-extract-pptx.test.js`)                      | **kept**            | we had no PPTX extractor                                                                                                                                                         |
| `extract/pdf.js` (`unpdf.extractText`)                                      | dropped             | ours keeps font sizes (headings), repairs Arabic, sniffs bytes, gates OCR                                                                                                        |
| `chunk.js` `chunkBlocks` + `prepare.js`                                     | dropped             | ours detects headings, merges tiny slide sections, never mixes sections                                                                                                          |
| `ingest.js`, `ingestion-repository.js`                                      | dropped (ours kept) | ours guards job writes (`JobLostError`), skips re-embedding unchanged files, keeps the live version on failure, stores short error codes only, stops at a deadline, Paused state |
| `api/rag/worker/route.js`                                                   | dropped (ours kept) | ours: GET + POST, 404 when the secret is unset                                                                                                                                   |
| `queueIngestion` in `courses/actions.js`                                    | dropped             | replaced by our `scheduleIngestion` (`trigger.js`)                                                                                                                               |
| `lib/ai/llm.js` (`chatJson`)                                                | **kept**, adapted   | sends a comma-separated `AI_CHAT_MODEL` as OpenRouter fallbacks (it sent the raw string)                                                                                         |
| quiz authoring/generation, 2 migrations, sidebar redesign, course sub-pages | **kept**            |                                                                                                                                                                                  |

Adaptations: `extractMaterial()` in `extract/index.js` picks PDF or PPTX **by the bytes** (a PPTX renamed
to .pdf is now read); slides become pages whose title line is "larger", so our chunker makes it a heading.
`isPdfCandidate` → `hasExtractor` (pdf, pptx; not .ppt/.key/.odp). AI badge hints mention PowerPoint.
Sidebar: his design + Explore / My learning (students only) + RAG demo (instructors only); the layout
passes both `academy` and `instructor`. Materials moved to `/dashboard/courses/[id]/materials`, so
`maxDuration = 60` was added there. His `buildPptx` test helper moved to `tests/fixtures/pptx.js`.
Migrations: `20261007110000_quiz_authoring` **alters the existing `quizzes` table** (status, duration,
title-length check) and **replaces the SELECT policies on `quizzes` and `quiz_questions`** (students see
published quizzes only). `20261007120000` is data-only (re-queues pdf/pptx marked `no_extractor`; they
get a job from the orphan sweep in `/api/rag/worker`, or when the instructor presses Retry).

### Phase 2 — chatbot ✅ built (status updated 2026-12-15)

The plan below was implemented; the notes on Mastra (2026-11-12) record the final architecture. Two
differences from the plan: the student UI is at `/dashboard/learning/[courseId]/assistant`, and the daily
cap is the only rate limit. Details: `src/services/chatbot-service.js`, `src/mastra/`, `src/app/api/courses/[courseId]/chat/route.js`.

- `POST /api/courses/[courseId]/chat`: auth → zod → enrolled + published + ≥1 ready material
  (else `not_ready`) → daily cap (`CHAT_DAILY_CAP`) → rewrite follow-up into a standalone query →
  pre-retrieve → Mastra agent (`@mastra/core`, `@openrouter/ai-sdk-provider`) with a
  `searchCourseMaterials` tool whose courseId comes from `requestContext`, max 2 steps → NDJSON stream
  (citations, deltas, done) → persist via `after()` with tokens + latency.
- **Mastra (2026-11-12):** every chat call now goes through Mastra (`@mastra/core` 1.82, `src/mastra/`),
  on the first `AI_CHAT_MODEL` (`deepseek/deepseek-v4.1-flash`) via Mastra's built-in OpenRouter provider;
  the rest of the list goes as OpenRouter `models` fallbacks (`src/mastra/model.js`).
  - `course-assistant` agent: streamed by `src/mastra/stream-answer.js` with the same events/errors
    `services/chatbot-service.js` handled. Excerpts are still pre-retrieved, and the agent has the
    planned `searchCourseMaterials` tool (`src/mastra/tools/`): courseId comes from `RequestContext`
    (never a tool argument), retrieval runs under the student's RLS, at most `MAX_SEARCHES` = 2 per
    answer, results fenced and numbered after the given excerpts (`src/mastra/excerpts.js`), so `[n]`
    citations stay exact. `maxSteps` = 3.
  - `study-content` agent: `chatJson` (quiz generation, quiz feedback, flashcards/concepts, study plan)
    and the RAG demo, through `src/mastra/generate-text.js` with per-call instructions.
  - No `@openrouter/ai-sdk-provider` (Mastra bundles it). No client retries (`maxRetries: 0` + a no-retry
    `StreamErrorRetryProcessor`). Mastra storage is in-memory (chats stay in Supabase).
    `MASTRA_TELEMETRY_DISABLED=1`. Mastra forwards `temperature` only for models its registry knows.
    Embeddings still call OpenRouter directly. Tests fake OpenRouter with `tests/fixtures/openrouter.js`.
- Prompt: answer only from context; otherwise refuse and point to the instructor; reply in the
  student's language; cite `[n]`; material fenced as data.
- Student UI at `/dashboard/learning/[courseId]/assistant` (planned as `/dashboard/explore/...`) + a button on the course page: sessions,
  streaming, citation chips → signed URL `#page=N`, all states, RTL.

### Phase 3 — eval + ops ⏳ not started (checked 2026-12-15)

Nothing from this phase exists yet: no `rag-eval/`, no `rag:reindex` script, no `ragTestCases.md`.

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
