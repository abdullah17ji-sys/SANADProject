import { notFound } from "next/navigation";
import { idSchema } from "@/lib/quizzes/validation";
import { getOwnCourse } from "@/repositories/course-repository";
import { getQuiz, listQuizSubmissions } from "@/repositories/quiz-repository";
import { getCourseIngestionStatus } from "@/lib/ai/rag/retrieve";
import { isGenerationConfigured } from "@/services/quiz-generation-service";
import { QuizEditor } from "@/app/dashboard/courses/[courseId]/quizzes/[quizId]/quiz-editor";
import { QuizSubmissions } from "@/app/dashboard/courses/[courseId]/quizzes/[quizId]/quiz-submissions";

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

  const submissions = await listQuizSubmissions(quiz.id);

  const status = await getCourseIngestionStatus(course.id).catch((error) => {
    console.error("ingestion status failed:", error);
    return null;
  });
  const materials = (status?.materials ?? [])
    .filter((m) => m.searchable)
    .map(({ id, title }) => ({ id, title }));

  return (
    <div className="space-y-6">
      <QuizEditor
        courseId={course.id}
        quiz={quiz}
        materials={materials}
        aiConfigured={isGenerationConfigured()}
      />
      {submissions ? <QuizSubmissions data={submissions} /> : null}
    </div>
  );
}
