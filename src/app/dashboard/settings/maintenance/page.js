import { getOwnAcademy } from "@/repositories/academy-repository";
import { MaintenanceSettings } from "@/app/dashboard/settings/maintenance/maintenance-settings";
import { requireInstructorSettings } from "@/app/dashboard/settings/instructor-only";

export const metadata = { title: "Maintenance mode | SANAD" };
export const dynamic = "force-dynamic";

export default async function MaintenanceSettingsPage() {
  await requireInstructorSettings();
  return <MaintenanceSettings academy={await getOwnAcademy()} />;
}
