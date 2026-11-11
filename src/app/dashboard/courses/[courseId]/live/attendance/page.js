import { notFound } from "next/navigation";
import { attendanceReport } from "@/services/live-session-service";
import { AttendanceView } from "./attendance-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Attendance | SANAD" };

/** FR36: attendance per live session and per student (owner only). */
export default async function AttendancePage({ params }) {
  const { courseId } = await params;
  const report = await attendanceReport(courseId);
  if (!report.ok) notFound();
  return <AttendanceView courseId={courseId} report={report} />;
}
