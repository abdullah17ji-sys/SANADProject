import { notFound } from "next/navigation";
import { getStudioProject, listStudioLessons } from "@/repositories/studio-repository";
import { hasElevenLabs, hasOpenRouter } from "@/lib/studio/config";
import { listProjectMediaSummary } from "@/lib/studio/pipeline/jobs";
import { computeStageStats, overallCompletion, projectFacts } from "@/lib/studio/pipeline/overview";
import { OverviewView } from "@/components/studio/overview/overview-view";

export const metadata = { title: "Overview | AI Studio | SANAD" };
export const dynamic = "force-dynamic";

/**
 * /dashboard/studio/<projectId>/overview: where the project stands across every stage — the next
 * step, the stage cards with counts and the course facts. The layout already checked ownership.
 */
export default async function StudioOverviewPage({ params }) {
  const { projectId } = await params;
  const project = await getStudioProject(projectId);
  if (!project) notFound();

  const [lessons, media] = await Promise.all([listStudioLessons(project.id), listProjectMediaSummary(project.id)]);
  const capabilities = { ai: hasOpenRouter(), voice: hasElevenLabs() };
  const stats = computeStageStats({ project, lessons, media, capabilities });

  return (
    <OverviewView
      projectId={project.id}
      stats={stats}
      completion={overallCompletion(stats)}
      facts={projectFacts(project, lessons)}
    />
  );
}
