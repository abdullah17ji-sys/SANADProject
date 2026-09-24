import { headers } from "next/headers";
import { getOwnAcademy } from "@/repositories/academy-repository";
import { AcademyView } from "@/app/dashboard/academy/academy-view";

export const metadata = { title: "Academy | SANAD" };

// Per-user data under RLS — never cache.
export const dynamic = "force-dynamic";

export default async function AcademyPage() {
  // The dashboard layout already redirects signed-out visitors.
  const [academy, requestHeaders] = await Promise.all([getOwnAcademy(), headers()]);
  // Display only: shows the instructor what their academy address looks like.
  const siteHost = requestHeaders.get("host") ?? "";
  return <AcademyView academy={academy} siteHost={siteHost} />;
}
