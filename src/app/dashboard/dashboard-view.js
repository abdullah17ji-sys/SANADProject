"use client";

import { InstructorOverview } from "@/components/dashboard/instructor-overview";
import { StudentOverview } from "@/components/dashboard/student-overview";

export function DashboardView({ audience, name, photoUrl, overview, student }) {
  if (audience === "instructor") {
    return <InstructorOverview name={name} overview={overview} />;
  }
  return (
    <StudentOverview name={name} photoUrl={photoUrl} dashboard={student} />
  );
}
