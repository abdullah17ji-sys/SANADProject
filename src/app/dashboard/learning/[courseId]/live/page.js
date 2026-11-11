import { notFound } from "next/navigation";
import { listSessions } from "@/services/live-session-service";
import { StudentLiveView } from "./student-live-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live sessions | SANAD" };

/** FR57: a student's live sessions for one course: join when live, upcoming, past. */
export default async function StudentLivePage({ params }) {
  const { courseId } = await params;
  const state = await listSessions(courseId);
  if (!state.ok) notFound();
  return <StudentLiveView courseId={courseId} state={state} />;
}
