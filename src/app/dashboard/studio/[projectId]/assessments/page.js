import { notFound } from "next/navigation";
import { hasOpenRouter } from "@/lib/studio/config";
import { getStudioProject, listStudioLessons } from "@/repositories/studio-repository";
import { toClientLesson } from "@/lib/studio/assessments/view-model";
import { AssessmentsView } from "@/components/studio/assessments/assessments-view";

export const metadata = { title: "Assessments | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Quiz / final-exam generation runs inside this page's Server Actions.
export const maxDuration = 300;

export default async function StudioAssessmentsPage({ params }) {
  const { projectId } = await params;
  // The layout already 404s for projects that aren't the caller's; this re-read is cheap (RLS).
  const project = await getStudioProject(projectId);
  if (!project) notFound();
  const lessons = await listStudioLessons(project.id);

  return (
    <AssessmentsView
      project={{
        id: project.id,
        language: project.language,
        hasSyllabus: Boolean(project.syllabus?.modules?.length),
        syllabus: project.syllabus
          ? { modules: project.syllabus.modules.map((m) => ({ id: m.id, title: m.title })) }
          : null,
        finalExam: project.finalExam ?? null,
      }}
      lessons={lessons.map(toClientLesson)}
      aiConfigured={hasOpenRouter()}
    />
  );
}
