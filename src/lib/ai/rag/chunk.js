import { countTokens } from "@/lib/ai/tokens";
import { detectLanguage } from "@/lib/ai/rag/normalize";

/**
 * Splits extracted pages into retrieval chunks (FR72).
 *
 * Boundaries, coarsest first: headings (a chunk never spans two sections) -> paragraphs
 * (preferred break once a chunk is mostly full) -> sentences (never cut) -> words (only
 * for a single sentence longer than a chunk). Consecutive chunks of a section overlap by
 * whole trailing sentences (~15%); `overlapChars` tells getMaterialSections() how much of
 * `content` repeats the previous chunk.
 *
 * Pure, no I/O.
 *
 * @typedef {{ text: string, size: number, level?: number }} Line
 * @typedef {{ page: number, lines: Line[] }} Page
 * @typedef {Object} Chunk
 * @property {number} chunkIndex
 * @property {string} content         shown to students and cited
 * @property {string} embeddingText   content + "Course / Material / Section" header
 * @property {number} overlapChars
 * @property {number} pageStart
 * @property {number} pageEnd
 * @property {string[]} headingPath
 * @property {number} tokenCount      tokens of `content`
 * @property {"ar" | "en" | "mixed"} language
 */

const HEADING_MIN_SIZE_RATIO = 1.15;
const HEADING_MAX_CHARS = 120;
const HEADING_MAX_WORDS = 14;
const HEADING_LEVELS = 4;
// "Chapter 3", "Unit 2: Cells", "الفصل الثاني", "الوحدة 4"
// The keyword must be followed by a number or an ordinal, so a wrapped body line such as
// "الوحدة الأساسية للخلية" is not taken for a heading.
const ORDINAL =
  "[0-9٠-٩]+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|" +
  "الأول|الأولى|الثاني|الثانية|الثالث|الثالثة|الرابع|الرابعة|الخامس|الخامسة|السادس|السادسة|" +
  "السابع|السابعة|الثامن|الثامنة|التاسع|التاسعة|العاشر|العاشرة|الحادي|الحادية";
const KEYWORD_HEADING = new RegExp(
  `^(chapter|unit|part|lecture|الفصل|الباب|الوحدة|المحاضرة)\\s+(${ORDINAL})(?=$|[\\s:.\\-–])(\\s*[:.\\-–])?(\\s+\\S+){0,4}$`,
  "i",
);
const SENTENCE_END = /[.!?؟؛:]$/;
// Includes the private-use bullets Word exports emit (U+F0B7, U+F0A7).
const BULLET = /^([•●▪◦■□○✓➢►*\-–]|\d{1,2}[.)-]|[a-zأ-ي][.)-])\s/i;
// A chunk this full breaks at the next paragraph rather than splitting it.
const PARAGRAPH_BREAK_FILL = 0.6;

const ABBREVIATIONS = new Set([
  "e.g",
  "i.e",
  "etc",
  "vs",
  "dr",
  "mr",
  "mrs",
  "ms",
  "prof",
  "fig",
  "no",
  "st",
  "al",
]);

/** @param {string} text @returns {string[]} */
export function splitSentences(text) {
  const out = [];
  for (const para of String(text ?? "").split(/\n+/)) {
    let start = 0;
    const terminator = /[.!?؟؛]+(?=\s)/g;
    let m;
    while ((m = terminator.exec(para))) {
      if (m[0] === ".") {
        const word = para.slice(start, m.index).split(/\s+/).at(-1) ?? "";
        const singleLetter = /^\p{L}$/u.test(word);
        // "2. Second point": a list number that starts the sentence.
        const listNumber = /^[0-9٠-٩]{1,3}$/.test(
          para.slice(start, m.index).trim(),
        );
        if (singleLetter || listNumber || ABBREVIATIONS.has(word.toLowerCase()))
          continue;
      }
      const end = m.index + m[0].length;
      out.push(para.slice(start, end).trim());
      start = end;
    }
    out.push(para.slice(start).trim());
  }
  return out.filter(Boolean);
}

/** Most common font size, weighted by text length: the body text size. */
function bodySize(pages) {
  const weights = new Map();
  for (const { lines } of pages)
    for (const l of lines)
      weights.set(l.size, (weights.get(l.size) ?? 0) + l.text.length);
  let best = 0;
  let bestWeight = -1;
  for (const [size, w] of weights)
    if (w > bestWeight) [best, bestWeight] = [size, w];
  return best;
}

const headingShaped = (text) =>
  text.length <= HEADING_MAX_CHARS &&
  text.split(/\s+/).length <= HEADING_MAX_WORDS &&
  !/[.!?؟؛,،]$/.test(text) &&
  /\p{L}/u.test(text);

/**
 * Marks heading lines with `level` (0 = top). A heading is a short line in a larger font
 * than the body, or a "Chapter N" / "الفصل ..." line.
 * @param {Page[]} pages
 * @returns {Page[]}
 */
export function detectHeadings(pages) {
  const body = bodySize(pages);
  const bySize = (l) => body > 0 && l.size >= body * HEADING_MIN_SIZE_RATIO;
  const sizes = [
    ...new Set(
      pages.flatMap((p) =>
        p.lines
          .filter((l) => headingShaped(l.text) && bySize(l))
          .map((l) => l.size),
      ),
    ),
  ].sort((a, b) => b - a);

  return pages.map((p) => ({
    ...p,
    lines: p.lines.map((l) => {
      if (!headingShaped(l.text)) return l;
      if (KEYWORD_HEADING.test(l.text)) return { ...l, level: 0 };
      if (bySize(l))
        return {
          ...l,
          level: Math.min(sizes.indexOf(l.size), HEADING_LEVELS - 1),
        };
      return l;
    }),
  }));
}

/**
 * Groups body text into sections under their heading path. Section text keeps paragraph
 * breaks as "\n"; `segments` maps character offsets back to pages.
 */
function buildSections(pages) {
  const sections = [];
  let path = [];
  let section = null;
  let lastWasHeading = false;

  for (const { page, lines } of detectHeadings(pages)) {
    for (const l of lines) {
      if (l.level != null) {
        const wrapped =
          lastWasHeading &&
          section &&
          !section.text &&
          path.length === l.level + 1 &&
          path[l.level].length + l.text.length < HEADING_MAX_CHARS;
        if (wrapped) {
          // A heading wrapped over two lines.
          path[l.level] = `${path[l.level]} ${l.text}`;
        } else {
          path = [...path.slice(0, l.level), l.text];
        }
        section = { headingPath: [...path], text: "", segments: [] };
        sections.push(section);
        lastWasHeading = true;
        continue;
      }
      lastWasHeading = false;
      if (!section) {
        section = { headingPath: [], text: "", segments: [] };
        sections.push(section);
      }
      if (section.text) {
        const newParagraph =
          SENTENCE_END.test(section.text) || BULLET.test(l.text);
        section.text += newParagraph ? "\n" : " ";
      }
      section.segments.push({ start: section.text.length, page });
      section.text += l.text;
    }
  }
  return sections
    .filter((s) => s.text)
    .map((s) => ({ ...s, headingPath: s.headingPath.filter(Boolean) }));
}

function pageAt(segments, offset) {
  let page = segments[0].page;
  for (const s of segments) {
    if (s.start > offset) break;
    page = s.page;
  }
  return page;
}

const joinText = (pieces) => pieces.map((p) => p.text).join(" ");

/** "Chapter_4_v8.0_r1.pdf" -> "Chapter 4 v8.0 r1": file-name noise hurts every embedding. */
const displayTitle = (title) =>
  String(title ?? "")
    .replace(/\.(pdf|docx?|pptx?)$/i, "")
    .replace(/_+/g, " ")
    .trim();

// Token count of joined pieces without re-encoding: per-piece counts plus one per join
// (a join can merge two tokens, never add more than one). Over-estimates slightly, so a
// chunk never exceeds the budget.
const estimate = (pieces) =>
  pieces.reduce((sum, p) => sum + p.tokens, 0) + Math.max(0, pieces.length - 1);

/** Splits text longer than `limit` tokens on word boundaries (characters as a last resort). */
function hardWrap(text, limit) {
  const parts = [];
  let current = "";
  for (const word of text.split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word;
    if (countTokens(candidate) <= limit) {
      current = candidate;
      continue;
    }
    if (current) parts.push(current);
    current = word;
    while (countTokens(current) > limit) {
      let cut = current.length;
      while (cut > 1 && countTokens(current.slice(0, cut)) > limit)
        cut = Math.floor(cut * 0.8);
      parts.push(current.slice(0, cut));
      current = current.slice(cut);
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** Sentence pieces of a section with their pages; paragraph ends are flagged. */
function sectionPieces(section, pieceLimit) {
  const pieces = [];
  let cursor = 0;
  for (const paragraph of section.text.split("\n")) {
    const sentences = splitSentences(paragraph);
    sentences.forEach((sentence, i) => {
      const start = section.text.indexOf(sentence, cursor);
      cursor = start + sentence.length;
      const pageStart = pageAt(section.segments, start);
      const pageEnd = pageAt(section.segments, cursor - 1);
      const parts =
        countTokens(sentence) > pieceLimit
          ? hardWrap(sentence, pieceLimit)
          : [sentence];
      parts.forEach((text, j) =>
        pieces.push({
          text,
          tokens: countTokens(text),
          pageStart,
          pageEnd,
          paragraphStart: i === 0 && j === 0,
          paragraphEnd: i === sentences.length - 1 && j === parts.length - 1,
        }),
      );
    });
  }
  return pieces;
}

/** Trailing whole sentences of `pieces` within `budget` tokens (last words as a fallback). */
function overlapTail(pieces, budget) {
  const tail = [];
  for (let i = pieces.length - 1; i >= 0; i--) {
    if (estimate([pieces[i], ...tail]) > budget) break;
    tail.unshift(pieces[i]);
  }
  if (tail.length || !pieces.length) return tail;

  const last = pieces.at(-1);
  const words = last.text.split(" ");
  let text = "";
  for (let i = words.length - 1; i > 0; i--) {
    const candidate = words.slice(i).join(" ");
    if (countTokens(candidate) > budget) break;
    text = candidate;
  }
  return text
    ? [{ ...last, text, tokens: countTokens(text), paragraphStart: false }]
    : [];
}

/**
 * @param {{ pages: Page[], courseTitle: string, materialTitle: string,
 *   maxTokens?: number, overlap?: number }} input
 * @returns {Chunk[]}
 */
export function chunkDocument({
  pages,
  courseTitle,
  materialTitle,
  maxTokens = 500,
  overlap = 0.15,
}) {
  const overlapBudget = Math.floor(maxTokens * overlap);
  const pieceLimit = maxTokens - overlapBudget;
  /** @type {Chunk[]} */
  const chunks = [];

  const emit = (pieces, overlapCount, headingPath) => {
    const content = joinText(pieces);
    const header = [
      `Course: ${courseTitle}`,
      `Material: ${displayTitle(materialTitle)}`,
      ...(headingPath.length ? [`Section: ${headingPath.join(" > ")}`] : []),
    ].join("\n");
    chunks.push({
      chunkIndex: chunks.length,
      content,
      embeddingText: `${header}\n\n${content}`,
      overlapChars: overlapCount
        ? joinText(pieces.slice(0, overlapCount)).length + 1
        : 0,
      pageStart: Math.min(...pieces.map((p) => p.pageStart)),
      pageEnd: Math.max(...pieces.map((p) => p.pageEnd)),
      headingPath,
      tokenCount: countTokens(content),
      language: detectLanguage(content),
    });
  };

  for (const section of buildSections(pages)) {
    const pieces = sectionPieces(section, pieceLimit);
    let current = [];
    let overlapCount = 0;

    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      if (current.length > overlapCount) {
        let flush = estimate([...current, piece]) > maxTokens;
        if (
          !flush &&
          piece.paragraphStart &&
          estimate(current) >= maxTokens * PARAGRAPH_BREAK_FILL
        ) {
          let end = i;
          while (end < pieces.length - 1 && !pieces[end].paragraphEnd) end++;
          flush =
            estimate([...current, ...pieces.slice(i, end + 1)]) > maxTokens;
        }
        if (flush) {
          emit(current, overlapCount, section.headingPath);
          current = overlapTail(current, overlapBudget);
          if (estimate([...current, piece]) > maxTokens) current = [];
          overlapCount = current.length;
        }
      }
      current.push(piece);
    }
    if (current.length > overlapCount)
      emit(current, overlapCount, section.headingPath);
  }
  return chunks;
}
