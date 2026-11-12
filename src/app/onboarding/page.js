import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import {
  getOwnProfile,
  needsOnboarding,
} from "@/repositories/profile-repository";
import { OnboardingForm } from "@/app/onboarding/onboarding-form";
import { AuthCardLayout } from "@/components/auth/auth-card-layout";
import { HOME_DESTINATION, safeRedirectPath } from "@/lib/auth/redirect";

export const metadata = { title: "Welcome | SANAD" };

/**
 * Name capture for accounts that arrived without one (OTP sign-ups). OAuth
 * users normally skip this because the trigger copies their provider name.
 *
 * The check happens here, next to the data, rather than in a layout — per the
 * Next.js auth guide, layouts do not re-run on every navigation. proxy.js only
 * does the optimistic bounce; this is the real gate.
 */
export default async function OnboardingPage({ searchParams }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?next=%2Fonboarding");

  const profile = await getOwnProfile();
  const stillNeeded = needsOnboarding(profile, {
    email: user.email,
    metadata: user.user_metadata,
  });
  // Validated before use — an attacker controls this query parameter.
  const { next } = await searchParams;
  const destination = safeRedirectPath(
    typeof next === "string" ? next : null,
    HOME_DESTINATION,
  );
  if (!stillNeeded) redirect(destination);

  return (
    <AuthCardLayout>
      <OnboardingForm next={destination} />
    </AuthCardLayout>
  );
}
