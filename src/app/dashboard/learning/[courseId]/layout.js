import { notFound, redirect } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { StudentCourseShell } from "@/components/learning/student-course-shell";
import { loadStudentCourse } from "./data";

export const dynamic = "force-dynamic";

/**
 * The student's course workspace: lessons, the AI assistant, flashcards and the study plan
 * share one header and tab bar. Only enrolled students and the owner (preview) get in.
 */
export default async function StudentCourseLayout({ children, params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();

  const course = await loadStudentCourse(courseId);
  if (!course) notFound();
  // UX guard; RLS on materials, chunks and chats is the real gate.
  if (!course.isEnrolled && !course.isOwner)
    redirect(`/dashboard/explore/${courseId}`);

  return (
    <StudentCourseShell
      course={{
        id: course.id,
        title: course.title,
        academyName: course.academy?.name ?? null,
        isEnrolled: course.isEnrolled,
        progress: course.progress,
      }}
    >
      {children}
    </StudentCourseShell>
  );
}
