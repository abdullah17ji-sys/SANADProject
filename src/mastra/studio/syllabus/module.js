import { generateStructured } from "@/mastra/studio/generate-structured";
import { allIds, generatedModuleSchema } from "@/lib/studio/syllabus/outline";
import { moduleInstructions, modulePrompt } from "@/mastra/studio/syllabus/prompts";

/**
 * Regenerate ONE module of a syllabus with the planner. Server-only. The module keeps its id;
 * its lessons never take an id used by another module, and reuse their own previous ids when
 * the title is unchanged (so generated content stays attached).
 *
 * @param {object} input  same course context as the workflow (language, level, idea, brief, targetMinutes)
 * @param {object} syllabus  a valid SyllabusSchema value (the instructor's current draft)
 * @param {number} moduleIndex
 * @param {string} instruction
 * @throws {import("@/mastra/studio/generate-structured").StudioAIError}
 */
export async function generateSyllabusModule(input, syllabus, moduleIndex, instruction, { timeoutMs = 150_000 } = {}) {
  const mod = syllabus.modules[moduleIndex];
  const others = { modules: syllabus.modules.filter((_, i) => i !== moduleIndex) };
  const reserved = allIds(others);
  const { data, model } = await generateStructured({
    role: "planner",
    instructions: moduleInstructions(input),
    prompt: modulePrompt(input, syllabus, moduleIndex, instruction),
    schema: generatedModuleSchema({
      moduleId: mod.id,
      previous: { modules: [mod] },
      reserved,
    }),
    timeoutMs,
    temperature: 0.6,
    maxOutputTokens: 8_000,
  });
  return { module: data, model };
}
