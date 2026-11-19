import { after } from "next/server";
import { notFound } from "next/navigation";
import { listSessions } from "@/services/live-session-service";
import { syncCourseRecordings } from "@/services/live-recording-service";
import { InstructorLiveView } from "./instructor-live-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live sessions | SANAD" };

const unfinished = (s) =>
  s.recording?.status === "processing" ||
  (s.recording?.status === "recording" && s.phase !== "live");

/** FR29 – FR32: the instructor schedules, edits, cancels and starts live sessions. */
export default async function CourseLivePage({ params }) {
  const { courseId } = await params;
  const state = await listSessions(courseId);
  if (!state.ok || !state.isOwner) notFound();

  // FR66: publish recordings that finished since the last visit, after the response so the
  // page doesn't wait on LiveKit (the webhook does this too, but can't reach a dev server).
  // The sync uses the service role only, no request cookies, as after() requires.
  const pending = state.sessions.filter(unfinished);
  if (pending.length) after(() => syncCourseRecordings(pending));

  return <InstructorLiveView courseId={courseId} state={state} />;
}
