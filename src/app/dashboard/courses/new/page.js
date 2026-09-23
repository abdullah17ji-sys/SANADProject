import { redirect } from "next/navigation";
import { listOwnAcademies } from "@/repositories/course-repository";
import { NewCourseView } from "@/app/dashboard/courses/new/new-course-view";

export const metadata = { title: "New course | SANAD" };
export const dynamic = "force-dynamic";

export default async function NewCoursePage() {
  const academies = await listOwnAcademies();
  // No academy yet: the courses page shows the "create your academy" step.
  if (academies.length === 0) redirect("/dashboard/courses");
  return <NewCourseView academies={academies} />;
}
