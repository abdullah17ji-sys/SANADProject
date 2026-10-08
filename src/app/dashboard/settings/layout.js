import { SettingsShell } from "@/components/settings/settings-shell";
import { isInstructorAccount } from "@/repositories/academy-repository";

export default async function SettingsLayout({ children }) {
  return (
    <SettingsShell instructor={await isInstructorAccount()}>
      {children}
    </SettingsShell>
  );
}
