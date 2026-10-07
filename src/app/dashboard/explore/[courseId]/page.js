import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { getCourseForStudent } from "@/repositories/learning-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { listCourseQuizzes } from "@/repositories/student-quiz-repository";
import { getCourseSurvey } from "@/repositories/student-survey-repository";
import { StudentCourseView } from "@/app/dashboard/explore/[courseId]/student-course-view";

export const metadata = { title: "Course | SANAD" };
export const dynamic = "force-dynamic";

export default async function StudentCoursePage({ params }) {
  const { courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  // null = doesn't exist OR not visible to this user (draft, hidden academy):
  // same 404 either way.
  const [course, instructor] = await Promise.all([
    getCourseForStudent(courseId),
    isInstructorAccount(),
  ]);
  if (!course) notFound();
  // Quizzes are for enrolled students only (the database returns [] otherwise).
  const [quizzes, survey] = course.isEnrolled
    ? await Promise.all([listCourseQuizzes(courseId), getCourseSurvey(courseId)])
    : [[], null];
  return (
    <StudentCourseView
      course={course}
      quizzes={quizzes}
      survey={survey}
      viewerIsInstructor={instructor}
    />
  );
}
