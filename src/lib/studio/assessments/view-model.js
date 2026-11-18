/**
 * What the Assessments tab sends to the browser about a lesson: no lesson body, only what the
 * quiz UI needs. Pure, browser-safe.
 */
export function toClientLesson(lesson) {
  return {
    id: lesson.id,
    projectId: lesson.projectId,
    moduleKey: lesson.moduleKey,
    lessonKey: lesson.lessonKey,
    position: lesson.position,
    title: lesson.title,
    contentReady: lesson.contentStatus === "ready" && Boolean(lesson.content),
    contentStatus: lesson.contentStatus,
    quiz: lesson.quiz ?? null,
    quizStatus: lesson.quizStatus,
    quizError:
      typeof lesson.error === "string" && lesson.error.startsWith("quiz: ") ? lesson.error.slice(6) : null,
  };
}

/** Lessons grouped by syllabus module (falls back to one group per module key). */
export function groupByModule(lessons, syllabus) {
  const modules = Array.isArray(syllabus?.modules) ? syllabus.modules : [];
  const titles = new Map(modules.map((m) => [m.id, m.title]));
  const groups = [];
  const index = new Map();
  for (const lesson of [...lessons].sort((a, b) => a.position - b.position)) {
    if (!index.has(lesson.moduleKey)) {
      index.set(lesson.moduleKey, groups.length);
      groups.push({ key: lesson.moduleKey, title: titles.get(lesson.moduleKey) ?? lesson.moduleKey, lessons: [] });
    }
    groups[index.get(lesson.moduleKey)].lessons.push(lesson);
  }
  return groups;
}
