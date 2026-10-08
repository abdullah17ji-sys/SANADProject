"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Plus, BookOpen, FileText, Users } from "lucide-react";
import { StatusBadge } from "@/components/courses/status-badge";
import {
  CreateAcademyCard,
  AcademyNotices,
} from "@/components/courses/academy-cards";
import { btnPrimary, card, cx } from "@/components/courses/ui";
import { Price } from "@/components/courses/price";

const FILTERS = ["all", "draft", "published", "archived"];

export function CoursesView({ academies, courses }) {
  const t = useTranslations("Courses");
  const locale = useLocale();
  const [filter, setFilter] = useState("all");

  if (academies.length === 0) {
    return (
      <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
        <PageHeader t={t} />
        <div className="mt-6">
          <CreateAcademyCard />
        </div>
      </div>
    );
  }

  const counts = Object.fromEntries(
    FILTERS.map((f) => [
      f,
      f === "all"
        ? courses.length
        : courses.filter((c) => c.status === f).length,
    ]),
  );
  const visible =
    filter === "all" ? courses : courses.filter((c) => c.status === filter);

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <PageHeader t={t}>
        <Link href="/dashboard/courses/new" className={btnPrimary}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("newCourse")}
        </Link>
      </PageHeader>

      <div className="mt-6 space-y-3">
        {academies.map((a) => (
          <AcademyNotices key={a.id} academy={a} />
        ))}
      </div>

      {courses.length === 0 ? (
        <div
          className={cx(
            card,
            "mt-6 flex flex-col items-center py-12 text-center",
          )}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <BookOpen className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-ink">
            {t("list.emptyTitle")}
          </h2>
          <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">
            {t("list.emptyBody")}
          </p>
          <Link
            href="/dashboard/courses/new"
            className={cx(btnPrimary, "mt-5")}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("newCourse")}
          </Link>
        </div>
      ) : (
        <>
          <div
            role="tablist"
            aria-label={t("filters.label")}
            className="mt-6 flex flex-wrap gap-2"
          >
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cx(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
                  filter === f
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-paper-raised text-ink-soft hover:text-ink",
                )}
              >
                {t(`filters.${f}`)}
                <span className="tabular-nums opacity-75">{counts[f]}</span>
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <p className="mt-6 text-sm text-ink-muted">
              {t("list.emptyFilter")}
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {visible.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/dashboard/courses/${c.id}`}
                    className={cx(
                      card,
                      "block h-full transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="min-w-0 text-[15px] leading-snug font-semibold break-words text-ink">
                        {c.title}
                      </h2>
                      <StatusBadge status={c.status} />
                    </div>
                    <p className="mt-1 truncate text-[13px] text-ink-muted">
                      {[c.academyName, c.category].filter(Boolean).join(" · ")}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-ink-soft">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("list.materials", { count: c.materialCount })}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("list.students", { count: c.studentCount })}
                      </span>
                      <span className="ms-auto font-semibold text-ink">
                        <Price
                          price={c.price}
                          locale={locale}
                          freeLabel={t("list.free")}
                        />
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function PageHeader({ t, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">{t("subtitle")}</p>
      </div>
      {children}
    </div>
  );
}
