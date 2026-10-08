import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getOwnProfile } from "@/repositories/profile-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { ProfileSettings } from "@/app/dashboard/settings/profile/profile-settings";

export const metadata = { title: "Profile | SANAD" };
export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const [user, profile, instructor] = await Promise.all([
    getAuthenticatedUser(),
    getOwnProfile(),
    isInstructorAccount(),
  ]);
  return (
    <ProfileSettings
      userId={user?.id ?? ""}
      name={profile?.name ?? ""}
      photoUrl={profile?.photo_url ?? null}
      instructor={instructor}
      email={user?.email ?? ""}
      phone={user?.phone ?? ""}
    />
  );
}
