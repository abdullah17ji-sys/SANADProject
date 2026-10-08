"use client";

import { useTranslations } from "next-intl";
import { InstructorOverview } from "@/components/dashboard/instructor-overview";

export function DashboardView({ audience, name, overview }) {
  const t = useTranslations("Auth");

  if (audience === "instructor") {
    return <InstructorOverview name={name} overview={overview} />;
  }

  return (
    <div className="p-6 sm:p-8">
      <div className="shadow-soft rounded-2xl border border-border bg-paper-raised p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {t("dashboardGreeting." + audience + ".greeting")}
        </h1>

        {name ? (
          <p className="mt-1.5 text-sm font-medium text-primary">{name}</p>
        ) : null}

        <p className="mt-4 text-[15px] leading-relaxed text-ink-soft">
          {t("welcome.building")}
        </p>
      </div>
    </div>
  );
}
