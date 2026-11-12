import { getAiConfig } from "@/lib/ai/config";
import { mastra } from "@/mastra";
import { errorDetail, failureKind, modelList, openRouterOptions } from "@/mastra/model";

export class AgentCallError extends Error {
  /** @param {"not_configured" | "timeout" | "unavailable"} kind */
  constructor(kind, detail = kind) {
    super(detail);
    this.name = "AgentCallError";
    this.kind = kind;
  }
}

/**
 * One reply from the study-content agent (no tools, no memory). Server-only.
 * @param {{ instructions: string, prompt: string, temperature?: number, maxOutputTokens?: number,
 *   timeoutMs: number, reasoning?: boolean, config?: ReturnType<typeof getAiConfig> }} input
 * @returns {Promise<{ text: string, model: string }>}
 * @throws {AgentCallError}
 */
export async function generateText({
  instructions,
  prompt,
  temperature,
  maxOutputTokens,
  timeoutMs,
  reasoning = false,
  config = getAiConfig(),
}) {
  const models = modelList(config);
  if (!models.length) throw new AgentCallError("not_configured", "AI_CHAT_MODEL is not set");

  const timeout = AbortSignal.timeout(timeoutMs);
  let result;
  try {
    result = await mastra.getAgent("studyContent").generate(prompt, {
      instructions,
      abortSignal: timeout,
      maxSteps: 1,
      modelSettings: {
        ...(temperature !== undefined && { temperature }),
        ...(maxOutputTokens !== undefined && { maxOutputTokens }),
      },
      providerOptions: openRouterOptions(models, { reasoning }),
    });
  } catch (error) {
    throw new AgentCallError(failureKind(error, timeout), errorDetail(error));
  }
  if (result?.error) {
    throw new AgentCallError(failureKind(result.error, timeout), errorDetail(result.error));
  }
  return {
    text: String(result?.text ?? ""),
    model: result?.response?.modelId ?? models[0],
  };
}
