import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { siteKeyFromHeaders } from "@/lib/auth/active-session";
import { claimActiveSession } from "@/services/active-session-service";
import {
  ensureProfile,
  needsOnboarding,
  normalizeIntent,
} from "@/repositories/profile-repository";
import {
  HOME_DESTINATION,
  onboardingPath,
  safeRedirectPath,
} from "@/lib/auth/redirect";
import { signupIntentFor } from "@/lib/auth/signup-intent";

/**
 * GET /auth/callback — where Google returns.
 *
 * No service-role key and no custom session minting: Supabase issues the
 * session itself from the PKCE code. A Route Handler is also the only place
 * Next.js 16 allows the auth cookies to be written.
 *
 * Account linking across providers (email OTP -> Google)
 * is performed by Supabase on verified email match. We deliberately do not
 * merge accounts ourselves — see supabase/migrations and AUTH-065/068.
 */
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);

  // The provider can return an error instead of a code (user hit "cancel",
  // consent withdrawn, misconfigured client).
  const providerError = searchParams.get("error");
  if (providerError) {
    const reason =
      providerError === "access_denied" ? "oauth_cancelled" : "oauth_failed";
    return NextResponse.redirect(`${origin}/login?error=${reason}`);
  }

  const code = searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  // Validated before use — an attacker controls this query parameter.
  const next = safeRedirectPath(searchParams.get("next"), HOME_DESTINATION);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data?.user) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  // NFR04: this session replaces any other on the same site (never throws).
  const site = siteKeyFromHeaders(request.headers);
  await claimActiveSession({
    userId: data.user.id,
    site,
    accessToken: data.session?.access_token,
  });

  // The on_auth_user_created trigger normally fills these from provider
  // metadata. This is the repair path for when it does not fire or fails.
  const meta = data.user.user_metadata ?? {};
  const name = meta.full_name || meta.name || null;
  const photo = meta.avatar_url || meta.picture || null;

  const state = await ensureProfile(data.user.id, { name, photo });
  // OAuth supplies a real display name, so this normally resolves to false and
  // the user goes straight in.
  const mustOnboard = state.ok
    ? needsOnboarding(state.profile, {
        email: data.user.email,
        metadata: data.user.user_metadata,
      })
    : true;

  // Which door they left from. A label only — see login-form.js.
  const intent = signupIntentFor({
    door: normalizeIntent(searchParams.get("as")),
    current: meta.signup_intent,
    site,
  });
  if (intent && meta.signup_intent !== intent) {
    // Best effort: losing a cosmetic label must not fail a completed sign-in.
    await supabase.auth.updateUser({ data: { signup_intent: intent } });
  }

  if (mustOnboard) {
    return NextResponse.redirect(`${origin}${onboardingPath(next)}`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
