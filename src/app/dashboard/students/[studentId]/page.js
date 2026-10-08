import { notFound } from "next/navigation";
import { getAcademyStudent } from "@/repositories/quiz-repository";
import { StudentProfileView } from "@/app/dashboard/students/[studentId]/student-profile-view";

export const metadata = { title: "Student | SANAD" };

// Per-user data under RLS — never cache.
export const dynamic = "force-dynamic";

export default async function StudentProfilePage({ params }) {
  const { studentId } = await params;
  const student = await getAcademyStudent(studentId);
  if (!student) notFound();
  return <StudentProfileView student={student} />;
}
