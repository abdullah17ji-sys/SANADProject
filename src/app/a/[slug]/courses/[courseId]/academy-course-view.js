"use client";

import { Header } from "@/components/home/header";
import { Footer } from "@/components/home/footer";
import { StudentCourseView } from "@/app/dashboard/explore/[courseId]/student-course-view";

/** A course opened from the academy's landing page, kept inside the academy's own layout. */
export function AcademyCourseView({ academy, home, loginHref, ...props }) {
  return (
    <div className="flex flex-1 flex-col bg-paper">
      <Header studentLoginHref={loginHref} />
      <main className="flex-1">
        <StudentCourseView
          {...props}
          back={{ href: home, label: academy.name }}
        />
      </main>
      <Footer />
    </div>
  );
}
