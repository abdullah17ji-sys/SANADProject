"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, CheckCircle2, MinusCircle } from "lucide-react";
import { card, cx } from "@/components/courses/ui";
import { SessionTime } from "@/components/live/session-bits";

/** FR36: attendance per live session and per student. */
export function AttendanceView({ courseId, report }) {
  const t = useTranslations("Live");
  const locale = useLocale();

  return (
    <div className="space-y-6">
      <Link
        href={`/dashboard/courses/${courseId}/live`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("attendance.back")}
      </Link>
      <div>
        <h2 className="text-lg font-semibold text-ink">
          {t("attendance.title")}
        </h2>
        <p className="text-sm text-ink-soft">
          {t("attendance.subtitle", { percent: 50 })}
        </p>
      </div>

      {report.sessions.length === 0 ? (
        <p className={cx(card, "text-center text-sm text-ink-muted")}>
          {t("attendance.empty")}
        </p>
      ) : (
        <>
          <section
            className={cx(card, "overflow-x-auto p-0 sm:p-0")}
            aria-labelledby="per-student"
          >
            <h3
              id="per-student"
              className="border-b border-border px-5 py-3 text-sm font-semibold text-ink"
            >
              {t("attendance.perStudent")}
            </h3>
            <table className="w-full min-w-[28rem] text-sm">
              <thead className="text-start text-[12px] text-ink-muted">
                <tr>
                  <th className="px-5 py-2 text-start font-medium">
                    {t("attendance.student")}
                  </th>
                  <th className="px-5 py-2 text-start font-medium">
                    {t("attendance.sessionsAttended")}
                  </th>
                  <th className="px-5 py-2 text-start font-medium">
                    {t("attendance.totalTime")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.perStudent.map((s) => (
                  <tr key={s.studentId}>
                    <td className="px-5 py-2.5 text-ink">
                      <span dir="auto">
                        {s.name || t("attendance.unnamed")}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-ink-soft tabular-nums">
                      {s.attended} / {s.total}
                    </td>
                    <td className="px-5 py-2.5 text-ink-soft tabular-nums">
                      {t("minutes", { count: s.minutes })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {report.sessions.map((session) => (
            <section
              key={session.id}
              className={cx(card, "overflow-x-auto p-0 sm:p-0")}
            >
              <div className="border-b border-border px-5 py-3">
                <h3 dir="auto" className="text-sm font-semibold text-ink">
                  {session.title}
                </h3>
                <p className="text-[12px] text-ink-muted">
                  <SessionTime
                    iso={session.startedAt ?? session.scheduledDate}
                    locale={locale}
                  />
                  {" - "}
                  {t("attendance.length", { count: session.lengthMinutes })}
                  {" - "}
                  {t("attendance.present", {
                    present: session.attendees.filter((a) => a.attended).length,
                    total: session.attendees.length,
                  })}
                </p>
              </div>
              <table className="w-full min-w-[28rem] text-sm">
                <tbody className="divide-y divide-border">
                  {session.attendees.map((a) => (
                    <tr key={a.studentId}>
                      <td className="w-8 py-2.5 ps-5">
                        {a.attended ? (
                          <CheckCircle2
                            className="h-4 w-4 text-success"
                            aria-label={t("attendance.attended")}
                          />
                        ) : (
                          <MinusCircle
                            className="h-4 w-4 text-ink-faint"
                            aria-label={t("attendance.absent")}
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-ink">
                        <span dir="auto">
                          {a.name || t("attendance.unnamed")}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-ink-soft tabular-nums">
                        {a.minutes
                          ? t("attendance.minutesPercent", {
                              minutes: a.minutes,
                              percent: a.percent,
                            })
                          : t("attendance.didNotJoin")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
