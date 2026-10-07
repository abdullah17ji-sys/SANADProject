import { notFound } from "next/navigation";
import { idSchema } from "@/lib/quizzes/validation";
import { getOwnCourse } from "@/repositories/course-repository";
import { getQuiz } from "@/repositories/quiz-repository";
import { QuizEditor } from "@/app/dashboard/courses/[courseId]/quizzes/[quizId]/quiz-editor";

export const metadata = { title: "Quiz | SANAD" };
export const dynamic = "force-dynamic";

export default async function QuizPage({ params }) {
  const { courseId, quizId } = await params;
  if (!idSchema.safeParse(quizId).success) notFound();

  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  const quiz = await getQuiz(quizId);
  // A quiz id from another course must not render under this course's URL.
  if (!quiz || quiz.courseId !== course.id) notFound();

  return <QuizEditor courseId={course.id} quiz={quiz} />;
}
