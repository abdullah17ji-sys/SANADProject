import { citationFor } from "@/lib/ai/rag/retrieve";

/**
 * The numbered course excerpts of one answer. It starts with the excerpts retrieved before the
 * agent runs ([1]..[n]); excerpts its search tool finds later get the next numbers, and a chunk
 * already shown keeps its number. So every [n] in the answer maps to exactly one source.
 */
export class ExcerptRegistry {
  #byChunk = new Map();
  /** @type {import("@/lib/ai/rag/types").Citation[]} */
  citations = [];
  searches = 0;

  /** @param {import("@/lib/ai/rag/types").Citation[]} initial numbered 1..n */
  constructor(initial = []) {
    for (const citation of initial) {
      this.citations.push(citation);
      if (citation.chunkId) this.#byChunk.set(citation.chunkId, citation.index);
    }
  }

  /** The chunk's excerpt number, assigning the next one if it is new. */
  number(chunk) {
    const known = this.#byChunk.get(chunk.id);
    if (known) return known;
    const index = this.citations.length + 1;
    this.citations.push(citationFor(chunk, index));
    this.#byChunk.set(chunk.id, index);
    return index;
  }
}
