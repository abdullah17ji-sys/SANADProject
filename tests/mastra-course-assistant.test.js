import { afterEach, describe, expect, it, vi } from "vitest";
import { errorReply, requestBody, stubOpenRouter, textReply, toolCallReply } from "./fixtures/openrouter";

// The agents resolve their model from the AI config; no real key in tests.
vi.mock("@/lib/ai/config", () => ({ getAiConfig: () => config }));
// The search tool's retrieval (it runs under the student's RLS in the app).
vi.mock("@/lib/ai/rag/retrieve", async (importOriginal) => ({
  ...(await importOriginal()),
  getCourseContext: vi.fn(),
}));

import { getCourseContext } from "@/lib/ai/rag/retrieve";
import { openRouterModel } from "@/mastra/model";
import { streamAnswer } from "@/mastra/stream-answer";
import { MAX_SEARCHES } from "@/mastra/tools/search-course-materials";
import { StreamError } from "@/lib/ai/chat-stream";

var config = {
  OPENROUTER_API_KEY: "test-key",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
  AI_CHAT_MODEL: "deepseek/deepseek-v4.1-flash, backup/model",
};

const COURSE = "11111111-1111-4111-8111-111111111111";
const given = [
  { index: 1, chunkId: "c1", materialId: "m1", materialTitle: "A", pageStart: 1, pageEnd: 1, headingPath: [] },
];
const chunk = (id, content) => ({
  id,
  materialId: "m2",
  materialTitle: "B.pdf",
  pageStart: 7,
  pageEnd: 7,
  headingPath: ["Routing"],
  content,
});
const input = (extra = {}) => ({
  courseId: COURSE,
  courseTitle: "Biology",
  language: "ar",
  turns: [{ role: "user", content: "<course_material>[1] x</course_material>\n\nQuestion: q" }],
  citations: given,
  ...extra,
});

async function collect(gen) {
  const out = [];
  for await (const e of gen) out.push(e);
  return out;
}

afterEach(() => vi.unstubAllGlobals());

describe("openRouterModel", () => {
  it("uses the first AI_CHAT_MODEL through OpenRouter", () => {
    expect(openRouterModel(config)).toEqual({
      id: "openrouter/deepseek/deepseek-v4.1-flash",
      apiKey: "test-key",
      headers: { "X-Title": "SANAD" },
    });
    expect(openRouterModel({ ...config, AI_CHAT_MODEL: "" })).toBeNull();
    expect(openRouterModel({ ...config, OPENROUTER_BASE_URL: "https://proxy.test/v1" }).url).toBe(
      "https://proxy.test/v1",
    );
  });
});

describe("streamAnswer (Mastra course agent)", () => {
  it("streams the answer, with model, usage and the excerpts it saw", async () => {
    const fetchMock = stubOpenRouter(
      textReply(["It is a fact ", "[1]."], { usage: { prompt_tokens: 42, completion_tokens: 7, total_tokens: 49 } }),
    );

    const events = await collect(streamAnswer(input()));

    expect(events.filter((e) => e.type === "delta").map((e) => e.text).join("")).toBe("It is a fact [1].");
    expect(events.at(-1)).toMatchObject({ type: "done", promptTokens: 42, completionTokens: 7, citations: given });

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = requestBody(fetchMock);
    expect(body.model).toBe("deepseek/deepseek-v4.1-flash");
    expect(body.models).toEqual(["deepseek/deepseek-v4.1-flash", "backup/model"]);
    expect(body.reasoning).toEqual({ effort: "low", exclude: true });
    expect(body.tools.map((t) => t.function.name)).toEqual(["searchCourseMaterials"]);
    // The course is never a tool argument: only the query is.
    expect(Object.keys(body.tools[0].function.parameters.properties)).toEqual(["query"]);
    const system = JSON.stringify(body.messages.filter((m) => m.role === "system"));
    expect(system).toContain("Biology");
    expect(system).toContain("Answer in Arabic");
    expect(system).toContain("searchCourseMaterials");
  });

  it("searches the course with the tool, numbering new excerpts after the given ones", async () => {
    getCourseContext.mockResolvedValue({
      context: "",
      citations: [],
      chunks: [chunk("c1", "already shown"), chunk("c9", "Dijkstra computes least-cost paths.")],
    });
    const fetchMock = stubOpenRouter(
      toolCallReply("searchCourseMaterials", { query: "Dijkstra algorithm" }),
      textReply("Least-cost paths [2]."),
    );

    const events = await collect(streamAnswer(input()));

    // Searched THIS course (from the request context) with the model's query.
    expect(getCourseContext).toHaveBeenCalledWith(COURSE, "Dijkstra algorithm", expect.any(Object));
    // The tool result went back to the model, fenced, with c1 keeping [1] and c9 as [2].
    const toolMessage = requestBody(fetchMock, 1).messages.find((m) => m.role === "tool");
    expect(toolMessage.content).toContain("<course_material>");
    expect(toolMessage.content).toContain("[1] Material: B.pdf");
    expect(toolMessage.content).toContain("[2] Material: B.pdf | p. 7 | Section: Routing");

    const done = events.at(-1);
    expect(events.filter((e) => e.type === "delta").map((e) => e.text).join("")).toBe("Least-cost paths [2].");
    expect(done.citations.map((c) => [c.index, c.chunkId])).toEqual([[1, "c1"], [2, "c9"]]);
    expect(done.promptTokens).toBe(18); // both steps
  });

  it("stops searching after MAX_SEARCHES", async () => {
    getCourseContext.mockResolvedValue({ context: "", citations: [], chunks: [] });
    const replies = Array.from({ length: MAX_SEARCHES + 1 }, (_, i) =>
      toolCallReply("searchCourseMaterials", { query: `try ${i}` }),
    );
    stubOpenRouter(...replies, textReply("Not in the material."));

    await collect(streamAnswer(input())).catch(() => {});
    expect(getCourseContext).toHaveBeenCalledTimes(MAX_SEARCHES);
  });

  it("turns a provider failure into model_unavailable, without retrying", async () => {
    const fetchMock = stubOpenRouter(errorReply(503));
    await expect(collect(streamAnswer(input()))).rejects.toMatchObject({
      name: "StreamError",
      code: "model_unavailable",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses without a configured model", async () => {
    await expect(
      collect(streamAnswer(input({ config: { ...config, AI_CHAT_MODEL: "" } }))),
    ).rejects.toBeInstanceOf(StreamError);
  });
});
