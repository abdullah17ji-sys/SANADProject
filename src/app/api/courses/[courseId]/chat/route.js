import { z } from "zod";
import { askCourseAssistant } from "@/services/chatbot-service";

/**
 * POST /api/courses/:courseId/chat — the course chatbot (FR52 / FR75).
 * Body: { question, sessionId?, locale? }. Replies with NDJSON: one JSON event per line
 * (see services/chatbot-service.js). Auth comes from the session cookie.
 */
export const maxDuration = 60;

const QUESTION_MAX = 2000;

const bodySchema = z.object({
  question: z.string().trim().min(2).max(QUESTION_MAX),
  sessionId: z.string().uuid().nullish(),
  locale: z.enum(["ar", "en"]).optional(),
  // Owner preview only (nothing is stored server-side); ignored for students.
  previewHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      }),
    )
    .max(8)
    .optional(),
});

export async function POST(request, { params }) {
  const { courseId } = await params;
  if (!z.string().uuid().safeParse(courseId).success)
    return Response.json({ error: "not_found" }, { status: 404 });

  const json = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success)
    return Response.json({ error: "invalid" }, { status: 400 });

  const events = askCourseAssistant({
    courseId,
    question: parsed.data.question,
    sessionId: parsed.data.sessionId ?? null,
    locale: parsed.data.locale,
    previewHistory: parsed.data.previewHistory,
    signal: request.signal,
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await events.next();
        if (done) return controller.close();
        controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      } catch (error) {
        console.error("[assistant] route failed:", error);
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({ type: "error", code: "unknown" })}\n`,
          ),
        );
        controller.close();
      }
    },
    async cancel() {
      await events.return(undefined);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
