import { notFound } from "next/navigation";
import { isInstructor } from "@/repositories/academy-repository";
import { listStudioProjects } from "@/repositories/studio-repository";
import { hasOpenRouter } from "@/lib/studio/config";
import { listCoursesForStudio } from "@/lib/studio/builder/service";
import { StudioHubView } from "@/components/studio/hub/studio-hub-view";

export const metadata = { title: "AI Studio | SANAD" };
export const dynamic = "force-dynamic";

export default async function StudioHubPage() {
  // The dashboard layout already redirects signed-out visitors.
  if (!(await isInstructor())) notFound();

  const [projects, courses] = await Promise.all([listStudioProjects(), listCoursesForStudio()]);
  return (
    <StudioHubView
      configured={hasOpenRouter()}
      courses={courses}
      projects={projects.map((p) => ({
        id: p.id,
        title: p.title,
        idea: p.idea,
        stage: p.stage,
        language: p.language,
        level: p.level,
        updatedAt: p.updatedAt,
        hasBrief: Boolean(p.brief),
      }))}
    />
  );
}
