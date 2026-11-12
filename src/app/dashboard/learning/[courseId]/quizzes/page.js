import { notFound } from "next/navigation";
import { listCourseQuizzes } from "@/repositories/student-quiz-repository";
import { QuizzesSection } from "@/app/dashboard/explore/[courseId]/student-course-view";
import { loadStudentCourse } from "../data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Exams | SANAD" };

/** The course's Exams tab: published quizzes with the student's best score. */
export default async function CourseQuizzesPage({ params }) {
  const { courseId } = await params;
  const course = await loadStudentCourse(courseId);
  // Quizzes are for enrolled students only (the owner's preview has no Exams tab).
  if (!course?.isEnrolled) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl p-4 sm:p-8">
      <QuizzesSection
        courseId={courseId}
        quizzes={await listCourseQuizzes(courseId)}
      />
    </div>
  );
}
