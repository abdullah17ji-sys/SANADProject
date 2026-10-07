import { notFound } from "next/navigation";
import { getOwnCourse } from "@/repositories/course-repository";
import { CourseOverviewView } from "@/app/dashboard/courses/[courseId]/course-overview-view";

export const metadata = { title: "Course | SANAD" };
export const dynamic = "force-dynamic";
// The material actions on this page run AI ingestion in after(), which shares this limit.
export const maxDuration = 60;

export default async function CoursePage({ params }) {
  const { courseId } = await params;
  // Same cached query as the layout, so this costs nothing extra.
  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  return <CourseOverviewView course={course} />;
}
