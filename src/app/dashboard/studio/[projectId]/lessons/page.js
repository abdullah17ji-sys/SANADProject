import { notFound } from "next/navigation";
import { hasOpenRouter } from "@/lib/studio/config";
import { getStudioProject, listStudioLessons } from "@/repositories/studio-repository";
import { toListLesson } from "@/lib/studio/lessons/status";
import { LessonsView } from "@/components/studio/lessons/lessons-view";

export const metadata = { title: "Lessons | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Each "generate lesson" Server Action call can take a few minutes on the writer model.
export const maxDuration = 300;

/** Lessons tab: every lesson of the syllabus, grouped by module, with bulk generation. */
export default async function StudioLessonsPage({ params }) {
  const { projectId } = await params;
  const project = await getStudioProject(projectId);
  if (!project) notFound();
  const lessons = project.syllabus ? await listStudioLessons(project.id) : [];

  return (
    <LessonsView
      projectId={project.id}
      language={project.language}
      syllabus={project.syllabus}
      lessons={lessons.map(toListLesson)}
      aiConfigured={hasOpenRouter()}
    />
  );
}
