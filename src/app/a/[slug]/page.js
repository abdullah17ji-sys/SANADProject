import { cache } from "react";
import { notFound } from "next/navigation";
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
  const academy = await loadAcademy(slug);
  if (!academy) notFound();
  return <AcademyPublicView academy={academy} />;
}
