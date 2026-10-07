import { chatJson, LlmError } from "@/lib/ai/llm";
import { getAiConfig } from "@/lib/ai/config";
import {
  getCourseIngestionStatus,
  getMaterialSections,
} from "@/lib/ai/rag/retrieve";
import { RagAccessError } from "@/lib/ai/rag/types";
import {
  GENERATION_LIMITS,
  buildMessages,
  modelOutputSchema,
  normalizeQuestions,
  sectionsToUnits,
  selectCoverage,
} from "@/lib/quizzes/generate";
import {
  addQuestion,
  getQuiz,
  markQuizAiGenerated,
} from "@/repositories/quiz-repository";

const defaultDeps = {
  getQuiz,
  addQuestion,
  markQuizAiGenerated,
  getCourseIngestionStatus,
  getMaterialSections,
  chatJson,
  contextTokens: () => GENERATION_LIMITS.contextTokens,
};

/**
 * Generates questions for a quiz from the ingested (RAG) content of its course materials
 * and saves them to the quiz. The quiz stays a draft for the instructor to review.
 * Everything runs under the caller's session, so RLS decides what they can read and write.
 * @returns {Promise<{ ok: true, added: number } | { ok: false, reason: string }>}
 */
export async function generateQuizQuestions(settings, deps = defaultDeps) {
  const { quizId, materialIds, count, type, difficulty } = settings;

  const quiz = await deps.getQuiz(quizId);
  if (!quiz) return { ok: false, reason: "not_found" };

  try {
    // Only materials of THIS quiz's course that are already ingested.
    const status = await deps.getCourseIngestionStatus(quiz.courseId);
    const ready = new Set(
      status.materials.filter((m) => m.searchable).map((m) => m.id),
    );
    const chosen = status.materials.filter(
      (m) => materialIds.includes(m.id) && ready.has(m.id),
    );
    if (chosen.length !== materialIds.length) {
      return { ok: false, reason: "not_ready" };
    }

    const perMaterial = Math.floor(deps.contextTokens() / chosen.length);
    const materials = [];
    for (const material of chosen) {
      const sections = await deps.getMaterialSections(material.id);
      const units = selectCoverage(sectionsToUnits(sections), perMaterial);
      if (units.length) materials.push({ title: material.title, units });
    }
    if (!materials.length) return { ok: false, reason: "not_ready" };

    const { system, user } = buildMessages({
      materials,
      count,
      type,
      difficulty,
    });
    const output = await deps.chatJson({
      system,
      user,
      schema: modelOutputSchema,
    });

    const questions = normalizeQuestions(output.questions, {
      count,
      type,
      difficulty,
    });
    if (!questions.length) return { ok: false, reason: "no_valid_questions" };

    let added = 0;
    for (const question of questions) {
      const result = await deps.addQuestion({ quizId, question });
      if (result.ok) added++;
    }
    if (!added) return { ok: false, reason: "unknown" };

    await deps.markQuizAiGenerated(quizId);
    return { ok: true, added };
  } catch (error) {
    if (error instanceof RagAccessError) {
      return { ok: false, reason: error.reason };
    }
    if (error instanceof LlmError) {
      return {
        ok: false,
        reason:
          error.reason === "invalid_output" ? "ai_failed" : "ai_unavailable",
      };
    }
    console.error("quiz generation failed:", error);
    return { ok: false, reason: "unknown" };
  }
}

/** True when the chat model and key are configured (lets the UI explain a missing setup). */
export function isGenerationConfigured() {
  try {
    return Boolean(getAiConfig().AI_CHAT_MODEL);
  } catch {
    return false;
  }
}
