import { Agent } from "@mastra/core/agent";
import { getAiConfig } from "@/lib/ai/config";
import { noRetries, openRouterModel } from "@/mastra/model";

/**
 * One-shot writing tasks from course material: quiz questions and feedback, flashcards (key
 * concepts), study plans, and the instructor's RAG demo answers. Each call brings its own task
 * instructions (generateText), so this default is only a fallback.
 */
export const studyContent = new Agent({
  id: "study-content",
  name: "Study content",
  description: "Writes quizzes, feedback, flashcards and study plans from course material.",
  instructions: "You write study material for SANAD courses. Follow the task instructions exactly.",
  model: () => openRouterModel(getAiConfig()),
  ...noRetries,
});
