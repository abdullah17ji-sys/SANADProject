import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { isInstructor } from "@/repositories/academy-repository";
import { getOwnProfile } from "@/repositories/profile-repository";
import { WelcomeCard } from "@/app/welcome/welcome-card";

export const metadata = { title: "Welcome | SANAD" };

// Greets the signed-in user by name, so never cache it.
export const dynamic = "force-dynamic";

/**
 * Landing pad straight after a completed sign-up.
 *
 * Temporary: the real workspaces (/teach, /learn) do not exist yet, so this
 * stands in and sends people back to the homepage.
 *
 * How the audience is decided, in priority order:
 *   1. Owning an academy — the real, RLS-enforced definition of an instructor.
 *   2. Otherwise the sign-up intent the user picked during onboarding, which is
 *      a self-declared LABEL carrying no permissions.
 *   3. Otherwise student, the common case.
 *
 * Data outranks the declared label deliberately: someone who actually owns an
 * academy is an instructor whatever they once ticked.
 */
export default async function WelcomePage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?next=%2Fwelcome");

  const owns = await isInstructor();
  const audience =
    owns || user.user_metadata?.signup_intent === "instructor"
      ? "instructor"
      : "student";

  const profile = await getOwnProfile();

  return <WelcomeCard audience={audience} name={profile?.name ?? ""} />;
}
