import { getAuthenticatedUser } from "@/lib/supabase/server";
import { NotificationsSettings } from "@/app/dashboard/settings/notifications/notifications-settings";

export const metadata = { title: "Notifications | SANAD" };
export const dynamic = "force-dynamic";

export default async function NotificationsSettingsPage() {
  const user = await getAuthenticatedUser();
  return (
    <NotificationsSettings
      prefs={user?.user_metadata?.notification_prefs ?? {}}
    />
  );
}
