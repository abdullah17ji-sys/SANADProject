import { headers } from "next/headers";
import { getOwnAcademy } from "@/repositories/academy-repository";
import { GeneralSettings } from "@/app/dashboard/settings/general/general-settings";

export const metadata = { title: "Settings | SANAD" };

// Per-user data under RLS — never cache.
export const dynamic = "force-dynamic";

export default async function GeneralSettingsPage() {
  const [academy, requestHeaders] = await Promise.all([
    getOwnAcademy(),
    headers(),
  ]);
  const host = requestHeaders.get("host") ?? "";
  return <GeneralSettings academy={academy} siteHost={host} />;
}
