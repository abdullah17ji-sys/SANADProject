import { notFound } from "next/navigation";
import { z } from "zod";
import { getStudioLesson, getStudioProject } from "@/repositories/studio-repository";
import { hasOpenRouter } from "@/lib/studio/config";
import { ERROR_PREFIX } from "@/lib/studio/storyboard/model";
import { StoryboardEditor } from "@/components/studio/storyboard/storyboard-editor";

export const metadata = { title: "Storyboard editor | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Regenerating from the editor runs the same two model calls as the tab.
export const maxDuration = 300;

const idSchema = z.string().uuid();

export default async function StudioStoryboardEditorPage({ params }) {
  const { projectId, lessonId } = await params;
  if (!idSchema.safeParse(lessonId).success) notFound();
  const [project, lesson] = await Promise.all([
    getStudioProject(projectId),
    getStudioLesson(lessonId),
  ]);
  if (!project || !lesson || lesson.projectId !== project.id) notFound();

  return (
    <StoryboardEditor
      projectId={project.id}
      language={project.language}
      brand={project.settings.brand}
      aiConfigured={hasOpenRouter()}
      lesson={{
        id: lesson.id,
        title: lesson.title,
        hasContent: lesson.contentStatus === "ready" && Boolean(lesson.content),
        storyboardStatus: lesson.storyboardStatus,
        storyboard: lesson.storyboard,
        updatedAt: lesson.updatedAt,
        failed: Boolean(lesson.error?.startsWith(ERROR_PREFIX)),
      }}
    />
  );
}
