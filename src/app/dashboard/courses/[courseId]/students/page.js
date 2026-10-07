import { notFound } from "next/navigation";
import { getOwnCourse } from "@/repositories/course-repository";
import { listCourseStudents } from "@/repositories/quiz-repository";
import { StudentsView } from "@/app/dashboard/courses/[courseId]/students/students-view";

export const metadata = { title: "Students | SANAD" };
export const dynamic = "force-dynamic";

export default async function CourseStudentsPage({ params }) {
  const { courseId } = await params;
  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  const data = await listCourseStudents(course.id);
  if (!data) notFound();

  return <StudentsView data={data} materialCount={course.materials.length} />;
}
