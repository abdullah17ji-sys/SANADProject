import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { slugFromHost, requestHost } from "@/lib/academies/url";
import {
  academyCoursesBase,
  joinAcademyHref,
  showJoinInvite,
} from "@/lib/academies/public-page";
import { getPublicAcademy } from "@/repositories/academy-repository";
import { AcademyPublicView } from "@/app/a/[slug]/academy-public-view";

// Depends on the visitor (the owner may preview a hidden academy) — never cache.
export const dynamic = "force-dynamic";

// generateMetadata and the page share one lookup per request.
const loadAcademy = cache(getPublicAcademy);

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const academy = await loadAcademy(slug);
  if (!academy) return { title: "SANAD" };
  return {
    title: `${academy.name} | SANAD`,
    description: academy.description.slice(0, 160) || undefined,
    // A hidden academy is only ever rendered for its owner; keep it out of search engines.
    robots: academy.mode === "preview" ? { index: false } : undefined,
  };
}

export default async function PublicAcademyPage({ params }) {
  const { slug } = await params;
  const [academy, user, requestHeaders] = await Promise.all([
    loadAcademy(slug),
    getAuthenticatedUser(),
    headers(),
  ]);
  if (!academy) notFound();
  const onOwnSubdomain = slugFromHost(requestHost(requestHeaders)) === slug;
  const joinHref = showJoinInvite({
    signedIn: Boolean(user),
    mode: academy.mode,
    maintenance: academy.maintenance,
  })
    ? joinAcademyHref(slug, { onOwnSubdomain })
    : null;
  return (
    <AcademyPublicView
      academy={academy}
      joinHref={joinHref}
      loginHref={joinAcademyHref(slug, { onOwnSubdomain })}
      coursesBase={academyCoursesBase(slug, { onOwnSubdomain })}
    />
  );
}
