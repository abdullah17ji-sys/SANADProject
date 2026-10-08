import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { isInstructor } from "@/repositories/academy-repository";
import {
  getOwnProfile,
  needsOnboarding,
} from "@/repositories/profile-repository";
import { getInstructorOverview } from "@/repositories/overview-repository";
import { DashboardView } from "@/app/dashboard/dashboard-view";

export const metadata = { title: "Dashboard | SANAD" };

// Greets the signed-in user by name, so never cache it.
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?next=%2Fdashboard");

  const profile = await getOwnProfile();
  if (
    needsOnboarding(profile, {
      email: user.email,
      metadata: user.user_metadata,
    })
  ) {
    redirect("/onboarding");
  }

  const owns = await isInstructor();
  const audience =
    owns || user.user_metadata?.signup_intent === "instructor"
      ? "instructor"
      : "student";

  const overview =
    audience === "instructor" ? await getInstructorOverview() : null;

  return (
    <DashboardView
      audience={audience}
      name={profile?.name ?? ""}
      overview={overview}
    />
  );
}
