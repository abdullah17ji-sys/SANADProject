import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getOwnProfile } from "@/repositories/profile-repository";
import {
  getOwnAcademy,
  isInstructorAccount,
} from "@/repositories/academy-repository";
import { DashboardShell } from "@/components/dashboard/shell";
import { headers } from "next/headers";
import { academySlugOfRequest } from "@/lib/academies/host-context";
import { requestHost, siteRoot } from "@/lib/academies/url";
import { SiteRootProvider } from "@/components/academy/site-root-provider";
import { getPublicAcademy } from "@/repositories/academy-repository";

// Shows the signed-in user's name/email in the shell, so never cache it.
export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?next=%2Fdashboard");

  const slug = await academySlugOfRequest();
  const root = siteRoot(requestHost(await headers()));
  const [profile, academy, instructor, site] = await Promise.all([
    getOwnProfile(),
    getOwnAcademy(),
    isInstructorAccount(),
    // On an academy's site the dashboard is that academy's student area, in its branding.
    slug ? getPublicAcademy(slug) : null,
  ]);
  const portal = site
    ? {
        name: site.name,
        slug,
        logoUrl: site.logoUrl,
        primaryColor: site.primaryColor,
      }
    : null;

  return (
    <SiteRootProvider root={root}>
      <DashboardShell
        userId={user.id}
        name={profile?.name ?? ""}
        email={user.email ?? user.phone ?? ""}
        photoUrl={profile?.photo_url ?? null}
        academy={academy ? { name: academy.name, slug: academy.slug } : null}
        instructor={instructor}
        portal={portal}
      >
        {children}
      </DashboardShell>
    </SiteRootProvider>
  );
}
