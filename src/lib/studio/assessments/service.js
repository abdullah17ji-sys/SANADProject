import { z } from "zod";
import { hasOpenRouter } from "@/lib/studio/config";
import { BriefSchema, LessonContentSchema, SyllabusSchema } from "@/lib/studio/schemas";
import { StudioAIError, generateStructured } from "@/mastra/studio/generate-structured";
import {
  getStudioLesson,
  getStudioProject,
  listStudioLessons,
  studioSession,
  syllabusEntry,
  updateStudioLesson,
  updateStudioProject,
} from "@/repositories/studio-repository";
import {
  finalExamDraftSchema,
  finalExamRequest,
  lessonQuizDraftSchema,
  lessonQuizRequest,
} from "@/lib/studio/assessments/generation";
import { finalizeQuestions, validateQuiz } from "@/lib/studio/assessments/quiz-utils";

/**
 * AI Studio assessments: one quiz per lesson (writer model) and a course final exam (planner
 * model). Server-only; every function runs under the caller's Supabase session (RLS + explicit
 * ownership through getStudioProject) and returns { ok: true, ... } | { ok: false, reason }.
 */

const idSchema = z.string().uuid();

/** Prefix on studio_lessons.error so we only ever clear our own error (the column is shared). */
const ERROR_PREFIX = "quiz: ";

const LESSON_QUIZ_TIMEOUT_MS = 150_000;
const FINAL_EXAM_TIMEOUT_MS = 240_000;

function aiFailure(error) {
  if (error instanceof StudioAIError) return { ok: false, reason: error.kind };
  return { ok: false, reason: "unknown" };
}

function describe(error) {
  const detail = error instanceof StudioAIError ? `${error.kind}: ${error.message}` : "unexpected error";
  return `${ERROR_PREFIX}${detail}`.slice(0, 500);
}

function ownError(lesson) {
  return typeof lesson.error === "string" && lesson.error.startsWith(ERROR_PREFIX);
}

/** The lesson and its project, both owned by the caller. */
async function loadLesson(lessonId) {
  if (!idSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  if (!(await studioSession())) return { ok: false, reason: "unauthenticated" };
  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return { ok: false, reason: "not_found" };
  const project = await getStudioProject(lesson.projectId);
  if (!project) return { ok: false, reason: "not_found" };
  return { ok: true, lesson, project };
}

async function loadProject(projectId) {
  if (!idSchema.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  if (!(await studioSession())) return { ok: false, reason: "unauthenticated" };
  const project = await getStudioProject(projectId);
  if (!project) return { ok: false, reason: "not_found" };
  return { ok: true, project };
}

function courseTitle(project) {
  return project.title || project.brief?.title || project.idea?.slice(0, 120) || "";
}

function courseLevel(project) {
  return project.brief?.level ?? project.level ?? "beginner";
}

// --- Lesson quiz ----------------------------------------------------------------------------

/**
 * Generate (or regenerate) the quiz of one lesson from its ready content.
 * quiz_status goes generating -> ready; on failure it falls back to "ready" if a previous quiz
 * is kept, otherwise "failed".
 * @param {string} lessonId
 * @returns {Promise<{ ok: true, lesson: object } | { ok: false, reason: string }>}
 */
export async function generateLessonQuiz(lessonId) {
  const loaded = await loadLesson(lessonId);
  if (!loaded.ok) return loaded;
  const { lesson, project } = loaded;

  const content = LessonContentSchema.safeParse(lesson.content);
  if (lesson.contentStatus !== "ready" || !content.success) return { ok: false, reason: "invalid" };
  if (!hasOpenRouter()) return { ok: false, reason: "not_configured" };

  const entry = syllabusEntry(project, lesson);
  const objectives = entry?.lesson.objectives ?? [];
  const hadQuiz = Boolean(lesson.quiz);

  const started = await updateStudioLesson(lesson.id, { quizStatus: "generating" });
  if (!started.ok) return started;

  try {
    const request = lessonQuizRequest({
      language: project.language,
      level: courseLevel(project),
      audience: project.brief?.audience ?? project.audience,
      courseTitle: courseTitle(project),
      moduleTitle: entry?.module.title,
      lessonTitle: lesson.title,
      objectives,
      content: content.data,
    });
    const { data } = await generateStructured({
      role: "writer",
      instructions: request.instructions,
      prompt: request.prompt,
      schema: lessonQuizDraftSchema({ objectiveCount: Math.max(1, objectives.length) }),
      timeoutMs: LESSON_QUIZ_TIMEOUT_MS,
      temperature: 0.5,
      maxOutputTokens: 8_000,
    });
    const quiz = buildQuiz(data, {
      language: project.language,
      objectives,
      idPrefix: "q",
      seed: lesson.id,
      passingScore: lesson.quiz?.passingScore ?? 70,
    });
    if (!quiz) throw new StudioAIError("invalid_output", "quiz failed final validation");

    const saved = await updateStudioLesson(lesson.id, {
      quiz,
      quizStatus: "ready",
      ...(ownError(lesson) && { error: null }),
    });
    if (!saved.ok) {
      // Don't leave the lesson stuck in "generating".
      await updateStudioLesson(lesson.id, { quizStatus: hadQuiz ? "ready" : "failed" });
      return saved;
    }
    return { ok: true, lesson: saved.lesson };
  } catch (error) {
    await updateStudioLesson(lesson.id, {
      quizStatus: hadQuiz ? "ready" : "failed",
      error: describe(error),
    });
    return aiFailure(error);
  }
}

/** Draft from the model -> QuizSchema value, or null if it doesn't validate. */
export function buildQuiz(draft, { language, objectives, idPrefix, seed, passingScore = 70 }) {
  const result = validateQuiz({
    title: draft.title,
    passingScore,
    questions: finalizeQuestions(draft.questions, { language, objectives, idPrefix, seed }),
  });
  return result.ok ? result.quiz : null;
}

/** Save an instructor-edited lesson quiz (validated with QuizSchema). */
export async function saveLessonQuiz(lessonId, quiz) {
  const loaded = await loadLesson(lessonId);
  if (!loaded.ok) return loaded;
  const valid = validateQuiz(quiz);
  if (!valid.ok) return { ok: false, reason: "invalid" };
  const saved = await updateStudioLesson(loaded.lesson.id, {
    quiz: valid.quiz,
    quizStatus: "ready",
    ...(ownError(loaded.lesson) && { error: null }),
  });
  if (!saved.ok) return saved;
  return { ok: true, lesson: saved.lesson };
}

/** Remove a lesson's quiz. */
export async function deleteLessonQuiz(lessonId) {
  const loaded = await loadLesson(lessonId);
  if (!loaded.ok) return loaded;
  const saved = await updateStudioLesson(loaded.lesson.id, {
    quiz: null,
    quizStatus: "empty",
    ...(ownError(loaded.lesson) && { error: null }),
  });
  if (!saved.ok) return saved;
  return { ok: true, lesson: saved.lesson };
}

// --- Final exam -----------------------------------------------------------------------------

/**
 * Generate the course final exam (15-25 questions over every module and outcome) from the
 * brief outcomes, the syllabus and the key points / summaries of lessons whose content is ready.
 * Saved to studio_projects.final_exam.
 * @param {string} projectId
 * @returns {Promise<{ ok: true, finalExam: object } | { ok: false, reason: string }>}
 */
export async function generateFinalExam(projectId) {
  const loaded = await loadProject(projectId);
  if (!loaded.ok) return loaded;
  const { project } = loaded;

  const syllabus = SyllabusSchema.safeParse(project.syllabus);
  if (!syllabus.success) return { ok: false, reason: "invalid" };
  if (!hasOpenRouter()) return { ok: false, reason: "not_configured" };

  const outcomes = briefOutcomes(project.brief);
  const lessons = await listStudioLessons(project.id);
  const modules = examModules(syllabus.data, lessons);

  try {
    const request = finalExamRequest({
      language: project.language,
      level: courseLevel(project),
      audience: project.brief?.audience ?? project.audience,
      courseTitle: courseTitle(project),
      outcomes,
      modules,
    });
    const { data } = await generateStructured({
      role: "planner",
      instructions: request.instructions,
      prompt: request.prompt,
      schema: finalExamDraftSchema({
        moduleIds: modules.map((m) => m.id),
        outcomeCount: Math.max(1, outcomes.length),
      }),
      timeoutMs: FINAL_EXAM_TIMEOUT_MS,
      temperature: 0.4,
      // 15-25 questions with explanations is ~6k tokens of JSON, and the model's hidden reasoning
      // counts against the same budget: at 16k it sometimes stopped ("length") with no answer.
      maxOutputTokens: 32_000,
    });
    const finalExam = buildQuiz(data, {
      language: project.language,
      objectives: outcomes,
      idPrefix: "fe",
      seed: project.id,
      passingScore: project.finalExam?.passingScore ?? 70,
    });
    if (!finalExam) throw new StudioAIError("invalid_output", "exam failed final validation");

    const saved = await updateStudioProject(project.id, { finalExam });
    if (!saved.ok) return saved;
    return { ok: true, finalExam: saved.project.finalExam };
  } catch (error) {
    return aiFailure(error);
  }
}

/** The brief's learning outcomes; tolerant of a brief that no longer fully validates. */
function briefOutcomes(brief) {
  const outcomes = BriefSchema.shape.outcomes.element;
  return (Array.isArray(brief?.outcomes) ? brief.outcomes : [])
    .map((o) => outcomes.safeParse(o))
    .filter((r) => r.success)
    .map((r) => r.data)
    .slice(0, 12);
}

/** Syllabus modules enriched with the summaries / key points of lessons that have content. */
export function examModules(syllabus, lessons) {
  const byKey = new Map(lessons.map((l) => [`${l.moduleKey}/${l.lessonKey}`, l]));
  return syllabus.modules.map((mod) => ({
    id: mod.id,
    title: mod.title,
    summary: mod.summary,
    lessons: mod.lessons.map((entry) => {
      const row = byKey.get(`${mod.id}/${entry.id}`);
      const content = row?.contentStatus === "ready" ? LessonContentSchema.safeParse(row.content) : null;
      return {
        title: entry.title,
        objectives: entry.objectives,
        summary: content?.success ? content.data.summary : entry.summary,
        keyPoints: content?.success ? content.data.keyPoints : [],
        // So the final exam can avoid repeating lesson-quiz questions.
        quizQuestions: Array.isArray(row?.quiz?.questions)
          ? row.quiz.questions.map((q) => q?.prompt).filter(Boolean).slice(0, 12)
          : [],
      };
    }),
  }));
}

/** Save an instructor-edited final exam (validated with QuizSchema). */
export async function saveFinalExam(projectId, quiz) {
  const loaded = await loadProject(projectId);
  if (!loaded.ok) return loaded;
  const valid = validateQuiz(quiz);
  if (!valid.ok) return { ok: false, reason: "invalid" };
  const saved = await updateStudioProject(loaded.project.id, { finalExam: valid.quiz });
  if (!saved.ok) return saved;
  return { ok: true, finalExam: saved.project.finalExam };
}

/** Remove the final exam. */
export async function deleteFinalExam(projectId) {
  const loaded = await loadProject(projectId);
  if (!loaded.ok) return loaded;
  // updateStudioProject skips undefined, so null clears the column.
  const saved = await updateStudioProject(loaded.project.id, { finalExam: null });
  if (!saved.ok) return saved;
  return { ok: true };
}
