import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getOwnProfile, needsOnboarding } from "@/repositories/profile-repository";
import { OnboardingForm } from "@/app/onboarding/onboarding-form";
import { AuthCardLayout } from "@/components/auth/auth-card-layout";

export const metadata = { title: "Welcome | SANAD" };

/**
 * Name capture for accounts that arrived without one (OTP sign-ups). OAuth
 * users normally skip this because the trigger copies their provider name.
 *
 * The check happens here, next to the data, rather than in a layout — per the
 * Next.js auth guide, layouts do not re-run on every navigation. proxy.js only
 * does the optimistic bounce; this is the real gate.
 */
export default async function OnboardingPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?next=%2Fonboarding");

  const profile = await getOwnProfile();
  const stillNeeded = needsOnboarding(profile, {
    email: user.email,
    metadata: user.user_metadata,
  });
  if (!stillNeeded) redirect("/dashboard");

  return (
    <AuthCardLayout>
      <OnboardingForm />
    </AuthCardLayout>
  );
}
