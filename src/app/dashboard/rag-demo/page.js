// TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md).
// Delete this folder with the rest of the demo once the real Phase 2 chatbot exists.

import { notFound } from "next/navigation";
import { isInstructor } from "@/repositories/academy-repository";
import { listOwnCourses } from "@/repositories/course-repository";
import { getCourseIngestionStatus } from "@/lib/ai/rag/retrieve";
import { RagDemoView } from "@/app/dashboard/rag-demo/rag-demo-view";

export const metadata = { title: "RAG demo | SANAD" };
export const dynamic = "force-dynamic";
// The ask action (embedding + free chat model) runs inside this page's limit.
export const maxDuration = 60;

export default async function RagDemoPage() {
  // The dashboard layout already redirects signed-out visitors.
  if (!(await isInstructor())) notFound();

  const courses = (await listOwnCourses()).filter(
    (c) => c.status !== "archived",
  );
  const statuses = await Promise.all(
    courses.map((c) => getCourseIngestionStatus(c.id).catch(() => null)),
  );
  // Courses without a ready material are listed but can't be picked.
  return (
    <RagDemoView
      courses={courses.map((c, i) => ({
        id: c.id,
        title: c.title,
        ready: statuses[i]?.ready ?? 0,
      }))}
    />
  );
}
