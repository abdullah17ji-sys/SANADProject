import { notFound } from "next/navigation";
import { hasOpenRouter } from "@/lib/studio/config";
import { loadBuilder } from "@/lib/studio/builder/service";
import { BuilderView } from "@/components/studio/builder/builder-view";

export const metadata = { title: "AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// "Suggest the next lesson" runs the planner model inside a Server Action of this page.
export const maxDuration = 120;

/**
 * /dashboard/studio/<projectId>: the course's lessons, built one at a time. Each lesson opens
 * its own workspace (/build/<lessonId>). The layout already checked ownership.
 */
export default async function StudioProjectPage({ params }) {
  const { projectId } = await params;
  const data = await loadBuilder(projectId);
  if (!data) notFound();
  return <BuilderView data={data} aiConfigured={hasOpenRouter()} />;
}
