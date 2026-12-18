import { beforeEach, describe, expect, it, vi } from "vitest";

const askCourseAssistant = vi.fn();
vi.mock("@/services/chatbot-service", () => ({
  askCourseAssistant: (...args) => askCourseAssistant(...args),
}));

const { POST } = await import("@/app/api/courses/[courseId]/chat/route");

const COURSE = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";

function call(body, courseId = COURSE) {
  const request = new Request(`http://localhost/api/courses/${courseId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ courseId }) });
}

async function ndjson(response) {
  const text = await response.text();
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

beforeEach(() => {
  askCourseAssistant.mockReset();
});

describe("POST /api/courses/:courseId/chat", () => {
  it("rejects a course id that is not a uuid before any work", async () => {
    const res = await call({ question: "What is TCP?" }, "not-a-uuid");
    expect(res.status).toBe(404);
    expect(askCourseAssistant).not.toHaveBeenCalled();
  });

  it("rejects bad bodies: invalid JSON, short or oversized question, bad session or locale", async () => {
    for (const body of [
      "{not json",
      { question: "x" },
      { question: "a".repeat(2001) },
      { question: "What is TCP?", sessionId: "nope" },
      { question: "What is TCP?", locale: "fr" },
    ]) {
      const res = await call(body);
      expect(res.status).toBe(400);
    }
    expect(askCourseAssistant).not.toHaveBeenCalled();
  });

  it("streams the assistant's events as NDJSON with no-store headers", async () => {
    askCourseAssistant.mockImplementation(async function* () {
      yield { type: "delta", text: "TCP is reliable [1]." };
      yield { type: "done", sessionId: SESSION };
    });

    const res = await call({ question: "What is TCP?", locale: "en" });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toMatch(/application\/x-ndjson/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await ndjson(res)).toEqual([
      { type: "delta", text: "TCP is reliable [1]." },
      { type: "done", sessionId: SESSION },
    ]);
  });

  it("passes the trimmed question, session, locale and owner preview history to the service", async () => {
    askCourseAssistant.mockImplementation(async function* () {});
    const previewHistory = [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
    ];

    const res = await call({
      question: "  Explain subnets  ",
      sessionId: SESSION,
      locale: "ar",
      previewHistory,
    });
    await res.text();

    expect(askCourseAssistant).toHaveBeenCalledWith(
      expect.objectContaining({
        courseId: COURSE,
        question: "Explain subnets",
        sessionId: SESSION,
        locale: "ar",
        previewHistory,
      }),
    );
  });

  it("starts a new conversation when no session id is sent", async () => {
    askCourseAssistant.mockImplementation(async function* () {});
    await (await call({ question: "What is DNS?" })).text();
    expect(askCourseAssistant).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: null }),
    );
  });

  it("turns an unexpected service crash into a generic error event, not a 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    askCourseAssistant.mockImplementation(async function* () {
      yield { type: "delta", text: "partial" };
      throw new Error("boom");
    });

    const res = await call({ question: "What is DNS?" });

    expect(res.status).toBe(200);
    expect(await ndjson(res)).toEqual([
      { type: "delta", text: "partial" },
      { type: "error", code: "unknown" },
    ]);
  });

  it("forwards service-level refusals (not enrolled, not ready, daily cap) untouched", async () => {
    askCourseAssistant.mockImplementation(async function* () {
      yield { type: "error", code: "forbidden" };
    });
    const res = await call({ question: "What is DNS?" });
    expect(await ndjson(res)).toEqual([{ type: "error", code: "forbidden" }]);
  });
});
