import { notFound } from "next/navigation";
import { getStudioProject, listStudioLessons, syllabusEntry } from "@/repositories/studio-repository";
import { hasOpenRouter } from "@/lib/studio/config";
import { ERROR_PREFIX, storyboardStats } from "@/lib/studio/storyboard/model";
import { StoryboardOverview } from "@/components/studio/storyboard/storyboard-overview";

export const metadata = { title: "Storyboard | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Generating a storyboard is two model calls (planner + narration writer).
export const maxDuration = 300;

export default async function StudioStoryboardPage({ params }) {
  const { projectId } = await params;
  const project = await getStudioProject(projectId);
  if (!project) notFound();
  const lessons = await listStudioLessons(project.id);

  const modules = (project.syllabus?.modules ?? []).map((m) => ({ key: m.id, title: m.title }));
  const rows = lessons.map((lesson) => ({
    id: lesson.id,
    moduleKey: lesson.moduleKey,
    position: lesson.position,
    title: lesson.title || syllabusEntry(project, lesson)?.lesson.title || lesson.lessonKey,
    hasContent: lesson.contentStatus === "ready" && Boolean(lesson.content),
    contentStatus: lesson.contentStatus,
    storyboardStatus: lesson.storyboardStatus,
    updatedAt: lesson.updatedAt,
    failed: Boolean(lesson.error?.startsWith(ERROR_PREFIX)),
    ...storyboardStats(lesson.storyboard),
  }));

  return (
    <StoryboardOverview
      projectId={project.id}
      language={project.language}
      aiConfigured={hasOpenRouter()}
      modules={modules}
      lessons={rows}
    />
  );
}
