import { vi } from "vitest";

/**
 * A fake OpenRouter for Mastra agents. A reply answers in the shape the request asked for:
 * SSE chunks for agent.stream(), one JSON completion for agent.generate().
 */

const base = (model) => ({ id: "gen-1", model, created: 1, object: "chat.completion.chunk" });

function sse(events) {
  const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(text, { headers: { "Content-Type": "text/event-stream" } });
}

/** A text answer, optionally split into several deltas when streamed. */
export function textReply(parts, { model = "deepseek/deepseek-v4.1-flash", usage } = {}) {
  const list = Array.isArray(parts) ? parts : [parts];
  const totals = usage ?? { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };
  return (body) =>
    body?.stream
      ? streamedText(list, model, totals)
      : Response.json({
          id: "gen-1",
          model,
          created: 1,
          object: "chat.completion",
          choices: [
            { index: 0, message: { role: "assistant", content: list.join("") }, finish_reason: "stop" },
          ],
          usage: totals,
        });
}

function streamedText(list, model, usage) {
  return sse([
    ...list.map((content) => ({
      ...base(model),
      choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }],
    })),
    {
      ...base(model),
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage,
    },
  ]);
}

/** The model calls one tool. */
export function toolCallReply(name, args, { model = "deepseek/deepseek-v4.1-flash" } = {}) {
  return sse([
    {
      ...base(model),
      choices: [
        {
          index: 0,
          delta: {
            role: "assistant",
            tool_calls: [
              { index: 0, id: "call_1", type: "function", function: { name, arguments: JSON.stringify(args) } },
            ],
          },
          finish_reason: null,
        },
      ],
    },
    {
      ...base(model),
      choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
      usage: { prompt_tokens: 8, completion_tokens: 3, total_tokens: 11 },
    },
  ]);
}

export function errorReply(status = 503, message = "down") {
  return new Response(JSON.stringify({ error: { message } }), { status });
}

/** Stubs global fetch with replies served in order; returns the mock. */
export function stubOpenRouter(...replies) {
  const queue = [...replies];
  const mock = vi.fn(async (url, init) => {
    const next = queue.shift();
    if (!next) throw new Error("unexpected extra model call");
    if (typeof next !== "function") return next;
    let body = null;
    try {
      body = JSON.parse(init?.body ?? "null");
    } catch {}
    return next(body);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

/** The JSON body of the n-th model call. */
export const requestBody = (mock, n = 0) => JSON.parse(mock.mock.calls[n][1].body);
