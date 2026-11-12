import { z } from "zod";
import { getAiConfig } from "@/lib/ai/config";
import { getEmbeddingProvider, toVectorLiteral } from "@/lib/ai/embeddings";
import { countTokens } from "@/lib/ai/tokens";
import { toQueryText } from "@/lib/ai/rag/normalize";
import { RagAccessError } from "@/lib/ai/rag/types";
import {
  getCourseAccess,
  getMaterialAccess,
  matchCourseChunks,
  listLiveMaterialChunks,
  listMaterialAiStatus,
} from "@/repositories/rag-repository";

/**
 * Public retrieval interface of SANAD's RAG layer (FR72-FR82). Documented in docs/rag.md.
 *
 * Server-only. Every function:
 *   1. validates its input (RagAccessError "invalid"),
 *   2. authorizes the signed-in caller — course owner or enrolled student — before it
 *      touches any chunk (RagAccessError "unauthenticated" | "not_found" | "forbidden" | "archived"),
 *   3. reads under the caller's own RLS, so even a bug above cannot leak another course.
 *
 * @typedef {import("@/lib/ai/rag/types").RetrievedChunk} RetrievedChunk
 * @typedef {import("@/lib/ai/rag/types").Citation} Citation
 * @typedef {import("@/lib/ai/rag/types").CourseContext} CourseContext
 * @typedef {import("@/lib/ai/rag/types").Section} Section
 * @typedef {import("@/lib/ai/rag/types").CourseIngestionStatus} CourseIngestionStatus
 */

if (typeof window !== "undefined") {
  throw new Error(
    "lib/ai/rag/retrieve.js was imported in the browser — never do this.",
  );
}

const DEFAULT_K = 8;
const DEFAULT_CONTEXT_TOKENS = 3000;
const uuid = z.string().uuid();

const retrieveSchema = z.object({
  courseId: uuid,
  query: z.string().trim().min(1).max(4000),
  k: z.number().int().min(1).max(50).optional(),
  materialIds: z.array(uuid).max(100).optional(),
});

function parse(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new RagAccessError("invalid");
  return parsed.data;
}

function configOr(key, fallback) {
  try {
    return getAiConfig()[key];
  } catch {
    return fallback;
  }
}

async function authorizeCourse(courseId, { allowArchived = false } = {}) {
  const access = await getCourseAccess(courseId);
  if (!access.ok) throw new RagAccessError(access.reason);
  if (!allowArchived && access.course.status === "archived")
    throw new RagAccessError("archived");
  return access;
}

/** @returns {RetrievedChunk} */
function toRetrievedChunk(row) {
  return {
    id: row.id,
    materialId: row.material_id,
    materialTitle: row.material_title,
    chunkIndex: row.chunk_index,
    content: row.content,
    pageStart: row.page_start ?? null,
    pageEnd: row.page_end ?? null,
    headingPath: row.heading_path ?? [],
    language: row.language,
    score: Number(row.rrf_score),
    vectorScore: row.vector_score == null ? null : Number(row.vector_score),
    textScore: row.text_score == null ? null : Number(row.text_score),
  };
}

/**
 * Hybrid search (vector + keyword, fused with RRF) inside ONE course.
 *
 * The query is embedded for semantic search and normalized (Arabic folding, stopwords) for
 * keyword search. If the embedding provider is down, it degrades to keyword-only search
 * instead of failing.
 *
 * @param {{ courseId: string, query: string, k?: number, materialIds?: string[] }} params
 * @returns {Promise<RetrievedChunk[]>} best first; [] when nothing matches or nothing is ingested yet
 * @throws {RagAccessError}
 */
export async function retrieve(params) {
  const { courseId, query, k, materialIds } = parse(retrieveSchema, params);
  const access = await authorizeCourse(courseId);

  let embedding = null;
  try {
    embedding = toVectorLiteral(await getEmbeddingProvider().embedQuery(query));
  } catch (error) {
    console.warn(
      "[rag] query embedding failed; falling back to keyword search:",
      error?.message,
    );
  }

  const result = await matchCourseChunks(access.supabase, {
    courseId,
    embedding,
    queryText: toQueryText(query),
    k: k ?? configOr("RAG_TOP_K", DEFAULT_K),
    materialIds,
  });
  if (!result.ok)
    throw new Error(
      `[rag] retrieval failed: ${result.error?.message ?? result.reason}`,
    );
  return result.rows.map(toRetrievedChunk);
}

function pageLabel(chunk) {
  if (chunk.pageStart == null) return "";
  return chunk.pageEnd && chunk.pageEnd !== chunk.pageStart
    ? `pp. ${chunk.pageStart}-${chunk.pageEnd}`
    : `p. ${chunk.pageStart}`;
}

/** One excerpt as the model sees it: "[n] Material: … | p. 4 | Section: …" + its text. */
export function contextBlock(chunk, index) {
  const meta = [
    `Material: ${chunk.materialTitle}`,
    pageLabel(chunk),
    chunk.headingPath.length ? `Section: ${chunk.headingPath.join(" > ")}` : "",
  ].filter(Boolean);
  return `[${index}] ${meta.join(" | ")}\n${chunk.content}`;
}

/** @returns {import("@/lib/ai/rag/types").Citation} */
export function citationFor(chunk, index) {
  return {
    index,
    chunkId: chunk.id,
    materialId: chunk.materialId,
    materialTitle: chunk.materialTitle,
    pageStart: chunk.pageStart,
    pageEnd: chunk.pageEnd,
    headingPath: chunk.headingPath,
  };
}

/**
 * Numbers chunks as [1], [2], ... and keeps adding them (best first) while they fit in the
 * token budget. The first chunk is always included so a tiny budget still yields context.
 * Pure — exported for tests.
 * @param {RetrievedChunk[]} chunks
 * @param {number} maxTokens
 * @returns {CourseContext}
 */
export function formatContext(chunks, maxTokens) {
  const blocks = [];
  const citations = [];
  const used = [];
  let tokens = 0;

  for (const chunk of chunks) {
    const index = blocks.length + 1;
    const block = contextBlock(chunk, index);
    const cost = countTokens(block);
    if (blocks.length && tokens + cost > maxTokens) break;

    blocks.push(block);
    tokens += cost;
    used.push(chunk);
    citations.push(citationFor(chunk, index));
  }

  return { context: blocks.join("\n\n"), citations, chunks: used };
}

/**
 * retrieve() + formatting into a numbered context block for an LLM prompt.
 * @param {string} courseId
 * @param {string} query
 * @param {{ k?: number, materialIds?: string[], maxTokens?: number }} [opts]
 * @returns {Promise<CourseContext>}
 * @throws {RagAccessError}
 */
export async function getCourseContext(courseId, query, opts = {}) {
  const maxTokens = z
    .number()
    .int()
    .min(100)
    .max(100_000)
    .optional()
    .safeParse(opts.maxTokens);
  if (!maxTokens.success) throw new RagAccessError("invalid");
  const chunks = await retrieve({
    courseId,
    query,
    k: opts.k,
    materialIds: opts.materialIds,
  });
  return formatContext(
    chunks,
    maxTokens.data ?? configOr("RAG_CONTEXT_TOKENS", DEFAULT_CONTEXT_TOKENS),
  );
}

/**
 * Groups ordered chunks into sections of consecutive chunks sharing a heading path.
 * Pure — exported for tests.
 * @returns {Section[]}
 */
export function buildSections(rows) {
  /** @type {Section[]} */
  const sections = [];
  let current = null;
  let currentKey = null;

  for (const row of rows) {
    const headingPath = row.heading_path ?? [];
    const key = JSON.stringify(headingPath);
    const text = row.content
      .slice(Math.min(row.overlap_chars ?? 0, row.content.length))
      .trim();
    const chunk = {
      id: row.id,
      chunkIndex: row.chunk_index,
      content: row.content,
      text,
      pageStart: row.page_start ?? null,
      pageEnd: row.page_end ?? null,
      tokenCount: row.token_count ?? 0,
    };

    if (!current || key !== currentKey) {
      current = {
        headingPath,
        title: headingPath.at(-1) ?? "",
        pageStart: chunk.pageStart,
        pageEnd: chunk.pageEnd,
        text: "",
        tokenCount: 0,
        chunks: [],
      };
      currentKey = key;
      sections.push(current);
    }
    current.chunks.push(chunk);
    current.pageStart ??= chunk.pageStart;
    if (chunk.pageEnd != null)
      current.pageEnd = Math.max(current.pageEnd ?? 0, chunk.pageEnd);
    current.text = current.text ? `${current.text}\n${text}` : text;
    current.tokenCount += chunk.tokenCount;
  }
  return sections;
}

/**
 * ALL live chunks of one material, in document order, grouped by heading — for full
 * coverage (key concepts, flashcards, quiz generation). Not a similarity search.
 * @param {string} materialId
 * @returns {Promise<Section[]>} [] while the material is not ingested or AI is switched off
 * @throws {RagAccessError}
 */
export async function getMaterialSections(materialId) {
  const id = parse(uuid, materialId);
  const access = await getMaterialAccess(id);
  if (!access.ok) throw new RagAccessError(access.reason);
  if (access.course.status === "archived") throw new RagAccessError("archived");

  const result = await listLiveMaterialChunks(access.supabase, id);
  if (!result.ok) throw new RagAccessError(result.reason);
  return buildSections(result.chunks);
}

/**
 * AI ingestion state of a course: how many AI-enabled materials are searchable, plus a
 * per-material status for badges. Works for archived courses too (read-only info).
 * @param {string} courseId
 * @returns {Promise<CourseIngestionStatus>}
 * @throws {RagAccessError}
 */
export async function getCourseIngestionStatus(courseId) {
  const id = parse(uuid, courseId);
  const access = await authorizeCourse(id, { allowArchived: true });
  const result = await listMaterialAiStatus(access.supabase, id);
  if (!result.ok) throw new Error("[rag] could not read ingestion status");

  const jobs = new Map(result.jobs.map((j) => [j.material_id, j]));
  const materials = result.materials.map((m) => {
    const job = jobs.get(m.id);
    return {
      id: m.id,
      title: m.title || m.file_url.split("/").pop(),
      type: m.type,
      aiEnabled: m.ai_enabled,
      aiStatus: m.ai_status,
      aiError: m.ai_error,
      searchable: Boolean(m.ai_enabled && m.ai_active_hash),
      progress: job
        ? {
            pagesDone: job.pages_done ?? 0,
            pagesTotal: job.pages_total,
            chunksTotal: job.chunks_total,
          }
        : null,
      updatedAt: m.ai_updated_at,
    };
  });
  const enabled = materials.filter((m) => m.aiEnabled);
  return {
    ready: enabled.filter((m) => m.searchable).length,
    total: enabled.length,
    materials,
  };
}
