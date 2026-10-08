import { getOwnAcademy } from "@/repositories/academy-repository";
import { PoliciesSettings } from "@/app/dashboard/settings/policies/policies-settings";
import { requireInstructorSettings } from "@/app/dashboard/settings/instructor-only";

export const metadata = { title: "Legal policies | SANAD" };
export const dynamic = "force-dynamic";

export default async function PoliciesSettingsPage() {
  await requireInstructorSettings();
  return <PoliciesSettings academy={await getOwnAcademy()} />;
}
