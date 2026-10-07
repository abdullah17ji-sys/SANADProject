import { notFound } from "next/navigation";
import { getOwnCourse } from "@/repositories/course-repository";
import { getSurvey } from "@/repositories/survey-repository";
import { SurveyEditor } from "@/app/dashboard/courses/[courseId]/survey/survey-editor";

export const metadata = { title: "Survey | SANAD" };
export const dynamic = "force-dynamic";

export default async function CourseSurveyPage({ params }) {
  const { courseId } = await params;
  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  const data = await getSurvey(course.id);
  if (!data) notFound();

  return <SurveyEditor courseId={course.id} survey={data.survey} />;
}
