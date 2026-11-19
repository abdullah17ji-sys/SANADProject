import { lessonDeck } from "@/lib/studio/builder/service";
import { PPTX_MIME } from "@/lib/studio/publish/pptx";

export const dynamic = "force-dynamic";

/**
 * GET: the lesson notes as the .pptx deck students will receive, for the in-page "preview as
 * student" viewer. Built on the fly under the caller's session (RLS); nothing is stored.
 */
export async function GET(_request, { params }) {
  const { lessonId } = await params;
  const result = await lessonDeck(lessonId);
  if (!result.ok) {
    const status = result.reason === "unauthenticated" ? 401 : result.reason === "invalid" ? 409 : 404;
    return new Response(null, { status });
  }
  return new Response(result.buffer, {
    headers: {
      "Content-Type": PPTX_MIME,
      "Content-Disposition": `inline; filename="${result.fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
