import { notFound } from "next/navigation";
import { getOwnCourse } from "@/repositories/course-repository";
import { listQuizzes } from "@/repositories/quiz-repository";
import { QuizzesView } from "@/app/dashboard/courses/[courseId]/quizzes/quizzes-view";

export const metadata = { title: "Quizzes | SANAD" };
export const dynamic = "force-dynamic";

export default async function CourseQuizzesPage({ params }) {
  const { courseId } = await params;
  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  const quizzes = await listQuizzes(course.id);
  return <QuizzesView courseId={course.id} quizzes={quizzes} />;
}
