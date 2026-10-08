// TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md). Delete with the demo.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { askDemoAction } from "@/app/dashboard/rag-demo/actions";
import { getCourseAccess } from "@/repositories/rag-repository";
import { getCourseContext } from "@/lib/ai/rag/retrieve";
import { RagAccessError } from "@/lib/ai/rag/types";
import { AnswerError, answerFromContext } from "@/lib/ai/rag/demo-answer";

vi.mock("@/repositories/rag-repository", () => ({ getCourseAccess: vi.fn() }));
vi.mock("@/lib/ai/rag/retrieve", () => ({ getCourseContext: vi.fn() }));
vi.mock("@/lib/ai/config", () => ({
  getAiConfig: vi.fn(() => ({ AI_CHAT_MODEL: "m" })),
}));
vi.mock("@/lib/ai/rag/demo-answer", async (importOriginal) => ({
  ...(await importOriginal()),
  answerFromContext: vi.fn(),
}));

const COURSE = "22222222-2222-4222-8222-222222222222";
const form = (data) => new Map(Object.entries(data));
const ask = (data = { courseId: COURSE, question: "What is Dijkstra?" }) =>
  askDemoAction(null, { get: (k) => form(data).get(k) ?? null });

const chunk = {
  materialTitle: "Ch5.pdf",
  pageStart: 9,
  pageEnd: 9,
  headingPath: ["Link state"],
  score: 0.82,
  content: "Dijkstra computes least-cost paths.",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  getCourseAccess.mockResolvedValue({ ok: true, role: "owner" });
  getCourseContext.mockResolvedValue({ context: "[1] ...", chunks: [chunk] });
  answerFromContext.mockResolvedValue({
    answer: "It finds shortest paths [1].",
    cited: [1],
    model: "m",
  });
});

describe("askDemoAction", () => {
  it("rejects a bad course id or a too short / too long question before touching anything", async () => {
    expect(await ask({ courseId: "nope", question: "hello there" })).toEqual({
      error: "invalid",
    });
    expect(await ask({ courseId: COURSE, question: " a " })).toEqual({
      error: "invalid",
    });
    expect(await ask({ courseId: COURSE, question: "x".repeat(1001) })).toEqual(
      { error: "invalid" },
    );
    expect(getCourseAccess).not.toHaveBeenCalled();
  });

  it("returns the access failure reason when the course can't be read", async () => {
    getCourseAccess.mockResolvedValue({ ok: false, reason: "not_found" });
    expect(await ask()).toEqual({ error: "not_found" });
    expect(getCourseContext).not.toHaveBeenCalled();
  });

  it("refuses an enrolled student: only the owner may use the demo", async () => {
    getCourseAccess.mockResolvedValue({ ok: true, role: "student" });
    expect(await ask()).toEqual({ error: "forbidden" });
    expect(getCourseContext).not.toHaveBeenCalled();
  });

  it("maps a retrieval access error (e.g. archived course) to its reason", async () => {
    getCourseContext.mockRejectedValue(new RagAccessError("archived"));
    expect(await ask()).toEqual({ error: "archived" });
    expect(answerFromContext).not.toHaveBeenCalled();
  });

  it("hides an unexpected retrieval failure behind 'unknown'", async () => {
    getCourseContext.mockRejectedValue(new Error("db down"));
    expect(await ask()).toEqual({ error: "unknown" });
  });

  it("retrieves from the chosen course only and answers from the retrieved context", async () => {
    const result = await ask();
    expect(getCourseContext).toHaveBeenCalledWith(COURSE, "What is Dijkstra?", {
      k: 6,
      maxTokens: 2500,
    });
    expect(answerFromContext).toHaveBeenCalledWith(
      expect.objectContaining({
        question: "What is Dijkstra?",
        context: "[1] ...",
        count: 1,
      }),
    );
    expect(result).toMatchObject({
      question: "What is Dijkstra?",
      answer: "It finds shortest paths [1].",
      cited: [1],
      model: "m",
    });
    expect(result.chunks).toEqual([
      expect.objectContaining({
        index: 1,
        materialTitle: "Ch5.pdf",
        pageStart: 9,
        score: 0.82,
      }),
    ]);
    expect(result.retrievalMs).toEqual(expect.any(Number));
    expect(result.answerMs).toEqual(expect.any(Number));
  });

  it("keeps the retrieved sources when the model fails, with the model's error code", async () => {
    answerFromContext.mockRejectedValue(new AnswerError("model_unavailable"));
    const result = await ask();
    expect(result.error).toBe("model_unavailable");
    expect(result.chunks).toHaveLength(1);
    expect(result.answer).toBeUndefined();
  });

  it("reports 'unknown' when the answer step throws something unexpected", async () => {
    answerFromContext.mockRejectedValue(new Error("boom"));
    expect((await ask()).error).toBe("unknown");
  });
});
