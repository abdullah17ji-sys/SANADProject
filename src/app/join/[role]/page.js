import { Suspense } from "react";
import { notFound } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { academySlugOfRequest } from "@/lib/academies/host-context";
import { getPublicAcademy } from "@/repositories/academy-repository";

const ROLES = ["student", "instructor"];

export async function generateMetadata({ params }) {
  const { role } = await params;
  return {
    title:
      role === "instructor"
        ? "Create your academy | SANAD"
        : "Start learning | SANAD",
  };
}

// Same reasoning as /login: the form reads searchParams (?next, ?error), so the
// page must be per-request. Prerendering also breaks next-intl context during
// the useSearchParams bailout (ENVIRONMENT_FALLBACK).
export const dynamic = "force-dynamic";

/**
 * The two front doors: /join/student and /join/instructor.
 *
 * Same passwordless flow behind both — only the artwork, the heading and the
 * recorded sign-up intent differ. Nothing here grants instructor access; that
 * comes from owning an academies row and is enforced by RLS. Someone who walks
 * through the instructor door gets instructor branding and nothing more.
 *
 * Signed-in visitors are bounced away by src/proxy.js before they arrive.
 */
export default async function JoinPage({ params }) {
  const { role } = await params;
  if (!ROLES.includes(role)) notFound();

  // On an academy's own site, students sign in to that academy (its own session).
  const slug = await academySlugOfRequest();
  const site = slug ? await getPublicAcademy(slug) : null;
  const academy = site
    ? {
        name: site.name,
        description: site.description,
        logoUrl: site.logoUrl,
        primaryColor: site.primaryColor,
      }
    : null;

  return (
    <AuthSplitLayout variant={role} academy={academy}>
      <Suspense
        fallback={
          <div className="h-80 w-full max-w-sm animate-pulse rounded-xl bg-paper-sunken" />
        }
      >
        <LoginForm role={role} />
      </Suspense>
    </AuthSplitLayout>
  );
}
