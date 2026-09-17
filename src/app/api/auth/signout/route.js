import { createClient } from "@/lib/supabase/server";
import { isSameOrigin, jsonError } from "@/lib/auth/http";

/**
 * POST /api/auth/signout
 *
 * Route Handler (not a Server Component) because clearing the auth cookies is
 * a cookie write, which Next.js 16 only permits here or in a Server Action.
 * Other tabs notice via supabase onAuthStateChange and follow.
 */
export async function POST(request) {
  if (!isSameOrigin(request)) return jsonError("forbidden", 403);

  const supabase = await createClient();
  await supabase.auth.signOut();

  return Response.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
