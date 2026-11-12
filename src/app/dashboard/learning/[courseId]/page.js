import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { CourseContentView } from "./course-content-view";
import { loadStudentCourse } from "./data";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) return {};
  const course = await loadStudentCourse(courseId);
  return { title: course ? `${course.title} | SANAD` : "Course | SANAD" };
}

/** Lessons tab. The layout already checked access (enrolled student or owner). */
export default async function CourseContentPage({ params, searchParams }) {
  const { courseId } = await params;
  const course = await loadStudentCourse(courseId);
  if (!course) notFound();

  const sp = await searchParams;
  const initialMaterialId = idSchema.safeParse(sp?.m).success ? sp.m : null;
  const initialPage =
    Number.isInteger(Number(sp?.p)) && Number(sp.p) > 0 ? Number(sp.p) : null;

  return (
    <CourseContentView
      course={course}
      initialMaterialId={initialMaterialId}
      initialPage={initialPage}
    />
  );
}
