import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { getOwnCourse } from "@/repositories/course-repository";
import { CourseShell } from "@/components/courses/course-shell";

export const dynamic = "force-dynamic";

export default async function CourseLayout({ children, params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();

  // null for "doesn't exist" AND "not yours" — the same 404 either way, so the
  // page never confirms that someone else's course id exists.
  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  const shellCourse = {
    id: course.id,
    title: course.title,
    description: course.description,
    category: course.category,
    price: course.price,
    status: course.status,
    createdAt: course.createdAt,
    studentCount: course.studentCount,
    materialCount: course.materials.length,
    quizCount: course.quizCount,
  };

  return <CourseShell course={shellCourse}>{children}</CourseShell>;
}
