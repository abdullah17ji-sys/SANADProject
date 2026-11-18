import { notFound } from "next/navigation";
import { BriefSchema, SyllabusSchema } from "@/lib/studio/schemas";
import { hasOpenRouter } from "@/lib/studio/config";
import { getStudioProject, listStudioLessons } from "@/repositories/studio-repository";
import { SyllabusView } from "@/components/studio/syllabus/syllabus-view";

export const metadata = { title: "Syllabus | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Generation runs three model calls (draft, critique, refine) inside one Server Action.
export const maxDuration = 300;

/** A lesson "has content" once anything was generated for it (warned about before removal). */
function hasGenerated(lesson) {
  return (
    lesson.contentStatus === "ready" ||
    lesson.quizStatus === "ready" ||
    lesson.storyboardStatus === "ready" ||
    Boolean(lesson.content || lesson.quiz || lesson.storyboard)
  );
}

export default async function StudioSyllabusPage({ params }) {
  const { projectId } = await params;
  // The layout already 404s for invalid ids, non-instructors and other people's projects.
  const project = await getStudioProject(projectId);
  if (!project) notFound();

  const brief = BriefSchema.safeParse(project.brief);
  const syllabus = SyllabusSchema.safeParse(project.syllabus);
  const lessons = brief.success ? await listStudioLessons(project.id) : [];

  return (
    <SyllabusView
      projectId={project.id}
      brief={
        brief.success
          ? {
              title: brief.data.title,
              level: brief.data.level,
              estimatedHours: brief.data.estimatedHours,
              outcomes: brief.data.outcomes,
            }
          : null
      }
      initialSyllabus={syllabus.success ? syllabus.data : null}
      contentLessonIds={lessons.filter(hasGenerated).map((l) => l.lessonKey)}
      aiConfigured={hasOpenRouter()}
    />
  );
}
