"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Award, Download, ShieldAlert } from "lucide-react";
import { btnPrimary, card, cx, formatDate } from "@/components/courses/ui";

export function MyCertificatesView({ certificates }) {
  const t = useTranslations("StudentCertificates");
  const locale = useLocale();

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">
        {t("title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{t("subtitle")}</p>

      {certificates.length === 0 ? (
        <div
          className={cx(
            card,
            "mt-6 flex flex-col items-center py-12 text-center",
          )}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Award className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-ink">
            {t("emptyTitle")}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-ink-soft">
            {t("emptyBody")}
          </p>
          <Link href="/dashboard/learning" className={cx(btnPrimary, "mt-5")}>
            {t("toLearning")}
          </Link>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {certificates.map((c) => {
            const revoked = c.status === "revoked";
            return (
              <li key={c.id} className={cx(card, "flex h-full flex-col")}>
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={cx(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                      revoked
                        ? "bg-danger/10 text-danger"
                        : "bg-warning/15 text-warning",
                    )}
                  >
                    {revoked ? (
                      <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Award className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  {revoked ? (
                    <span className="rounded-full bg-danger/10 px-2.5 py-0.5 text-[12px] font-semibold text-danger">
                      {t("revoked")}
                    </span>
                  ) : null}
                </div>
                <p className="mt-3 truncate text-[12px] font-medium text-ink-muted">
                  {c.academyName}
                </p>
                <h2
                  dir="auto"
                  className="mt-0.5 text-[15px] font-semibold break-words text-ink"
                >
                  {c.courseTitle}
                </h2>
                <p className="mt-2 text-[12px] text-ink-muted">
                  {t("issuedOn", { date: formatDate(c.issueDate, locale) })} ·{" "}
                  <span dir="ltr" className="font-mono">
                    {c.code}
                  </span>
                </p>
                <div className="mt-auto pt-4">
                  <Link
                    href={`/certificates/${c.code}`}
                    target="_blank"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-primary hover:bg-primary-soft"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {revoked ? t("view") : t("open")}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
