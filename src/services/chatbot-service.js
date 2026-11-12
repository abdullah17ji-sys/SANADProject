import { getAiConfig } from "@/lib/ai/config";
import { StreamError } from "@/lib/ai/chat-stream";
import { streamAnswer } from "@/mastra/stream-answer";
import {
  getCourseContext,
  getCourseIngestionStatus,
} from "@/lib/ai/rag/retrieve";
import { RagAccessError } from "@/lib/ai/rag/types";
import {
  NOT_IN_MATERIAL,
  buildAssistantTurns,
  keepCited,
  normalizeCitationMarks,
  replyLanguage,
  searchQueryFor,
  sessionTitle,
  startOfUtcDay,
} from "@/lib/ai/rag/assistant";
import { getCourseAccess } from "@/repositories/rag-repository";
import {
  appendChatMessage,
  countQuestionsSince,
  createChatSession,
  getChatSession,
  listChatSessions,
} from "@/repositories/chat-repository";

/**
 * Chatbot service (FR52 Access AI chatbot, FR74 course chatbot, FR75 answer queries).
 *
 * One question -> a stream of events for the route handler:
 *   { type: "session", sessionId, title }       the conversation (created on the first question)
 *   { type: "delta", text }                     answer text as it arrives
 *   { type: "done", messageId, citations }      the stored answer and the sources it cited
 *   { type: "error", code }                     not_ready | daily_cap | forbidden | ... | model_*
 *
 * The course comes from the URL and is re-authorized here; the model never chooses it, and
 * retrieval runs under the student's own RLS.
 */

const CONTEXT_K = 6;
const CONTEXT_TOKENS = 2500;

export const defaultDeps = {
  getCourseAccess,
  getCourseIngestionStatus,
  getCourseContext,
  countQuestionsSince,
  createChatSession,
  getChatSession,
  listChatSessions,
  appendChatMessage,
  // The Mastra course agent (src/mastra), on AI_CHAT_MODEL through OpenRouter.
  streamAnswer,
  dailyCap: () => {
    try {
      return getAiConfig().CHAT_DAILY_CAP;
    } catch {
      return 50;
    }
  },
  now: () => new Date(),
};

function accessError(error) {
  return error instanceof RagAccessError ? error.reason : "unknown";
}

/**
 * The course OWNER gets a preview: same answers, but nothing is stored, there is no
 * conversation and no daily cap (like the instructor RAG demo). Their earlier turns come from
 * the page (`previewHistory`); they only shape the owner's own prompt.
 *
 * @param {{ courseId: string, sessionId?: string | null, question: string, locale?: string,
 *   previewHistory?: { role: string, content: string }[], signal?: AbortSignal }} input
 *   already validated by the route
 */
export async function* askCourseAssistant(input, deps = defaultDeps) {
  const { courseId, question, locale, signal } = input;

  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return yield { type: "error", code: access.reason };
  const preview = access.role === "owner";
  if (!preview && access.role !== "student")
    return yield { type: "error", code: "forbidden" };
  if (access.course.status === "archived")
    return yield { type: "error", code: "archived" };

  let status;
  try {
    status = await deps.getCourseIngestionStatus(courseId);
  } catch (error) {
    return yield { type: "error", code: accessError(error) };
  }
  if (!status.ready) return yield { type: "error", code: "not_ready" };

  if (preview) {
    yield* answer({
      input,
      access,
      deps,
      history: input.previewHistory ?? [],
      sessionId: null,
    });
    return;
  }

  const used = await deps.countQuestionsSince(
    access.user.id,
    startOfUtcDay(deps.now()),
  );
  if (!used.ok) return yield { type: "error", code: "unknown" };
  if (used.count >= deps.dailyCap())
    return yield { type: "error", code: "daily_cap" };

  // The conversation: an existing one of this student in THIS course, or a new one.
  let sessionId = input.sessionId ?? null;
  let title;
  let history = [];
  if (sessionId) {
    const existing = await deps.getChatSession(sessionId);
    if (!existing.ok || existing.session.courseId !== courseId)
      return yield { type: "error", code: "not_found" };
    title = existing.session.title;
    history = existing.session.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
  } else {
    title = sessionTitle(question);
    const created = await deps.createChatSession(courseId, title);
    if (!created.ok) return yield { type: "error", code: created.reason };
    sessionId = created.sessionId;
  }
  yield { type: "session", sessionId, title };

  // Stored first: a question counts toward the cap even if the model then fails.
  const asked = await deps.appendChatMessage({
    sessionId,
    role: "user",
    content: question,
  });
  if (!asked.ok) return yield { type: "error", code: "unknown" };

  yield* answer({ input, access, deps, history, sessionId });
}

/** Retrieves, streams and (outside preview) stores the answer. */
async function* answer({ input, access, deps, history, sessionId }) {
  const { courseId, question, locale, signal } = input;
  const save = (message) =>
    sessionId
      ? deps.appendChatMessage({ sessionId, ...message })
      : Promise.resolve({ ok: true, id: null });

  let context;
  try {
    context = await deps.getCourseContext(
      courseId,
      searchQueryFor(question, history),
      { k: CONTEXT_K, maxTokens: CONTEXT_TOKENS },
    );
  } catch (error) {
    console.error("[assistant] retrieval failed:", error?.message);
    return yield { type: "error", code: accessError(error) };
  }

  const language = replyLanguage(question, locale);
  const started = performance.now();

  // Nothing relevant retrieved: refuse without spending a model request.
  if (!context.chunks.length) {
    const content = NOT_IN_MATERIAL[language];
    yield { type: "delta", text: content };
    const saved = await save({ role: "assistant", content });
    return yield {
      type: "done",
      messageId: saved.ok ? saved.id : null,
      citations: [],
    };
  }

  const turns = buildAssistantTurns({
    question,
    context: context.context,
    history,
  });

  let answer = "";
  let usage = {};
  try {
    for await (const event of deps.streamAnswer({
      courseId,
      courseTitle: access.course.title,
      language,
      turns,
      citations: context.citations,
      signal,
    })) {
      if (event.type === "delta") {
        answer += event.text;
        yield { type: "delta", text: event.text };
      } else if (event.type === "done") {
        usage = event;
      }
    }
  } catch (error) {
    console.error("[assistant] answer failed:", error?.message);
    const code = error instanceof StreamError ? error.code : "unknown";
    return yield { type: "error", code };
  }

  const content = normalizeCitationMarks(answer).trim();
  // The agent may have searched again: its citations include the excerpts it found.
  const citations = keepCited(content, usage.citations ?? context.citations);
  const saved = await save({
    role: "assistant",
    content,
    citations,
    model: usage.model ?? null,
    promptTokens: usage.promptTokens ?? null,
    completionTokens: usage.completionTokens ?? null,
    latencyMs: Math.round(performance.now() - started),
  });
  yield { type: "done", messageId: saved.ok ? saved.id : null, citations };
}

/**
 * Everything the assistant page needs: whether the course is searchable yet, the student's
 * conversations, the open one, and how many questions are left today.
 * @returns {Promise<{ ok: true, ready: number, total: number, sessions: object[],
 *   session: object | null, remaining: number, dailyCap: number } | { ok: false, reason: string }>}
 */
export async function getAssistantPage(
  courseId,
  sessionId,
  deps = defaultDeps,
) {
  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return access;
  if (access.role === "owner") {
    const status = await deps
      .getCourseIngestionStatus(courseId)
      .catch(() => ({ ready: 0, total: 0 }));
    return {
      ok: true,
      preview: true,
      ready: status.ready,
      total: status.total,
      archived: access.course.status === "archived",
      sessions: [],
      session: null,
      dailyCap: 0,
      remaining: null, // unlimited
    };
  }
  if (access.role !== "student") return { ok: false, reason: "forbidden" };

  const [status, list, open, used] = await Promise.all([
    deps
      .getCourseIngestionStatus(courseId)
      .catch(() => ({ ready: 0, total: 0 })),
    deps.listChatSessions(courseId),
    sessionId ? deps.getChatSession(sessionId) : Promise.resolve(null),
    deps.countQuestionsSince(access.user.id, startOfUtcDay(deps.now())),
  ]);
  const dailyCap = deps.dailyCap();
  const session =
    open?.ok && open.session.courseId === courseId ? open.session : null;
  return {
    ok: true,
    preview: false,
    ready: status.ready,
    total: status.total,
    archived: access.course.status === "archived",
    sessions: list.ok ? list.sessions : [],
    session,
    dailyCap,
    remaining: Math.max(0, dailyCap - (used.ok ? used.count : 0)),
  };
}
