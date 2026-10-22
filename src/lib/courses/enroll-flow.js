/**
 * What the enroll page does for a course as the student sees it
 * (getCourseForStudent). RLS is still the gate on the insert itself.
 */
export function enrollPageState(course, { viewerIsInstructor }) {
  if (!course) return { notFound: true };
  // Not a redirect: joining re-renders this page, and the student must still
  // land on the Done step.
  if (course.isEnrolled) return { enrolled: true };
  if (course.isOwner) return { redirect: `/dashboard/courses/${course.id}` };
  // Instructor accounts don't join courses as students.
  if (viewerIsInstructor) return { blocked: "instructor" };
  if (course.blockReason) return { blocked: course.blockReason };
  return { ready: true };
}
