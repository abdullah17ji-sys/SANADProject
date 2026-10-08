import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getOwnProfile } from "@/repositories/profile-repository";
import { ProfileSettings } from "@/app/dashboard/settings/profile/profile-settings";

export const metadata = { title: "Profile | SANAD" };
export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const [user, profile] = await Promise.all([
    getAuthenticatedUser(),
    getOwnProfile(),
  ]);
  return (
    <ProfileSettings
      name={profile?.name ?? ""}
      email={user?.email ?? ""}
      phone={user?.phone ?? ""}
    />
  );
}
