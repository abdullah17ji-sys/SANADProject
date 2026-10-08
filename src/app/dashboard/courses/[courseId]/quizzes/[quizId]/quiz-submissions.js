"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Users } from "lucide-react";
import { SectionCard } from "@/components/courses/section-card";
import { formatDate } from "@/components/courses/ui";

export function QuizSubmissions({ data }) {
  const t = useTranslations("Quizzes.submissions");
  const locale = useLocale();
  const { attempts, summary } = data;

  return (
    <SectionCard title={t("title")} subtitle={t("subtitle")} icon={Users}>
      {attempts.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">{t("empty")}</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t("attempts")} value={summary.count} />
            <Stat label={t("students")} value={summary.students} />
            <Stat label={t("average")} value={`${summary.average}%`} />
            <Stat
              label={t("range")}
              value={`${summary.lowest}–${summary.highest}%`}
            />
          </dl>
          <ul className="mt-5 divide-y divide-border/60">
            {attempts.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/dashboard/students/${a.studentId}`}
                    className="block truncate text-sm font-semibold text-ink hover:underline"
                  >
                    {a.name || t("unnamed")}
                  </Link>
                  <p className="text-[11px] text-ink-muted">
                    {formatDate(a.submittedAt, locale)}
                  </p>
                </div>
                <span className="font-display text-xl text-ink tabular-nums">
                  {a.score}%
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </SectionCard>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-paper-sunken/60 px-4 py-3">
      <dt className="text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
        {label}
      </dt>
      <dd
        dir="ltr"
        className="mt-1 text-start font-display text-2xl text-ink tabular-nums"
      >
        {value}
      </dd>
    </div>
  );
}
