import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import {
  getAttemptResult,
  getQuizForStudent,
} from "@/repositories/student-quiz-repository";
import { StudentQuizView } from "@/app/dashboard/explore/[courseId]/quizzes/[quizId]/student-quiz-view";

export const metadata = { title: "Quiz | SANAD" };
export const dynamic = "force-dynamic";
// AI feedback is generated in after() of the submit action posted to this route.
export const maxDuration = 60;

/**
 * One quiz for an enrolled student:
 *   ?attempt=<id>        -> that submitted attempt's result
 *   attempt in progress  -> the questions (no answers) and the timer
 *   otherwise            -> intro with Start and past attempts
 * Loading this page never starts an attempt; only the Start button does.
 */
export default async function StudentQuizPage({ params, searchParams }) {
  const { courseId, quizId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();
  if (!idSchema.safeParse(quizId).success) notFound();

  // null = doesn't exist, not published, or the caller isn't enrolled: same 404.
  const quiz = await getQuizForStudent(quizId);
  if (!quiz || quiz.courseId !== courseId) notFound();

  const { attempt } = await searchParams;
  let result = null;
  if (typeof attempt === "string" && idSchema.safeParse(attempt).success) {
    result = await getAttemptResult(attempt);
    if (!result || result.quizId !== quiz.id) notFound();
  }

  return <StudentQuizView quiz={quiz} result={result} />;
}
