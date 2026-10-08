import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getOwnProfile } from "@/repositories/profile-repository";
import { TeamSettings } from "@/app/dashboard/settings/team/team-settings";

export const metadata = { title: "Team | SANAD" };
export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const [user, profile] = await Promise.all([
    getAuthenticatedUser(),
    getOwnProfile(),
  ]);
  return (
    <TeamSettings
      name={profile?.name ?? ""}
      contact={user?.email ?? user?.phone ?? ""}
    />
  );
}
