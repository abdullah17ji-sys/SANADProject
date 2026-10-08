import { listAcademyEnrollments } from "@/repositories/quiz-repository";
import { listOwnAcademies } from "@/repositories/course-repository";
import { AcademyStudentsView } from "@/app/dashboard/students/academy-students-view";

export const metadata = { title: "Students | SANAD" };

// Per-user data under RLS — never cache.
export const dynamic = "force-dynamic";

export default async function AcademyStudentsPage() {
  const [data, academies] = await Promise.all([
    listAcademyEnrollments(),
    listOwnAcademies(),
  ]);
  return (
    <AcademyStudentsView
      data={data ?? { enrollments: [], courses: [] }}
      academyName={academies[0]?.name ?? ""}
    />
  );
}
