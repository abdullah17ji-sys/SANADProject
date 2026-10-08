import { getOwnAcademy } from "@/repositories/academy-repository";
import { ContactSettings } from "@/app/dashboard/settings/contact/contact-settings";
import { requireInstructorSettings } from "@/app/dashboard/settings/instructor-only";

export const metadata = { title: "Contact settings | SANAD" };
export const dynamic = "force-dynamic";

export default async function ContactSettingsPage() {
  await requireInstructorSettings();
  return <ContactSettings academy={await getOwnAcademy()} />;
}
