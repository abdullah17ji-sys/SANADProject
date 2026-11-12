import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { isInstructorAccount } from "@/repositories/academy-repository";
import {
  getOwnProfile,
  needsOnboarding,
} from "@/repositories/profile-repository";
import { getInstructorOverview } from "@/repositories/overview-repository";
import { getStudentDashboard } from "@/repositories/student-dashboard-repository";
import { DashboardView } from "@/app/dashboard/dashboard-view";
import { AcademiesHub } from "@/app/dashboard/academies-hub";
import { onAcademySite } from "@/lib/academies/host-context";
import { rootDomain } from "@/lib/academies/url";
import { listMyAcademies } from "@/repositories/learning-repository";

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

  // SANAD itself is for instructors. Someone who only studies sees their academies here,
  // each one linking to its own site (where they sign in separately).
  if (audience === "student" && rootDomain() && !(await onAcademySite())) {
    return (
      <AcademiesHub
        name={profile?.name ?? ""}
        academies={await listMyAcademies()}
      />
    );
  }

  const [overview, student] =
    audience === "instructor"
      ? [await getInstructorOverview(), null]
      : [null, await getStudentDashboard()];

  return (
    <DashboardView
      audience={audience}
      name={profile?.name ?? ""}
      photoUrl={profile?.photo_url ?? null}
      overview={overview}
      student={student}
    />
  );
}
