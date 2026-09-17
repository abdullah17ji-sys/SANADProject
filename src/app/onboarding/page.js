import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import {
  getOwnProfile,
  needsOnboarding,
  normalizeIntent,
} from "@/repositories/profile-repository";
import { OnboardingForm } from "@/app/onboarding/onboarding-form";
import { AuthSplitLayout } from "@/components/auth/auth-split-layout";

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
  if (!stillNeeded) redirect("/welcome");

  // Keep the artwork consistent with the door they came through: a student
  // being asked their name should not be reading "build your academy".
  const variant = normalizeIntent(user.user_metadata?.signup_intent) ?? "default";

  return (
    <AuthSplitLayout variant={variant}>
      <OnboardingForm />
    </AuthSplitLayout>
  );
}
