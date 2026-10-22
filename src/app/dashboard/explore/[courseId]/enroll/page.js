import { notFound, redirect } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { enrollPageState } from "@/lib/courses/enroll-flow";
import { getCourseForStudent } from "@/repositories/learning-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { EnrollView } from "@/app/dashboard/explore/[courseId]/enroll/enroll-view";

export const metadata = { title: "Join course | SANAD" };
export const dynamic = "force-dynamic";

export default async function EnrollPage({ params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  const [course, instructor] = await Promise.all([
    getCourseForStudent(courseId),
    isInstructorAccount(),
  ]);
  const state = enrollPageState(course, { viewerIsInstructor: instructor });
  if (state.notFound) notFound();
  if (state.redirect) redirect(state.redirect);
  return (
    <EnrollView
      course={course}
      blocked={state.blocked ?? null}
      enrolled={Boolean(state.enrolled)}
    />
  );
}
