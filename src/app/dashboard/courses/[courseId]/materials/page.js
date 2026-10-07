import { notFound } from "next/navigation";
import { getOwnCourse } from "@/repositories/course-repository";
import { MaterialsManager } from "@/components/courses/materials-manager";

export const metadata = { title: "Materials | SANAD" };
export const dynamic = "force-dynamic";
// The material actions on this page run AI ingestion in after(), which shares this limit.
export const maxDuration = 60;

export default async function CourseMaterialsPage({ params }) {
  const { courseId } = await params;
  const course = await getOwnCourse(courseId);
  if (!course) notFound();

  return (
    <section className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6">
      <MaterialsManager
        key={course.id}
        courseId={course.id}
        materials={course.materials}
      />
    </section>
  );
}
