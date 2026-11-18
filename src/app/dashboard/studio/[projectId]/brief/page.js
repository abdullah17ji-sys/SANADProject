import { notFound } from "next/navigation";
import { getStudioProject } from "@/repositories/studio-repository";
import { hasOpenRouter } from "@/lib/studio/config";
import { BriefSchema } from "@/lib/studio/schemas";
import { getProjectIntake } from "@/lib/studio/brief/projects";
import { BriefWorkspace } from "@/components/studio/brief/brief-workspace";

export const metadata = { title: "Course brief | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// generateBriefAction (planner model, one retry on invalid output) runs inside this limit.
export const maxDuration = 300;

export default async function StudioBriefPage({ params }) {
  const { projectId } = await params;
  // The layout already checked the id, the instructor and ownership; this is the same cheap,
  // RLS-bound read (and a 404 if the project disappeared in between).
  const project = await getStudioProject(projectId);
  if (!project) notFound();

  const { targetHours } = await getProjectIntake(project.id);
  const brief = project.brief ? BriefSchema.safeParse(project.brief) : null;

  return (
    <BriefWorkspace
      configured={hasOpenRouter()}
      project={{
        id: project.id,
        title: project.title,
        idea: project.idea,
        language: project.language,
        audience: project.audience,
        level: project.level,
        stage: project.stage,
        updatedAt: project.updatedAt,
      }}
      intake={{ targetHours }}
      brief={brief?.success ? brief.data : null}
      // A stored brief that no longer validates is still shown so the instructor can fix it.
      rawBrief={brief && !brief.success ? project.brief : null}
    />
  );
}
