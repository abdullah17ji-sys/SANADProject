import { getOwnAcademy } from "@/repositories/academy-repository";
import { MaintenanceSettings } from "@/app/dashboard/settings/maintenance/maintenance-settings";

export const metadata = { title: "Maintenance mode | SANAD" };
export const dynamic = "force-dynamic";

export default async function MaintenanceSettingsPage() {
  return <MaintenanceSettings academy={await getOwnAcademy()} />;
}
