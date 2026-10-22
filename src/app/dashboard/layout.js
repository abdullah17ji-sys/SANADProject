import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getOwnProfile } from "@/repositories/profile-repository";
import {
  getOwnAcademy,
  isInstructorAccount,
} from "@/repositories/academy-repository";
import { DashboardShell } from "@/components/dashboard/shell";

// Shows the signed-in user's name/email in the shell, so never cache it.
export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?next=%2Fdashboard");

  const [profile, academy, instructor] = await Promise.all([
    getOwnProfile(),
    getOwnAcademy(),
    isInstructorAccount(),
  ]);

  return (
    <DashboardShell
      userId={user.id}
      name={profile?.name ?? ""}
      email={user.email ?? user.phone ?? ""}
      photoUrl={profile?.photo_url ?? null}
      academy={academy ? { name: academy.name, slug: academy.slug } : null}
      instructor={instructor}
    >
      {children}
    </DashboardShell>
  );
}
