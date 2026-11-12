import { Agent } from "@mastra/core/agent";
import { getAiConfig } from "@/lib/ai/config";
import { assistantInstructions } from "@/lib/ai/rag/assistant";
import { noRetries, openRouterModel } from "@/mastra/model";
import { searchCourseMaterials } from "@/mastra/tools/search-course-materials";

/**
 * FR74 / FR75: answers a student's question from the course's own material, with citations.
 * It starts with excerpts retrieved for the question and may search again with
 * searchCourseMaterials. The course id, course title and reply language come from the
 * request context (set by the server), never from the model.
 */
export const courseAssistant = new Agent({
  id: "course-assistant",
  name: "Course assistant",
  description: "Answers students' questions from their course material, with citations.",
  instructions: ({ requestContext }) =>
    assistantInstructions({
      courseTitle: requestContext.get("courseTitle") ?? "",
      language: requestContext.get("language") === "ar" ? "ar" : "en",
      canSearch: true,
    }),
  model: () => openRouterModel(getAiConfig()),
  tools: { searchCourseMaterials },
  ...noRetries,
});
