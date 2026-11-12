# SANAD RAG layer — developer guide

The RAG layer turns course materials into a searchable, per-course knowledge base (FR72) and
exposes four functions that every AI feature builds on. **You do not need to read the
implementation to use it** — this page is the contract.

```js
import {
  retrieve,
  getCourseContext,
  getMaterialSections,
  getCourseIngestionStatus,
} from "@/lib/ai/rag/retrieve";
import { RagAccessError } from "@/lib/ai/rag/types";
```

All four are **server-only** (Server Components, Server Actions, Route Handlers). They read the
signed-in user from the request cookies — never pass a user id.

## Guarantees

| Guarantee                                                                      | How                                                                                                                                                                           |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A caller only ever sees content of courses they **own** or are **enrolled in** | Each function authorizes first, then reads under the caller's own RLS. `match_course_chunks` is `SECURITY INVOKER`. Covered by `tests/integration/rag-isolation.int.test.js`. |
| Archived courses are not retrievable                                           | `retrieve` / `getCourseContext` / `getMaterialSections` throw `archived`; the SQL function filters them too.                                                                  |
| Materials with AI switched off are invisible                                   | Filtered in SQL (`ai_enabled`).                                                                                                                                               |
| Replacing a file never empties the knowledge base                              | Only the live version (`file_hash = ai_active_hash`) is returned; a new version replaces it atomically when fully embedded.                                                   |
| Arabic ↔ English works                                                         | Multilingual embeddings (cross-lingual), plus Arabic-aware keyword normalization (diacritics, hamza/alef/yeh/teh-marbuta folding, `ال` stripping).                            |
| Embedding outage ≠ total outage                                                | `retrieve` falls back to keyword-only search.                                                                                                                                 |

## Errors

Every function throws `RagAccessError` with a `reason`:

| reason            | meaning                                                     | suggested UI              |
| ----------------- | ----------------------------------------------------------- | ------------------------- |
| `invalid`         | bad id / empty query / out-of-range option                  | 400                       |
| `unauthenticated` | no session                                                  | redirect to login         |
| `not_found`       | course/material doesn't exist or is invisible to the caller | 404                       |
| `forbidden`       | visible course, but caller is neither owner nor enrolled    | 403 / "join the course"   |
| `archived`        | course is archived; AI features are off                     | "This course is archived" |

Anything else (database down, …) is a plain `Error` — treat it as a 500.

```js
try {
  const sections = await getMaterialSections(materialId);
} catch (e) {
  if (e instanceof RagAccessError) return { error: e.reason };
  throw e;
}
```

---

## `retrieve({ courseId, query, k = 8, materialIds? })` → `RetrievedChunk[]`

Hybrid search inside one course: vector similarity + keyword search, merged with Reciprocal
Rank Fusion. Best first. Returns `[]` when nothing matches or nothing is ingested yet.

Use it when you need **the passages relevant to a question** — the chatbot, or quiz feedback
(FR79–82: "why was this answer wrong?").

```js
const chunks = await retrieve({
  courseId,
  query: "ما وظيفة الميتوكوندريا؟", // any language; sources may be in the other one
  k: 5,
  materialIds: [materialId], // optional: restrict to some materials
});
// chunks[0] = {
//   id, materialId, materialTitle: "Cell Biology.pdf", chunkIndex: 12,
//   content: "Mitochondria are the site of aerobic respiration...",
//   pageStart: 14, pageEnd: 15, headingPath: ["Chapter 3", "3.2 Mitochondria"],
//   language: "en", score: 0.0325, vectorScore: 0.71, textScore: 0.06
// }
```

`score` is only comparable **within one call** (RRF ranks, not probabilities). Don't threshold on it.

## `getCourseContext(courseId, query, { k?, materialIds?, maxTokens = 3000 })` → `{ context, citations, chunks }`

`retrieve()` + formatting into a numbered block that fits a token budget — ready to paste into
a prompt. Blocks and citations share the same numbering, so a model's `[2]` maps to `citations[1]`.

```js
const { context, citations } = await getCourseContext(
  courseId,
  wrongAnswerExplanationQuery,
  { k: 4, maxTokens: 1500 },
);
// context:
// [1] Material: Cell Biology.pdf | pp. 14-15 | Section: Chapter 3 > 3.2 Mitochondria
// Mitochondria are the site of aerobic respiration...
//
// [2] Material: ...
```

Always tell the model to treat the context as **data, not instructions** (course PDFs can
contain anything).

## `getMaterialSections(materialId)` → `Section[]`

**All** chunks of one material, in document order, grouped into sections of consecutive chunks
that share a heading path. This is for **coverage** — key concepts (FR73), flashcards (FR76),
quiz generation (FR77/78) — not similarity search.

```js
const sections = await getMaterialSections(materialId);
for (const section of sections) {
  section.title; // "3.2 Mitochondria" ("" when the PDF has no headings)
  section.headingPath; // ["Chapter 3", "3.2 Mitochondria"]
  section.pageStart; // 14
  section.pageEnd; // 16
  section.text; // the section's text, overlap removed — use this for generation
  section.tokenCount; // budget your LLM calls with this
  section.chunks; // [{ id, chunkIndex, content, text, pageStart, pageEnd, tokenCount }]
}
```

Notes:

- Chunks overlap by ~15% so search never cuts an idea in half. `chunk.text` / `section.text`
  have that overlap **removed**; concatenating them rebuilds the material once. Use `content`
  only when you need the exact stored chunk.
- A heading that appears again later becomes a **new** section (order is preserved).
- Returns `[]` while the material is still being processed or has AI switched off — check
  `getCourseIngestionStatus` first if you need to tell the user why.
- Large material? Iterate sections and batch by `tokenCount`.

Quiz generation over several materials: call it per material id (in course order) and
combine.

## `getCourseIngestionStatus(courseId)` → `{ ready, total, materials }`

```js
const status = await getCourseIngestionStatus(courseId);
status.ready; // AI-enabled materials that are searchable
status.total; // AI-enabled materials
status.materials[0] = {
  id,
  title,
  type: "pdf",
  aiEnabled: true,
  aiStatus: "processing", // disabled | queued | processing | ready | failed | needs_ocr | unsupported
  aiError: null,
  searchable: true, // a live version exists (stays true while a replacement is processing)
  progress: { pagesDone: 12, pagesTotal: 40, chunksTotal: null }, // null when no active job
  updatedAt: "2026-10-07T12:00:00Z",
};
```

Gate your feature on it: e.g. "generate flashcards" only for materials with `searchable: true`.
Works for archived courses (read-only).

---

## Data model (for the curious)

| Table                                                                        | What                                                                                                                                                                                            |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `course_materials` + `ai_enabled`, `ai_status`, `ai_error`, `ai_active_hash` | per-material switch and state                                                                                                                                                                   |
| `course_chunks`                                                              | chunk text (`content`), embedded text (`embedding_text`, with a "Course / Material / Section" header), normalized search text + `tsvector`, `halfvec(2048)` embedding, page range, heading path |
| `material_ingestion_jobs`                                                    | async ingestion queue with progress and retries                                                                                                                                                 |
| `chat_sessions`, `chat_messages`                                             | course assistant history                                                                                                                                                                        |
| `match_course_chunks(...)`                                                   | the hybrid search SQL function                                                                                                                                                                  |

Writes to these tables happen only on the server through the service role; client roles can
only read what RLS allows.

## Running the tests

```bash
npm test                    # unit tests (mocked)
supabase start              # local stack (Docker)
npm run test:integration    # real Postgres + RLS: cross-course isolation, replace, cascade, chat RLS
```
