/**
 * Public types of the RAG layer — the contract other AI features build on
 * (FR73 key concepts, FR76 flashcards, FR77/FR78 quiz generation, FR79-82 quiz feedback).
 * See docs/rag.md. Changing a field here is a breaking change for teammates.
 *
 * JSDoc only (the repo is JavaScript). Import a type with:
 *   @typedef {import("@/lib/ai/rag/types").RetrievedChunk} RetrievedChunk
 */

/**
 * One passage returned by retrieve(), best first.
 * @typedef {Object} RetrievedChunk
 * @property {string} id               course_chunks.id
 * @property {string} materialId
 * @property {string} materialTitle
 * @property {number} chunkIndex       position inside the material (0-based)
 * @property {string} content          original text — show it, cite it, give it to the LLM
 * @property {number | null} pageStart 1-based PDF page; null when the source has no pages
 * @property {number | null} pageEnd
 * @property {string[]} headingPath    e.g. ["Chapter 2", "2.1 Cell membrane"]; [] if unknown
 * @property {"ar" | "en" | "mixed"} language
 * @property {number} score            fused RRF score (higher = better; only comparable within one call)
 * @property {number | null} vectorScore  cosine similarity, null if only keyword search matched
 * @property {number | null} textScore    ts_rank, null if only vector search matched
 */

/**
 * A numbered source referenced as [n] in an answer.
 * @typedef {Object} Citation
 * @property {number} index            the n in [n], 1-based
 * @property {string} chunkId
 * @property {string} materialId
 * @property {string} materialTitle
 * @property {number | null} pageStart
 * @property {number | null} pageEnd
 * @property {string[]} headingPath
 */

/**
 * Formatted retrieval for prompting.
 * @typedef {Object} CourseContext
 * @property {string} context          numbered blocks "[1] ...", within the token budget
 * @property {Citation[]} citations    same order/numbering as the blocks
 * @property {RetrievedChunk[]} chunks the chunks that made it into the context
 */

/**
 * One chunk inside a Section.
 * @typedef {Object} SectionChunk
 * @property {string} id
 * @property {number} chunkIndex
 * @property {string} content          full chunk text (starts with the overlap from the previous chunk)
 * @property {string} text             content without that overlap — concatenating `text`
 *                                     in order rebuilds the material once, with no duplicates
 * @property {number | null} pageStart
 * @property {number | null} pageEnd
 * @property {number} tokenCount
 */

/**
 * Consecutive chunks of one material that share a heading path, in document order.
 * Used for COVERAGE (concepts, flashcards, quizzes), not similarity.
 * @typedef {Object} Section
 * @property {string[]} headingPath
 * @property {string} title            last heading, or "" when the material has no headings
 * @property {number | null} pageStart
 * @property {number | null} pageEnd
 * @property {string} text             the section's de-duplicated text
 * @property {number} tokenCount
 * @property {SectionChunk[]} chunks
 */

/**
 * AI state of one material, for status badges and "is the course ready" checks.
 * @typedef {Object} MaterialIngestionStatus
 * @property {string} id
 * @property {string} title
 * @property {string} type             course_materials.type
 * @property {boolean} aiEnabled
 * @property {"disabled"|"queued"|"processing"|"ready"|"failed"|"needs_ocr"|"unsupported"} aiStatus
 * @property {string | null} aiError
 * @property {boolean} searchable      a live chunk set exists (true even while a replacement is processing)
 * @property {{ pagesDone: number, pagesTotal: number | null, chunksTotal: number | null } | null} progress
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} CourseIngestionStatus
 * @property {number} ready            AI-enabled materials that are searchable
 * @property {number} total            AI-enabled materials
 * @property {MaterialIngestionStatus[]} materials  every material of the course, in course order
 */

/**
 * Thrown by every public RAG function when the caller may not use it.
 * `reason` uses the same vocabulary as the repositories' { ok: false, reason }.
 */
export class RagAccessError extends Error {
  /** @param {"unauthenticated" | "forbidden" | "not_found" | "archived" | "invalid"} reason */
  constructor(reason) {
    super(`RAG access denied: ${reason}`);
    this.name = "RagAccessError";
    this.reason = reason;
  }
}
