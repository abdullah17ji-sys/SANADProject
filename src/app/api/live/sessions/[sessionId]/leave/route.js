import { z } from "zod";
import { isSameOrigin } from "@/lib/auth/http";
import { leaveSession } from "@/services/live-session-service";

/**
 * POST /api/live/sessions/:id/leave — sent by the room page (navigator.sendBeacon) when the
 * caller leaves or closes the tab, so attendance has a leave time. Only ever closes the caller's own attendance.
 */
export async function POST(request, { params }) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const { sessionId } = await params;
  if (!z.string().uuid().safeParse(sessionId).success)
    return new Response(null, { status: 404 });
  const result = await leaveSession(sessionId);
  return new Response(null, { status: result.ok ? 204 : 400 });
}
