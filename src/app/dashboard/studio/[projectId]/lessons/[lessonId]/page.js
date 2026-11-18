import { notFound } from "next/navigation";
import { z } from "zod";
import { hasOpenRouter } from "@/lib/studio/config";
import { LessonContentSchema } from "@/lib/studio/schemas";
import {
  getStudioLesson,
  getStudioProject,
  listStudioLessons,
  syllabusEntry,
} from "@/repositories/studio-repository";
import { LessonEditor } from "@/components/studio/lessons/lesson-editor";

export const metadata = { title: "Lesson | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// "Regenerate with instruction" runs the writer model inside a Server Action.
export const maxDuration = 300;

const idSchema = z.string().uuid();

/** One lesson: rendered preview, editor, and targeted rewrites. */
export default async function StudioLessonPage({ params }) {
  const { projectId, lessonId } = await params;
  if (!idSchema.safeParse(lessonId).success) notFound();
  const [project, lesson] = await Promise.all([
    getStudioProject(projectId),
    getStudioLesson(lessonId),
  ]);
  if (!project || !lesson || lesson.projectId !== project.id) notFound();

  const entry = syllabusEntry(project, lesson);
  const siblings = await listStudioLessons(project.id);
  const index = siblings.findIndex((l) => l.id === lesson.id);
  const nav = (l) => (l ? { id: l.id, title: l.title } : null);
  // Stored content that no longer fits the schema (edited by hand in the DB, older version)
  // opens in the editor so the instructor can fix it; the preview shows what is there.
  const parsed = LessonContentSchema.safeParse(lesson.content);

  return (
    <LessonEditor
      key={`${lesson.id}:${lesson.updatedAt}`}
      projectId={project.id}
      language={project.language}
      aiConfigured={hasOpenRouter()}
      lesson={{
        id: lesson.id,
        title: lesson.title,
        contentStatus: lesson.contentStatus,
        content: parsed.success ? parsed.data : (lesson.content ?? null),
        contentValid: parsed.success,
        error: lesson.error,
        updatedAt: lesson.updatedAt,
        number: index + 1,
      }}
      entry={
        entry
          ? {
              moduleTitle: entry.module.title,
              kind: entry.lesson.kind,
              durationMinutes: entry.lesson.durationMinutes,
              objectives: entry.lesson.objectives,
              summary: entry.lesson.summary,
            }
          : null
      }
      previous={nav(index > 0 ? siblings[index - 1] : null)}
      next={nav(index >= 0 ? siblings[index + 1] : null)}
    />
  );
}
