import { notFound } from "next/navigation";
import { listSessions } from "@/services/live-session-service";
import { InstructorLiveView } from "./instructor-live-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live sessions | SANAD" };

/** FR29 – FR32: the instructor schedules, edits, cancels and starts live sessions. */
export default async function CourseLivePage({ params }) {
  const { courseId } = await params;
  const state = await listSessions(courseId);
  if (!state.ok || !state.isOwner) notFound();
  return <InstructorLiveView courseId={courseId} state={state} />;
}
