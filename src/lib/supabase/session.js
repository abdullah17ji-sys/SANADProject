import { randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Minting a real Supabase session after Authentica has verified an OTP.
 *
 * This is the bridge the plan called out as the one unproven piece. Authentica
 * returns a boolean, but every RLS policy in the schema depends on auth.uid()
 * from a Supabase-issued JWT — so the session must come from Supabase.
 *
 * Supabase exposes no public "create a session for this user id" admin call,
 * so each channel uses the best available primitive:
 *
 *   email -> generateLink('magiclink') yields a hashed_token, which we redeem
 *            server-side with verifyOtp({token_hash}). No password is touched.
 *
 *   phone -> no generateLink equivalent exists. We set a single-use random
 *            password, immediately consume it, and discard it. It never leaves
 *            this function, is never shown to anyone, and is replaced on every
 *            sign-in. REQUIRES the Supabase Phone provider to be enabled
 *            (Authentication -> Providers -> Phone). Enabling it does not make
 *            Supabase send any SMS — Authentica still does that.
 *
 * Cookies are written by the cookie-bound server client, which is only legal
 * inside a Route Handler or Server Action (Next.js 16) — both callers are
 * Route Handlers.
 */

export class SessionMintError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SessionMintError";
    this.code = code; // "phone_provider_disabled" | "mint_failed"
  }
}

async function mintForEmail(email) {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });

  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) {
    throw new SessionMintError(
      "mint_failed",
      error?.message || "Supabase did not return a magic-link token",
    );
  }

  const supabase = await createServerSupabase();
  const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "email",
  });
  if (verifyError) {
    throw new SessionMintError("mint_failed", verifyError.message);
  }
  return { accessToken: verified?.session?.access_token ?? null };
}

async function mintForPhone(userId, phone) {
  const admin = createAdminClient();
  // 32 bytes of entropy; base64url keeps it inside GoTrue's accepted charset.
  const ephemeral = randomBytes(32).toString("base64url");

  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    password: ephemeral,
  });
  if (updateError) {
    throw new SessionMintError("mint_failed", updateError.message);
  }

  const supabase = await createServerSupabase();
  const { data: signedIn, error: signInError } =
    await supabase.auth.signInWithPassword({
      phone,
      password: ephemeral,
    });

  if (signInError) {
    const disabled = /phone.*(disabled|not enabled|unsupported)/i.test(
      signInError.message ?? "",
    );
    throw new SessionMintError(
      disabled ? "phone_provider_disabled" : "mint_failed",
      signInError.message,
    );
  }
  return { accessToken: signedIn?.session?.access_token ?? null };
}

/** Signs the user in on this request's site. Returns the new session's access token. */
export async function mintSession(identity, userId) {
  if (identity.channel === "email") return mintForEmail(identity.email);
  return mintForPhone(userId, identity.phone);
}
