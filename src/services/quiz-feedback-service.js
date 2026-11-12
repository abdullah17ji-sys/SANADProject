import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { chatJson } from "@/lib/ai/llm";
import { getCourseContext } from "@/lib/ai/rag/retrieve";
import { replyLanguage } from "@/lib/ai/rag/assistant";
import {
  analyzeAttempt,
  buildFeedbackMessages,
  feedbackOutputSchema,
  normalizeFeedback,
  perfectFeedback,
} from "@/lib/ai/quiz-feedback";
import {
  claimFeedback,
  failFeedback,
  loadAttemptForFeedback,
  saveFeedback,
} from "@/repositories/quiz-feedback-repository";

/**
 * Quiz feedback service (FR79 analyze, FR80 weak areas, FR81 generate, FR82 display).
 *
 * After a student submits, the attempt is marked "pending" and the feedback is generated
 * in the background (after()); the results page polls until it is ready. The course
 * excerpts that explain the missed questions come from RAG retrieval under the student's
 * own session, so they can only come from the quiz's course.
 */

const CONTEXT_K = 6;
const CONTEXT_TOKENS = 2500;
const MAX_WRONG_IN_QUERY = 5;

async function currentUserId() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export const defaultDeps = {
  currentUserId,
  loadAttemptForFeedback,
  claimFeedback,
  saveFeedback,
  failFeedback,
  getCourseContext,
  chatJson,
  now: () => Date.now(),
};

/**
 * Generates and stores the feedback of one attempt. The caller has claimed it.
 * @returns {Promise<"ready" | "failed">}
 */
export async function generateQuizFeedback(
  { attemptId, studentId, locale },
  deps = defaultDeps,
) {
  const loaded = await deps.loadAttemptForFeedback(attemptId, studentId);
  if (!loaded.ok) return "failed";
  const { attempt } = loaded;

  try {
    const analysis = analyzeAttempt(attempt.items);
    const language = replyLanguage(
      attempt.items.map((i) => i.text).join(" ") || attempt.quiz.title,
      locale,
    );

    // FR79: the deterministic analysis is stored with the feedback for the results page.
    const withAnalysis = (fb) => ({
      ...fb,
      analysis: {
        byDifficulty: analysis.byDifficulty,
        byType: analysis.byType,
      },
    });

    if (!analysis.wrong.length) {
      await deps.saveFeedback(
        attemptId,
        studentId,
        withAnalysis(perfectFeedback(language)),
      );
      return "ready";
    }

    // Excerpts that teach the missed questions. Feedback still works without them.
    let context = { context: "", citations: [] };
    try {
      const query = analysis.wrong
        .slice(0, MAX_WRONG_IN_QUERY)
        .map((w) => `${w.text} ${w.correctAnswer}`)
        .join("\n");
      context = await deps.getCourseContext(attempt.quiz.courseId, query, {
        k: CONTEXT_K,
        maxTokens: CONTEXT_TOKENS,
      });
    } catch (error) {
      console.warn("[quiz-feedback] no course context:", error?.message);
    }

    const { system, user } = buildFeedbackMessages({
      quizTitle: attempt.quiz.title,
      analysis,
      context: context.context,
      language,
    });
    const raw = await deps.chatJson({
      system,
      user,
      schema: feedbackOutputSchema,
      temperature: 0.3,
    });
    const feedback = normalizeFeedback(raw, {
      analysis,
      citations: context.citations,
    });
    const saved = await deps.saveFeedback(
      attemptId,
      studentId,
      withAnalysis(feedback),
    );
    if (!saved.ok) throw new Error("save_failed");
    return "ready";
  } catch (error) {
    console.error(
      "[quiz-feedback] generation failed:",
      attemptId,
      error?.message,
    );
    await deps.failFeedback(attemptId, studentId);
    return "failed";
  }
}

/**
 * Starts feedback for one of the CALLER'S attempts. `schedule` runs the generation after
 * the response (pass next/server's after).
 * @returns {Promise<{ ok: true, started: boolean } | { ok: false, reason: string }>}
 */
export async function requestQuizFeedback(
  { attemptId, locale, schedule },
  deps = defaultDeps,
) {
  const studentId = await deps.currentUserId();
  if (!studentId) return { ok: false, reason: "unauthenticated" };
  const claim = await deps.claimFeedback(attemptId, studentId, deps.now());
  if (!claim.ok) return claim;
  if (!claim.claimed) return { ok: true, started: false };
  schedule(() => generateQuizFeedback({ attemptId, studentId, locale }, deps));
  return { ok: true, started: true };
}
