import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";

/**
 * Data access for public.profiles.
 *
 * Schema (verified by introspection): id, name, role, profile_photo, created_at.
 * There is deliberately NO email/phone column — contact details live in
 * auth.users. Read those from supabase.auth.getUser(), never from here.
 *
 * A profiles row is normally created by the on_auth_user_created trigger.
 * `ensureProfile` is the repair path for when that does not happen (trigger
 * failure, or a migration not yet applied), so a signed-in user can never be
 * left without a profile.
 */

/** Reads the caller's own profile under RLS. */
export async function getOwnProfile() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, role, profile_photo, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (error) return null;
  return data ?? null;
}

/**
 * Guarantee a profiles row exists for `userId`. Idempotent and safe to call on
 * every sign-in. Never overwrites a name that is already set.
 *
 * Returns { ok, created, profile } — `ok:false` means we could not confirm a
 * profile, which callers treat as non-fatal (sign-in still succeeds) because
 * blocking login on a profile repair would be worse than a missing display name.
 */
export async function ensureProfile(userId, { name = null, photo = null } = {}) {
  if (!userId) return { ok: false, created: false, profile: null };
  if (!isAdminConfigured()) {
    return { ok: false, created: false, profile: null, reason: "no_admin_key" };
  }

  const admin = createAdminClient();

  const { data: existing, error: readError } = await admin
    .from("profiles")
    .select("id, name, role, profile_photo, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (readError) return { ok: false, created: false, profile: null };

  if (existing) {
    // Backfill only empty fields — never clobber what the user already set.
    const patch = {};
    if (name && !existing.name) patch.name = name;
    if (photo && !existing.profile_photo) patch.profile_photo = photo;
    if (Object.keys(patch).length === 0) {
      return { ok: true, created: false, profile: existing };
    }
    const { data: updated, error: updateError } = await admin
      .from("profiles")
      .update(patch)
      .eq("id", userId)
      .select("id, name, role, profile_photo, created_at")
      .maybeSingle();
    if (updateError) return { ok: true, created: false, profile: existing };
    return { ok: true, created: false, profile: updated ?? existing };
  }

  // Race-safe: two tabs can reach this at once. upsert with ignoreDuplicates
  // makes the loser a no-op rather than an error.
  const { error: insertError } = await admin
    .from("profiles")
    .upsert(
      { id: userId, name: name ?? "", profile_photo: photo ?? null },
      { onConflict: "id", ignoreDuplicates: true }
    );

  if (insertError) return { ok: false, created: false, profile: null };

  const { data: after } = await admin
    .from("profiles")
    .select("id, name, role, profile_photo, created_at")
    .eq("id", userId)
    .maybeSingle();

  return { ok: true, created: true, profile: after ?? null };
}

/**
 * True when the user still needs the onboarding name step.
 *
 * The `on_auth_user_created` trigger fills `name` from the email local-part, so
 * an email signup arrives already "named" (e.g. ahmed@gmail.com -> "ahmed")
 * without the user ever choosing it. That auto-derived value is treated as
 * not-yet-named so the user gets asked properly.
 *
 * `onboarding_completed` in auth metadata is what makes this terminate: without
 * it, a user whose real name genuinely equals their email local-part would be
 * asked on every single sign-in.
 */
export function needsOnboarding(profile, { email = null, metadata = null } = {}) {
  if (metadata && metadata.onboarding_completed) return false;
  if (!profile) return true;

  const name = (profile.name ?? "").trim();
  if (!name) return true;

  if (email && typeof email === "string" && email.includes("@")) {
    const localPart = email.split("@")[0].trim().toLowerCase();
    if (localPart && name.toLowerCase() === localPart) return true;
  }
  return false;
}

/**
 * Sign-up intent: what the user SAID they came here to do.
 *
 * THIS IS A LABEL, NOT A PERMISSION. It decides which greeting and default
 * landing page someone sees, nothing more. Real instructor authority is still
 * ownership of an academies row (see academy-repository.js) and is enforced by
 * RLS. A user can freely edit their own auth metadata from the browser, so
 * gating anything on this value would be a privilege-escalation bug.
 */
export const SIGNUP_INTENTS = ["student", "instructor"];

export function normalizeIntent(value) {
  return SIGNUP_INTENTS.includes(value) ? value : null;
}

/** Updates the caller's own name under RLS (never via the admin client). */
export async function updateOwnName(name, { intent = null } = {}) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return { ok: false, reason: "unauthenticated" };

  const clean = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (clean.length < 2) return { ok: false, reason: "invalid" };

  const { error } = await supabase
    .from("profiles")
    .update({ name: clean })
    .eq("id", user.id);

  if (error) return { ok: false, reason: "write_failed" };

  // Mark onboarding done so the step is never shown again, even if the chosen
  // name happens to match the email local-part the trigger had guessed.
  // profiles.name is the app's source of truth, but auth metadata is what the
  // Supabase dashboard's "Display name" column reads — and what the OAuth
  // providers populate. Mirroring it keeps an OTP signup looking the same as a
  // Google one instead of showing NULL. Both keys: Google sets both.
  const metadata = { onboarding_completed: true, name: clean, full_name: clean };
  const cleanIntent = normalizeIntent(intent);
  if (cleanIntent) metadata.signup_intent = cleanIntent;

  const { error: metaError } = await supabase.auth.updateUser({ data: metadata });
  if (metaError) {
    // Non-fatal: the name is saved. Worst case the user is asked once more.
    console.warn("[auth] could not set onboarding_completed:", metaError.message);
  }

  return { ok: true };
}
