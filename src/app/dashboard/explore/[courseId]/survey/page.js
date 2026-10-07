import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { getCourseForStudent } from "@/repositories/learning-repository";
import { getCourseSurvey } from "@/repositories/student-survey-repository";
import { StudentSurveyView } from "@/app/dashboard/explore/[courseId]/survey/student-survey-view";

export const metadata = { title: "Course survey | SANAD" };
export const dynamic = "force-dynamic";

/** The course survey for an enrolled student: the form, or "thanks" once sent. */
export default async function StudentSurveyPage({ params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();

  const course = await getCourseForStudent(courseId);
  if (!course?.isEnrolled) notFound();

  // null = no published survey (or no questions yet).
  const survey = await getCourseSurvey(courseId);
  if (!survey) notFound();

  return <StudentSurveyView course={course} survey={survey} />;
}
