import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Identity resolution and account deduplication.
 *
 * Every entry point funnels through `ensureUserForContact`, which resolves a
 * *canonical* contact (E.164 phone / lowercased email — see lib/auth/contact.js)
 * to exactly one auth user, creating it only when none exists.
 *
 * Deduplication guarantees:
 *   - "0512345678", "+966512345678" and "٠٥١٢٣٤٥٦٧٨" normalise to one identity
 *     before they ever reach this module, so they cannot fork an account.
 *   - "A@B.co" and "a@b.co" likewise.
 *   - Repeated sign-in through the same channel always finds the existing row.
 *   - A concurrent double-submit that loses the create race is recovered by
 *     re-resolving instead of surfacing an error (see below).
 *
 * Cross-channel linking (email OTP -> Google) is handled
 * by Supabase itself via verified-email identity linking, NOT by custom merge
 * logic here. Merging accounts by hand is how people lose data; we never do it.
 */

export class IdentityError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "IdentityError";
    this.code = code; // "missing_migration" | "lookup_failed" | "create_failed"
  }
}

async function findUserId(admin, identity) {
  const { data, error } = await admin.rpc("find_user_id_by_contact", {
    p_email: identity.channel === "email" ? identity.email : null,
    p_phone: identity.channel === "email" ? null : identity.phone,
  });

  if (error) {
    // PGRST202 = function not found in schema cache.
    const missing =
      error.code === "PGRST202" ||
      /find_user_id_by_contact/i.test(error.message ?? "");
    if (missing) {
      throw new IdentityError(
        "missing_migration",
        "Apply supabase/migrations/0001_auth_support.sql — find_user_id_by_contact is missing.",
      );
    }
    throw new IdentityError("lookup_failed", error.message);
  }
  return data ?? null;
}

/**
 * Find or create the auth user for a verified contact.
 * Returns { userId, created }.
 *
 * The contact is treated as verified because the caller only reaches this
 * function after Authentica confirmed the OTP — hence email_confirm /
 * phone_confirm are set, which is also what makes the account eligible for
 * Supabase's verified-email identity linking later.
 */
export async function ensureUserForContact(identity) {
  const admin = createAdminClient();

  const existing = await findUserId(admin, identity);
  if (existing) return { userId: existing, created: false };

  const payload =
    identity.channel === "email"
      ? { email: identity.email, email_confirm: true }
      : { phone: identity.phone, phone_confirm: true };

  const { data, error } = await admin.auth.admin.createUser(payload);

  if (error) {
    // Lost a race with a concurrent request for the same contact (double-tap,
    // two tabs). The unique constraint is the source of truth; re-resolve.
    const again = await findUserId(admin, identity);
    if (again) return { userId: again, created: false };
    throw new IdentityError("create_failed", error.message);
  }

  if (!data?.user?.id) {
    const again = await findUserId(admin, identity);
    if (again) return { userId: again, created: false };
    throw new IdentityError("create_failed", "Supabase returned no user");
  }

  return { userId: data.user.id, created: true };
}

/**
 * The auth user's own metadata. Used to read the `onboarding_completed` flag,
 * which is what stops us re-asking for a name forever when someone's chosen
 * name happens to equal their email local-part.
 */
export async function getUserMetadata(userId) {
  if (!userId) return {};
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) return {};
    return data?.user?.user_metadata ?? {};
  } catch {
    return {};
  }
}

/**
 * Merge keys into the auth user's metadata without disturbing the rest.
 *
 * Read-modify-write rather than a bare update, so a concurrent write cannot
 * drop `onboarding_completed`. Best effort: the caller has already signed in by
 * this point, and losing a cosmetic label must never fail a sign-in.
 */
export async function mergeUserMetadata(userId, patch, current = null) {
  if (!userId || !patch || Object.keys(patch).length === 0) return false;
  try {
    const admin = createAdminClient();
    const existing = current ?? (await getUserMetadata(userId));
    const { error } = await admin.auth.admin.updateUserById(userId, {
      user_metadata: { ...existing, ...patch },
    });
    return !error;
  } catch {
    return false;
  }
}
