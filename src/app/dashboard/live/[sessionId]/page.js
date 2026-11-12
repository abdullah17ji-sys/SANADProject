import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import {
  getCourseRole,
  getSession,
} from "@/repositories/live-session-repository";
import { LiveRoom } from "./live-room";
import { sessionEnd } from "@/lib/live/sessions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live session | SANAD" };

/**
 * The live room (FR32 – FR35, FR44, FR45, FR57). The page only checks the caller can see the
 * session; the token is issued by joinSessionAction when the room mounts, after the
 * service re-checks the rules (host = course owner, students only while live).
 */
export default async function LiveSessionPage({ params }) {
  const { sessionId } = await params;
  if (!idSchema.safeParse(sessionId).success) notFound();

  const found = await getSession(sessionId);
  if (!found.ok) notFound();
  const role = await getCourseRole(found.session.courseId);
  if (!role.ok || (!role.isOwner && !role.isEnrolled)) notFound();

  return (
    <LiveRoom
      session={{
        id: found.session.id,
        title: found.session.title,
        courseId: found.session.courseId,
        courseTitle: role.course.title,
        endsAt: sessionEnd(found.session),
      }}
      backHref={
        role.isOwner
          ? `/dashboard/courses/${found.session.courseId}/live`
          : `/dashboard/learning/${found.session.courseId}/live`
      }
    />
  );
}
