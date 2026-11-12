import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { contextBlock, getCourseContext } from "@/lib/ai/rag/retrieve";
import { stripFences } from "@/lib/ai/rag/assistant";
import { ExcerptRegistry } from "@/mastra/excerpts";

/** Searches per answer: enough to try a rephrased query, not a crawl of the course. */
export const MAX_SEARCHES = 2;
const SEARCH_K = 6;
const SEARCH_TOKENS = 1500;

/**
 * Lets the course assistant search the course again with its own query (FR75), for example
 * when the student's wording differs from the material's or the first excerpts miss a part.
 *
 * The course is NOT a tool argument: it comes from the request context, set by the server after
 * it authorized the student, and retrieval runs under the student's own RLS. Results are fenced
 * as data and numbered after the excerpts the agent already has (ExcerptRegistry).
 */
export const searchCourseMaterials = createTool({
  id: "search-course-materials",
  description:
    "Searches this course's uploaded materials and returns more numbered excerpts. Use it when the excerpts you have do not answer the question. Cite the results by their numbers.",
  inputSchema: z.object({
    query: z
      .string()
      .trim()
      .min(2)
      .max(300)
      .describe("What to look for, in the language of the course material"),
  }),
  outputSchema: z.object({ excerpts: z.string(), note: z.string().optional() }),
  execute: async ({ query }, context) => {
    const courseId = context?.requestContext?.get("courseId");
    const registry = context?.requestContext?.get("excerpts");
    if (!courseId || !(registry instanceof ExcerptRegistry)) {
      return { excerpts: "", note: "Search is unavailable. Answer from the excerpts you have." };
    }
    if (registry.searches >= MAX_SEARCHES) {
      return { excerpts: "", note: "Search limit reached. Answer from the excerpts you have." };
    }
    registry.searches += 1;

    let found;
    try {
      found = await getCourseContext(courseId, query, { k: SEARCH_K, maxTokens: SEARCH_TOKENS });
    } catch (error) {
      console.error("[assistant] search tool failed:", error?.message);
      return { excerpts: "", note: "Search failed. Answer from the excerpts you have." };
    }
    if (!found.chunks.length) return { excerpts: "", note: "No matching excerpts." };

    const blocks = found.chunks.map((chunk) => contextBlock(chunk, registry.number(chunk)));
    return {
      excerpts: `<course_material>\n${stripFences(blocks.join("\n\n"))}\n</course_material>`,
    };
  },
});
