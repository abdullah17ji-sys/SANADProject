import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { getOwnCourse } from "@/repositories/course-repository";
import { CourseDetailView } from "@/app/dashboard/courses/[courseId]/course-detail-view";

export const metadata = { title: "Course | SANAD" };
export const dynamic = "force-dynamic";
// The material actions on this page run AI ingestion in after(), which shares this limit.
export const maxDuration = 60;

export default async function CoursePage({ params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();

  // null for "doesn't exist" AND "not yours" — the same 404 either way, so the
  // page never confirms that someone else's course id exists.
  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  return <CourseDetailView course={course} />;
}
