import { getOwnAcademy } from "@/repositories/academy-repository";
import { PoliciesSettings } from "@/app/dashboard/settings/policies/policies-settings";

export const metadata = { title: "Legal policies | SANAD" };
export const dynamic = "force-dynamic";

export default async function PoliciesSettingsPage() {
  return <PoliciesSettings academy={await getOwnAcademy()} />;
}
