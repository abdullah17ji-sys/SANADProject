import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Helpers every repository uses. Queries run under the CALLER'S session
 * (publishable key + cookies), so Row Level Security stays the real boundary.
 */

/** The signed-in user's Supabase client and user, or null when signed out. */
export async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

/**
 * Turns a Postgres error into the `{ ok: false, reason }` shape every mutator
 * returns. 42501 = RLS rejected the row; 23514 = CHECK constraint;
 * 22P02 = malformed input.
 */
export function failure(error) {
  if (!error) return { ok: false, reason: "unknown" };
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23514" || error.code === "22P02")
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unknown" };
}

/**
 * True when `orderedIds` is exactly the set of ids currently stored (no
 * missing, extra or repeated ids). Reorder actions reject a stale list.
 */
export function isSameIdSet(rows, orderedIds) {
  const current = new Set((rows ?? []).map((r) => r.id));
  const wanted = new Set(orderedIds);
  return (
    current.size === wanted.size &&
    orderedIds.length === wanted.size &&
    [...current].every((id) => wanted.has(id))
  );
}
