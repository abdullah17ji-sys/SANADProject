import { redirect } from "next/navigation";
import { getOwnProfile } from "@/repositories/profile-repository";
import { getStudentDashboard } from "@/repositories/student-dashboard-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { LearningView } from "@/app/dashboard/learning/learning-view";

export const metadata = { title: "My learning | SANAD" };
export const dynamic = "force-dynamic";

export default async function LearningPage() {
  // Instructor accounts don't join courses as students.
  if (await isInstructorAccount()) redirect("/dashboard");
  const [profile, dashboard] = await Promise.all([
    getOwnProfile(),
    getStudentDashboard(),
  ]);
  return (
    <LearningView
      profile={{
        name: profile?.name ?? "",
        photoUrl: profile?.photo_url ?? null,
        memberSince: profile?.created_at ?? null,
      }}
      dashboard={dashboard}
    />
  );
}
