import { notFound } from "next/navigation";
import { z } from "zod";
import { hasElevenLabs, hasOpenRouter } from "@/lib/studio/config";
import { loadBuilder } from "@/lib/studio/builder/service";
import { LessonWorkspace } from "@/components/studio/builder/lesson-workspace";

export const metadata = { title: "Lesson | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Content, quiz, scenes, voice-over and publishing run as Server Actions from this page.
export const maxDuration = 300;

const idSchema = z.string().uuid();

/** One lesson, end to end: content -> quiz -> storyboard -> video -> publish. */
export default async function LessonWorkspacePage({ params }) {
  const { projectId, lessonId } = await params;
  if (!idSchema.safeParse(lessonId).success) notFound();
  const data = await loadBuilder(projectId);
  if (!data) notFound();
  const index = data.lessons.findIndex((l) => l.id === lessonId);
  if (index < 0) notFound();

  return (
    <LessonWorkspace
      projectId={data.project.id}
      course={data.course}
      lesson={data.lessons[index]}
      previous={data.lessons[index - 1] ?? null}
      next={data.lessons[index + 1] ?? null}
      aiConfigured={hasOpenRouter()}
      voiceConfigured={hasElevenLabs()}
    />
  );
}
