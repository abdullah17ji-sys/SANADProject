"use client";

import { useTranslations } from "next-intl";
import { AcademyForm } from "@/components/academy/academy-form";

export function AcademyView({ academy, siteHost }) {
  const t = useTranslations("Academy");

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">
        {academy ? t("editTitle") : t("createTitle")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{academy ? t("editSubtitle") : t("createSubtitle")}</p>
      <div className="mt-6">
        {/* Same element in both modes, so its state survives create -> edit. */}
        <AcademyForm academy={academy} siteOrigin={siteHost} />
      </div>
    </div>
  );
}
