/**
 * Pure rules for the student home page (no I/O, unit-tested directly):
 * where each card links to and what it lists.
 */

/** How many of each list the home page shows; the rest are one click away. */
export const LIMITS = { continue: 4, todo: 5 };

/**
 * Where an enrolled course opens from the dashboard and My learning: straight into its
 * lessons, at the next material to study (the lessons page picks it). The same address
 * works on SANAD and on academy sites. The second argument is kept for callers.
 */
export function courseHref(courseId, _options = {}) {
  return `/dashboard/learning/${courseId}`;
}

/** The course's overview page (quizzes, survey, certificate). */
function courseOverviewHref(courseId, { onAcademySite = false } = {}) {
  return onAcademySite
    ? `/courses/${courseId}`
    : `/dashboard/explore/${courseId}`;
}

/** The link for one to-do item. A ready certificate is issued by opening its course. */
export function todoHref(item, { onAcademySite = false } = {}) {
  switch (item.kind) {
    case "quiz_new":
    case "quiz_retry":
      return `/dashboard/explore/${item.courseId}/quizzes/${item.quizId}`;
    case "survey":
      return `/dashboard/explore/${item.courseId}/survey`;
    default:
      // A ready certificate is issued by opening the course's overview page.
      return courseOverviewHref(item.courseId, { onAcademySite });
  }
}

/** Courses to show under "Continue learning": unfinished, not archived, newest first (already sorted by the database). */
export function continueCourses(courses, limit = LIMITS.continue) {
  return courses.filter((c) => !c.completed && !c.archived).slice(0, limit);
}

/** Learning-page filters, in tab order. */
export const LEARNING_FILTERS = ["all", "inProgress", "completed"];

/** Courses for one learning-page filter tab. */
export function filterCourses(courses, filter) {
  if (filter === "completed") return courses.filter((c) => c.completed);
  if (filter === "inProgress") return courses.filter((c) => !c.completed);
  return courses;
}

/** Overall progress for the student profile: mean course progress and material totals. */
export function learningSummary(courses) {
  const materialsDone = courses.reduce((sum, c) => sum + c.materialsDone, 0);
  const materialsTotal = courses.reduce((sum, c) => sum + c.materialsTotal, 0);
  const overallPercent = courses.length
    ? Math.round(
        courses.reduce((sum, c) => sum + c.progressPercent, 0) / courses.length,
      )
    : 0;
  return { overallPercent, materialsDone, materialsTotal };
}
