import { notFound } from "next/navigation";
import { z } from "zod";
import { isInstructor } from "@/repositories/academy-repository";
import { getStudioProject } from "@/repositories/studio-repository";
import { StudioShell } from "@/components/studio/studio-shell";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

/**
 * Every page under /dashboard/studio/<projectId>. Same 404 for "doesn't exist" and
 * "not yours". Pages load what they need themselves with getStudioProject (cheap, RLS-bound).
 */
export default async function StudioProjectLayout({ children, params }) {
  const { projectId } = await params;
  if (!idSchema.safeParse(projectId).success) notFound();
  if (!(await isInstructor())) notFound();
  const project = await getStudioProject(projectId);
  if (!project) notFound();

  return (
    <StudioShell
      project={{
        id: project.id,
        title: project.title,
        idea: project.idea,
        stage: project.stage,
        language: project.language,
        hasBrief: Boolean(project.brief),
      }}
    >
      {children}
    </StudioShell>
  );
}
