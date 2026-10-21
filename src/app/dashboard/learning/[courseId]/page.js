import { notFound, redirect } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { getCourseForStudent } from "@/repositories/learning-repository";
import { CourseContentView } from "./course-content-view";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) return {};
  const course = await getCourseForStudent(courseId);
  return { title: course ? `${course.title} | SANAD` : "Course | SANAD" };
}

export default async function CourseContentPage({ params, searchParams }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();

  const course = await getCourseForStudent(courseId);
  if (!course) notFound();

  // Only enrolled students and the course owner can use the content player.
  // Non-enrolled visitors are redirected to the public course page to enroll.
  // TODO: RLS — getCourseForStudent already enforces enrollment via Supabase RLS;
  //       this redirect is a UX guard, not the security gate.
  if (!course.isEnrolled && !course.isOwner) {
    redirect(`/dashboard/explore/${courseId}`);
  }

  const sp = await searchParams;
  const initialMaterialId = idSchema.safeParse(sp?.m).success ? sp.m : null;

  return <CourseContentView course={course} initialMaterialId={initialMaterialId} />;
}
