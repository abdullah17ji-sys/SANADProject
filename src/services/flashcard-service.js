import { chatJson, LlmError } from "@/lib/ai/llm";
import { getMaterialSections } from "@/lib/ai/rag/retrieve";
import { RagAccessError } from "@/lib/ai/rag/types";
import { sectionsToUnits, selectCoverage } from "@/lib/quizzes/generate";
import {
  CONCEPT_LIMITS,
  buildConceptMessages,
  conceptOutputSchema,
  normalizeConcepts,
  pagesOf,
  studyOrder,
} from "@/lib/ai/concepts";
import { getCourseAccess } from "@/repositories/rag-repository";
import {
  MAX_CONCEPT_ATTEMPTS,
  claimConceptSet,
  failConceptSet,
  getCourseDeck,
  resetReviews,
  saveConceptSet,
  saveReview,
} from "@/repositories/flashcard-repository";

/**
 * Flashcard service (FR53 access flashcards, FR73 key concepts, FR76 generate flashcards).
 *
 * Concepts are generated once per material version and shared by the whole course, so the
 * model is called once per file, not once per student. Generation is lazy: the first visit
 * to the deck after a material becomes AI-ready starts it in the background.
 */

const STALE_MS = 3 * 60 * 1000;
// Materials generated per background run (each is one model call of up to ~60 s).
const PER_RUN = 2;

export const defaultDeps = {
  getCourseAccess,
  getCourseDeck,
  getMaterialSections,
  claimConceptSet,
  saveConceptSet,
  failConceptSet,
  saveReview,
  resetReviews,
  chatJson,
  now: () => Date.now(),
};

/**
 * Pure: the deck from raw rows.
 * Material states: ready | pending (will be generated) | failed | unavailable (not AI-readable).
 */
export function buildDeck(raw, now = Date.now()) {
  const sets = new Map(raw.sets.map((s) => [s.material_id, s]));
  const reviews = new Map(raw.reviews.map((r) => [r.concept_id, r.status]));
  const materials = [];
  const cards = [];

  for (const m of raw.materials) {
    const readable = m.aiEnabled && Boolean(m.activeHash);
    const set = sets.get(m.id);
    const current = set && set.source_hash === m.activeHash;
    let state = "unavailable";
    if (readable) {
      if (current && set.status === "ready") state = "ready";
      else if (
        current &&
        set.status === "failed" &&
        set.attempts >= MAX_CONCEPT_ATTEMPTS
      )
        state = "failed";
      else if (
        current &&
        set.status === "generating" &&
        now - new Date(set.updated_at).getTime() < STALE_MS
      )
        state = "generating";
      else state = "pending";
    }

    const own = readable
      ? raw.concepts.filter(
          (c) => c.material_id === m.id && c.source_hash === m.activeHash,
        )
      : [];
    for (const c of own) {
      cards.push({
        id: c.id,
        materialId: m.id,
        materialTitle: m.title,
        term: c.term,
        question: c.question,
        explanation: c.explanation,
        page: c.page_start ?? null,
        status: reviews.get(c.id) ?? null,
      });
    }
    // Materials the AI can't read never get cards; keep them out of the deck's filters.
    if (readable)
      materials.push({ id: m.id, title: m.title, state, count: own.length });
  }

  const known = cards.filter((c) => c.status === "known").length;
  const review = cards.filter((c) => c.status === "review").length;
  return {
    materials,
    cards: studyOrder(cards),
    stats: {
      total: cards.length,
      known,
      review,
      unseen: cards.length - known - review,
    },
    preparing: materials.filter(
      (m) => m.state === "pending" || m.state === "generating",
    ).length,
    waitingForMaterial: raw.materials.some((m) => m.aiEnabled && !m.activeHash),
  };
}

/** The deck for the page. Owners see it as a preview (their marks aren't saved). */
export async function getFlashcardDeck(courseId, deps = defaultDeps) {
  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return access;
  const raw = await deps.getCourseDeck(courseId);
  if (!raw.ok) return raw;
  return {
    ok: true,
    preview: access.role === "owner",
    archived: access.course.status === "archived",
    ...buildDeck(raw, deps.now()),
  };
}

/** Generates the concepts of one material version. Pure orchestration over deps. */
async function generateForMaterial({ courseId, material }, deps) {
  const claim = await deps.claimConceptSet({
    materialId: material.id,
    courseId,
    sourceHash: material.activeHash,
    now: deps.now(),
  });
  if (!claim.ok || !claim.claimed) return "skipped";

  try {
    const sections = await deps.getMaterialSections(material.id);
    const units = selectCoverage(
      sectionsToUnits(sections),
      CONCEPT_LIMITS.contextTokens,
    );
    if (!units.length) {
      await deps.saveConceptSet({
        materialId: material.id,
        courseId,
        sourceHash: material.activeHash,
        concepts: [],
      });
      return "empty";
    }
    const { system, user } = buildConceptMessages({
      title: material.title,
      units,
    });
    const output = await deps.chatJson({
      system,
      user,
      schema: conceptOutputSchema,
      temperature: 0.3,
    });
    const concepts = normalizeConcepts(output.concepts, {
      pages: pagesOf(units),
    });
    if (!concepts.length) throw new LlmError("invalid_output");
    const saved = await deps.saveConceptSet({
      materialId: material.id,
      courseId,
      sourceHash: material.activeHash,
      concepts,
    });
    if (!saved.ok) throw new Error("save_failed");
    return "ready";
  } catch (error) {
    const code =
      error instanceof LlmError
        ? error.reason
        : error instanceof RagAccessError
          ? error.reason
          : "internal_error";
    console.error(
      "[flashcards] generation failed:",
      material.id,
      error?.message,
    );
    await deps.failConceptSet({
      materialId: material.id,
      sourceHash: material.activeHash,
      code,
    });
    return "failed";
  }
}

/**
 * Generates concepts for materials that don't have them yet (up to PER_RUN per call).
 * Callers run it in after(); it authorizes the user for the course first.
 * @returns {Promise<{ ok: true, results: string[] } | { ok: false, reason: string }>}
 */
export async function prepareFlashcards(courseId, deps = defaultDeps) {
  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return access;
  if (access.course.status === "archived")
    return { ok: false, reason: "archived" };
  const raw = await deps.getCourseDeck(courseId);
  if (!raw.ok) return raw;

  const deck = buildDeck(raw, deps.now());
  const pendingIds = new Set(
    deck.materials.filter((m) => m.state === "pending").map((m) => m.id),
  );
  const todo = raw.materials
    .filter((m) => pendingIds.has(m.id))
    .slice(0, PER_RUN);

  const results = [];
  for (const material of todo) {
    results.push(await generateForMaterial({ courseId, material }, deps));
  }
  return { ok: true, results };
}

/** "Got it" / "Review again" for the caller. Students only. */
export async function markFlashcard(
  { courseId, conceptId, status },
  deps = defaultDeps,
) {
  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return access;
  if (access.role !== "student") return { ok: false, reason: "forbidden" };
  return deps.saveReview({ courseId, conceptId, status });
}

export async function restartFlashcards(courseId, deps = defaultDeps) {
  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return access;
  if (access.role !== "student") return { ok: false, reason: "forbidden" };
  return deps.resetReviews(courseId);
}
