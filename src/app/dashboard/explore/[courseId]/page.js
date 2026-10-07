import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { getCourseForStudent } from "@/repositories/learning-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { StudentCourseView } from "@/app/dashboard/explore/[courseId]/student-course-view";

export const metadata = { title: "Course | SANAD" };
export const dynamic = "force-dynamic";

export default async function StudentCoursePage({ params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  // null = doesn't exist OR not visible to this user (draft, hidden academy):
  // same 404 either way.
  const [course, instructor] = await Promise.all([
    getCourseForStudent(courseId),
    isInstructorAccount(),
  ]);
  if (!course) notFound();
  return <StudentCourseView course={course} viewerIsInstructor={instructor} />;
}
