import { getAuthenticatedUser } from "@/lib/supabase/server";
import { SecuritySettings } from "@/app/dashboard/settings/security/security-settings";
import { passwordCapability } from "@/lib/auth/password-validation";

export const metadata = { title: "Security | SANAD" };
export const dynamic = "force-dynamic";

export default async function SecuritySettingsPage() {
  const user = await getAuthenticatedUser();
  return (
    <SecuritySettings
      contact={user?.email ?? user?.phone ?? ""}
      lastSignIn={user?.last_sign_in_at ?? null}
      providers={user?.app_metadata?.providers ?? []}
      passwordCapability={passwordCapability(user)}
    />
  );
}
