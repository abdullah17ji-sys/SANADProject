import { RequestContext } from "@mastra/core/request-context";
import { getAiConfig } from "@/lib/ai/config";
import { StreamError } from "@/lib/ai/chat-stream";
import { mastra } from "@/mastra";
import { ExcerptRegistry } from "@/mastra/excerpts";
import { errorDetail, failureKind, modelList, openRouterOptions } from "@/mastra/model";
import { MAX_SEARCHES } from "@/mastra/tools/search-course-materials";

/**
 * Streams the course assistant's answer (the Mastra agent, which may call its search tool).
 * Yields { type: "delta", text } while the answer arrives, then { type: "done", model,
 * promptTokens, completionTokens, citations } where `citations` holds every excerpt the agent
 * saw: the given ones first, then any its searches added. Failures throw a StreamError
 * (not_configured | model_timeout | model_unavailable | empty_answer).
 *
 * @param {{ courseId: string, courseTitle: string, language: "ar" | "en",
 *   turns: { role: "user" | "assistant", content: string }[],
 *   citations: import("@/lib/ai/rag/types").Citation[], signal?: AbortSignal,
 *   timeoutMs?: number, config?: ReturnType<typeof getAiConfig> }} input
 */
export async function* streamAnswer({
  courseId,
  courseTitle,
  language,
  turns,
  citations = [],
  signal,
  timeoutMs = 45_000,
  config = getAiConfig(),
}) {
  const models = modelList(config);
  if (!models.length) throw new StreamError("not_configured");

  const timeout = AbortSignal.timeout(timeoutMs);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;

  const excerpts = new ExcerptRegistry(citations);
  const requestContext = new RequestContext();
  requestContext.set("courseId", courseId);
  requestContext.set("courseTitle", courseTitle);
  requestContext.set("language", language);
  requestContext.set("excerpts", excerpts);

  let produced = false;
  let output;
  try {
    output = await mastra.getAgent("courseAssistant").stream(turns, {
      requestContext,
      abortSignal,
      // Up to MAX_SEARCHES tool calls, then the answer.
      maxSteps: MAX_SEARCHES + 1,
      modelSettings: { temperature: 0.2, maxOutputTokens: 1200 },
      providerOptions: openRouterOptions(models),
    });
    for await (const chunk of output.fullStream) {
      if (chunk.type === "text-delta" && chunk.payload?.text) {
        produced = true;
        yield { type: "delta", text: chunk.payload.text };
      } else if (chunk.type === "error") {
        throw chunk.payload?.error ?? new Error("stream error");
      }
    }
  } catch (error) {
    throw toStreamError(error, timeout);
  }
  if (output.error) throw toStreamError(output.error, timeout);
  if (!produced) throw new StreamError("empty_answer");

  const [usage, response] = await Promise.all([
    output.totalUsage.catch(() => null),
    output.response.catch(() => null),
  ]);
  yield {
    type: "done",
    model: response?.modelId ?? models[0],
    promptTokens: usage?.inputTokens ?? null,
    completionTokens: usage?.outputTokens ?? null,
    citations: excerpts.citations,
  };
}

function toStreamError(error, timeout) {
  if (error instanceof StreamError) return error;
  return failureKind(error, timeout) === "timeout"
    ? new StreamError("model_timeout", "agent: timed out")
    : new StreamError("model_unavailable", `agent: ${errorDetail(error)}`);
}
