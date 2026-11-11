import { notFound } from "next/navigation";
import { getStudyPlanPage } from "@/services/study-plan-service";
import { loadStudentCourse } from "../data";
import { StudyPlanView } from "./study-plan-view";

export const dynamic = "force-dynamic";
// Building a plan waits for the AI tips (one model call).
export const maxDuration = 60;
export const metadata = { title: "Study plan | SANAD" };

/** FR56: the student's personal study plan for this course. */
export default async function StudyPlanPage({ params }) {
  const { courseId } = await params;
  const course = await loadStudentCourse(courseId);
  if (!course) notFound();

  const state = await getStudyPlanPage(courseId);
  if (!state.ok) notFound();

  return (
    <StudyPlanView
      course={{
        id: course.id,
        title: course.title,
        materials: course.materials.map((m) => ({ id: m.id, title: m.title })),
      }}
      state={state}
    />
  );
}
