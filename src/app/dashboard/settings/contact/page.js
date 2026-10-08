import { getOwnAcademy } from "@/repositories/academy-repository";
import { ContactSettings } from "@/app/dashboard/settings/contact/contact-settings";

export const metadata = { title: "Contact settings | SANAD" };
export const dynamic = "force-dynamic";

export default async function ContactSettingsPage() {
  return <ContactSettings academy={await getOwnAcademy()} />;
}
