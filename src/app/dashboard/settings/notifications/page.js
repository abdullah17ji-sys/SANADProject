import { getAuthenticatedUser } from "@/lib/supabase/server";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { NotificationsSettings } from "@/app/dashboard/settings/notifications/notifications-settings";

export const metadata = { title: "Notifications | SANAD" };
export const dynamic = "force-dynamic";

export default async function NotificationsSettingsPage() {
  const [user, instructor] = await Promise.all([
    getAuthenticatedUser(),
    isInstructorAccount(),
  ]);
  return (
    <NotificationsSettings
      prefs={user?.user_metadata?.notification_prefs ?? {}}
      instructor={instructor}
    />
  );
}
