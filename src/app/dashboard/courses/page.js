import {
  listOwnAcademies,
  listOwnCourses,
} from "@/repositories/course-repository";
import { CoursesView } from "@/app/dashboard/courses/courses-view";

export const metadata = { title: "Courses | SANAD" };

// Per-user data under RLS — never cache.
export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  // The dashboard layout already redirects signed-out visitors.
  const [academies, courses] = await Promise.all([
    listOwnAcademies(),
    listOwnCourses(),
  ]);
  return <CoursesView academies={academies} courses={courses} />;
}
