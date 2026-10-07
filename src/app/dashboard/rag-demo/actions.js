"use server";

// TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md).
// Delete this folder with the rest of the demo once the real Phase 2 chatbot exists.

import { z } from "zod";
import { getAiConfig } from "@/lib/ai/config";
import { getCourseContext } from "@/lib/ai/rag/retrieve";
import { RagAccessError } from "@/lib/ai/rag/types";
import { answerFromContext, AnswerError } from "@/lib/ai/rag/demo-answer";
import { getCourseAccess } from "@/repositories/rag-repository";

const DEMO_K = 6;
const DEMO_CONTEXT_TOKENS = 2500;
const QUESTION_MAX = 1000;

const schema = z.object({
  courseId: z.string().uuid(),
  question: z.string().trim().min(2).max(QUESTION_MAX),
});

/**
 * Retrieves the best chunks of ONE course the caller owns and answers from them.
 * Retrieval runs under the caller's session (RLS); the course id is the instructor's
 * selection, re-checked here, and never chosen by the model.
 */
export async function askDemoAction(_prev, formData) {
  const parsed = schema.safeParse({
    courseId: formData.get("courseId"),
    question: formData.get("question"),
  });
  if (!parsed.success) return { error: "invalid" };
  const { courseId, question } = parsed.data;

  // Instructors only: an enrolled student would pass retrieve()'s own check.
  const access = await getCourseAccess(courseId);
  if (!access.ok) return { error: access.reason };
  if (access.role !== "owner") return { error: "forbidden" };

  let context;
  const retrievalStart = performance.now();
  try {
    context = await getCourseContext(courseId, question, {
      k: DEMO_K,
      maxTokens: DEMO_CONTEXT_TOKENS,
    });
  } catch (error) {
    if (error instanceof RagAccessError) return { error: error.reason };
    console.error("[rag-demo] retrieval failed:", error);
    return { error: "unknown" };
  }
  const retrievalMs = Math.round(performance.now() - retrievalStart);

  const chunks = context.chunks.map((c, i) => ({
    index: i + 1,
    materialTitle: c.materialTitle,
    pageStart: c.pageStart,
    pageEnd: c.pageEnd,
    headingPath: c.headingPath,
    score: c.score,
    content: c.content,
  }));

  let answer;
  const answerStart = performance.now();
  try {
    answer = await answerFromContext({
      question,
      context: context.context,
      count: chunks.length,
      config: getAiConfig(),
    });
  } catch (error) {
    console.error("[rag-demo] answer failed:", error?.message);
    const code = error instanceof AnswerError ? error.code : "unknown";
    return { error: code, question, chunks, retrievalMs };
  }
  const answerMs = Math.round(performance.now() - answerStart);

  return {
    question,
    chunks,
    answer: answer.answer,
    cited: answer.cited,
    model: answer.model,
    retrievalMs,
    answerMs,
  };
}
