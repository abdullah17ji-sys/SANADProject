import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Data access for the course chatbot (FR52 / FR75).
 *
 * Reads and session creation run under the CALLER'S session: RLS shows a student only their
 * own conversations, and only while they are enrolled. Messages are written by the server
 * through the service role (students have no write grant on chat_messages), so the daily
 * cap that counts them cannot be bypassed. Callers authorize the student first.
 *
 * Every function returns { ok: true, ... } or { ok: false, reason }.
 */

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

const toMessage = (m) => ({
  id: m.id,
  role: m.role,
  content: m.content,
  citations: Array.isArray(m.citations) ? m.citations : [],
  createdAt: m.created_at,
});

/** The caller's conversations in one course, newest first. */
export async function listChatSessions(courseId, limit = 30) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("chat_sessions")
    .select("id, title, updated_at")
    .eq("course_id", courseId)
    .eq("student_id", s.user.id)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) return { ok: false, reason: "unknown" };
  return {
    ok: true,
    sessions: (data ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      updatedAt: r.updated_at,
    })),
  };
}

/** One of the caller's conversations with its messages, oldest first. */
export async function getChatSession(sessionId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("chat_sessions")
    .select(
      "id, course_id, title, chat_messages(id, role, content, citations, created_at)",
    )
    .eq("id", sessionId)
    .eq("student_id", s.user.id)
    .order("created_at", { referencedTable: "chat_messages", ascending: true })
    .maybeSingle();
  if (error) return { ok: false, reason: "unknown" };
  if (!data) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    session: {
      id: data.id,
      courseId: data.course_id,
      title: data.title,
      messages: (data.chat_messages ?? []).map(toMessage),
    },
  };
}

/** Starts a conversation. RLS refuses it unless the caller is enrolled in the course. */
export async function createChatSession(courseId, title) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("chat_sessions")
    .insert({ course_id: courseId, student_id: s.user.id, title })
    .select("id")
    .single();
  if (error) return { ok: false, reason: "forbidden" };
  return { ok: true, sessionId: data.id };
}

/** How many questions the student asked since `sinceIso`, across all courses. */
export async function countQuestionsSince(studentId, sinceIso) {
  const admin = createAdminClient();
  const { count, error } = await admin
    .from("chat_messages")
    .select("id, chat_sessions!inner(student_id)", {
      count: "exact",
      head: true,
    })
    .eq("role", "user")
    .gte("created_at", sinceIso)
    .eq("chat_sessions.student_id", studentId);
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true, count: count ?? 0 };
}

/**
 * Writes one message (server only) and bumps the conversation so it sorts first.
 * @param {{ sessionId: string, role: "user" | "assistant", content: string,
 *   citations?: object[], model?: string | null, promptTokens?: number | null,
 *   completionTokens?: number | null, latencyMs?: number | null }} message
 */
export async function appendChatMessage(message) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("chat_messages")
    .insert({
      session_id: message.sessionId,
      role: message.role,
      content: message.content,
      citations: message.citations ?? [],
      model: message.model ?? null,
      prompt_tokens: message.promptTokens ?? null,
      completion_tokens: message.completionTokens ?? null,
      latency_ms: message.latencyMs ?? null,
    })
    .select("id, created_at")
    .single();
  if (error) return { ok: false, reason: "unknown" };
  await admin
    .from("chat_sessions")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", message.sessionId);
  return { ok: true, id: data.id, createdAt: data.created_at };
}
