import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { isInstructorAccount } from "@/repositories/academy-repository";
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

  const audience = (await isInstructorAccount()) ? "instructor" : "student";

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
