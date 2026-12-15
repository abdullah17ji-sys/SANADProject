import { isSameOrigin } from "@/lib/auth/http";
import { previewVoice } from "@/lib/studio/voice/service";

/**
 * POST /api/studio/voice/preview — "Test voice" in the AI Studio Voice tab.
 * Body: { projectId, voiceId, modelId?, stability?, similarityBoost?, style?, speed?, text? }.
 * Streams a short ElevenLabs sample back as audio/mpeg; nothing is stored. The caller must own
 * the project (checked under their session in previewVoice). Errors are JSON { ok:false, code }.
 */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const STATUS = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  not_configured: 503,
  timeout: 504,
  unavailable: 503,
};

export async function POST(request) {
  if (!isSameOrigin(request)) return error("forbidden");

  const body = await request.json().catch(() => null);
  const result = await previewVoice(body ?? {}, { signal: request.signal });
  if (!result.ok) {
    const status = result.detail === "rate_limited" ? 429 : (STATUS[result.reason] ?? 500);
    return error(result.detail ?? result.reason, status);
  }

  return new Response(result.body, {
    status: 200,
    headers: {
      "Content-Type": result.contentType,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function error(code, status = STATUS[code] ?? 500) {
  return Response.json({ ok: false, code }, { status, headers: { "Cache-Control": "no-store" } });
}
