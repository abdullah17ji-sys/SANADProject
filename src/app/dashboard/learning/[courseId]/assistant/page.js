import { notFound, redirect } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { getAssistantPage } from "@/services/chatbot-service";
import { loadStudentCourse } from "../data";
import { AssistantView } from "./assistant-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask the course | SANAD" };

/** FR52: the course chatbot. ?s=<conversation id> opens a past conversation. */
export default async function AssistantPage({ params, searchParams }) {
  const { courseId } = await params;
  const course = await loadStudentCourse(courseId);
  if (!course) notFound();
  // Enrolled students chat; the owner gets an unsaved preview.
  if (!course.isEnrolled && !course.isOwner)
    redirect(`/dashboard/learning/${courseId}`);

  const { s } = await searchParams;
  const sessionId =
    typeof s === "string" && idSchema.safeParse(s).success ? s : null;

  const state = await getAssistantPage(courseId, sessionId);
  if (!state.ok) notFound();

  return (
    <AssistantView
      key={state.session?.id ?? "new"}
      courseId={courseId}
      courseTitle={course.title}
      materials={course.materials.map((m) => ({ id: m.id, title: m.title }))}
      state={state}
    />
  );
}
