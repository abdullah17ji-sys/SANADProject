"use client";

import { useLocale, useTranslations } from "next-intl";
import { Award, Download, ShieldAlert } from "lucide-react";
import { cx, formatDate } from "@/components/courses/ui";
import { BandTitle, StudentBand } from "@/components/dashboard/student-band";
import { Button } from "@/components/ui/button";
import { EmptyCard } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";

/**
 * Certificates (69:658 / 69:755). Earned certificates are drawn as certificate
 * cards in the same gold-ruled style as the preview in the frame.
 */
export function MyCertificatesView({ certificates }) {
  const t = useTranslations("StudentCertificates");
  const locale = useLocale();

  return (
    <div className="w-full">
      <StudentBand>
        <BandTitle>{t("title")}</BandTitle>
        <p className="mt-3 text-lg text-on-green">{t("subtitle")}</p>
      </StudentBand>

      <div className="mx-auto w-full max-w-7xl p-4 sm:p-8">
        {certificates.length === 0 ? (
          <EmptyCard
            as="h2"
            icon={Award}
            title={t("emptyTitle")}
            body={t("emptyBody")}
            action={
              <Button kind="green" href="/dashboard/learning">
                {t("toLearning")}
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {certificates.map((c) => {
              const revoked = c.status === "revoked";
              return (
                <li
                  key={c.id}
                  className={cx(
                    "flex h-full flex-col items-center rounded-3xl border-2 bg-paper-raised p-6 text-center",
                    revoked ? "border-border" : "border-warm",
                  )}
                >
                  {revoked ? (
                    <ShieldAlert
                      className="h-8 w-8 text-danger"
                      aria-hidden="true"
                    />
                  ) : (
                    <Award className="h-8 w-8 text-warm" aria-hidden="true" />
                  )}
                  {revoked ? (
                    <Tag tone="danger" className="mt-3">
                      {t("revoked")}
                    </Tag>
                  ) : null}
                  <h2
                    dir="auto"
                    className="mt-3 font-display text-2xl break-words text-ink"
                  >
                    {c.courseTitle}
                  </h2>
                  <p
                    dir="auto"
                    className="mt-3 w-full border-t border-border pt-3 text-base text-ink-soft"
                  >
                    {c.academyName}
                  </p>
                  <p className="mt-1 text-sm text-ink-muted">
                    {t("issuedOn", { date: formatDate(c.issueDate, locale) })} -{" "}
                    <span dir="ltr" className="font-mono">
                      {c.code}
                    </span>
                  </p>
                  <div className="mt-auto pt-5">
                    <Button
                      kind="outline"
                      href={`/certificates/${c.code}`}
                      target="_blank"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {revoked ? t("view") : t("open")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
