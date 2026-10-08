"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { btnPrimary, cx } from "@/components/courses/ui";

export function NoAcademy() {
  const t = useTranslations("Settings.general");
  return (
    <div className="shadow-soft rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center">
      <p className="text-base font-semibold text-ink">{t("noAcademyTitle")}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">
        {t("noAcademyBody")}
      </p>
      <Link href="/dashboard/academy" className={cx(btnPrimary, "mt-5")}>
        {t("createAcademy")}
      </Link>
    </div>
  );
}
