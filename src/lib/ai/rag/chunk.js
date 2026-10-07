import { countTokens } from "@/lib/ai/tokens";
import { cleanText, detectLanguage } from "@/lib/ai/rag/normalize";

/**
 * @typedef {Object} Block
 * @property {string} text
 * @property {number | null} [pageStart]
 * @property {number | null} [pageEnd]
 * @property {string[]} [headingPath]
 */

/**
 * @typedef {Object} Chunk
 * @property {number} chunkIndex
 * @property {string} content
 * @property {number | null} pageStart
 * @property {number | null} pageEnd
 * @property {string[]} headingPath
 * @property {number} tokenCount
 * @property {number} overlapChars  leading characters of `content` repeated from the previous chunk
 * @property {"ar" | "en" | "mixed"} language
 */

const DEFAULTS = { maxTokens: 500, overlap: 0.15, minTokens: 100 };
const BLOCK_JOINER = "\n\n";

const SENTENCE_BOUNDARY = /(?<=[.!?؟؛]["'”’)\]]*\s+)|(?<=\n)/u;

/** Pieces that rebuild `text` exactly, each at most `max` tokens. */
function toAtoms(text, max) {
  const atoms = [];
  for (const piece of text.split(SENTENCE_BOUNDARY)) {
    if (!piece) continue;
    if (!piece.trim() && atoms.length) {
      atoms[atoms.length - 1] += piece;
      continue;
    }
    if (countTokens(piece) <= max) {
      atoms.push(piece);
      continue;
    }
    let current = "";
    for (const word of piece.split(/(?<=\s)/u)) {
      if (current && countTokens(current + word) > max) {
        atoms.push(current);
        current = "";
      }
      current += word;
    }
    if (current) atoms.push(current);
  }
  return atoms;
}

/** Splits one oversized text into overlapping pieces. @returns {{content: string, overlapChars: number}[]} */
function splitLong(text, { maxTokens, overlap }) {
  const atoms = toAtoms(text, maxTokens);
  const overlapBudget = Math.floor(maxTokens * overlap);
  const pieces = [];
  let current = [];
  let currentTokens = 0;
  let carried = 0;

  const flush = () => {
    const overlapChars = current.slice(0, carried).join("").length;
    pieces.push({ content: current.join(""), overlapChars });
  };

  for (const atom of atoms) {
    const t = countTokens(atom);
    if (current.length > carried && currentTokens + t > maxTokens) {
      flush();
      const tail = [];
      let tailTokens = 0;
      for (let i = current.length - 1; i >= 0; i--) {
        const at = countTokens(current[i]);
        if (tailTokens + at > overlapBudget) break;
        tail.unshift(current[i]);
        tailTokens += at;
      }
      while (tail.length && tailTokens + t > maxTokens) {
        tailTokens -= countTokens(tail.shift());
      }
      current = tail;
      carried = tail.length;
      currentTokens = tailTokens;
    }
    current.push(atom);
    currentTokens += t;
  }
  if (current.length > carried) flush();
  return pieces;
}

/**
 * @param {Block[]} blocks
 * @param {{ maxTokens?: number, overlap?: number, minTokens?: number }} [options]
 * @returns {Chunk[]}
 */
export function chunkBlocks(blocks, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const items = [];

  for (const block of blocks) {
    const text = cleanText(block.text);
    if (!text) continue;
    const base = {
      pageStart: block.pageStart ?? null,
      pageEnd: block.pageEnd ?? block.pageStart ?? null,
      headingPath: block.headingPath ?? [],
    };
    const tokens = countTokens(text);
    if (tokens <= opts.maxTokens) {
      items.push({
        ...base,
        content: text,
        tokens,
        overlapChars: 0,
        mergeable: true,
      });
      continue;
    }
    for (const piece of splitLong(text, opts)) {
      items.push({
        ...base,
        content: piece.content.trim(),
        tokens: countTokens(piece.content),
        overlapChars: Math.min(piece.overlapChars, piece.content.trim().length),
        mergeable: false,
      });
    }
  }

  const merged = [];
  for (const item of items) {
    const last = merged[merged.length - 1];
    const joinTokens = countTokens(BLOCK_JOINER);
    if (
      last?.mergeable &&
      item.mergeable &&
      last.tokens < opts.minTokens &&
      last.tokens + joinTokens + item.tokens <= opts.maxTokens
    ) {
      last.content += BLOCK_JOINER + item.content;
      last.tokens += joinTokens + item.tokens;
      last.pageEnd = item.pageEnd ?? last.pageEnd;
      continue;
    }
    merged.push({ ...item });
  }

  return merged.map((m, chunkIndex) => ({
    chunkIndex,
    content: m.content,
    pageStart: m.pageStart,
    pageEnd: m.pageEnd,
    headingPath: m.headingPath,
    tokenCount: countTokens(m.content),
    overlapChars: m.overlapChars,
    language: detectLanguage(m.content),
  }));
}
