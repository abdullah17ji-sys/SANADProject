"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, BookOpen, Plus } from "lucide-react";
import { StatusBadge } from "@/components/courses/status-badge";
import {
  CreateAcademyCard,
  AcademyNotices,
} from "@/components/courses/academy-cards";
import { CourseTileArt } from "@/components/courses/course-tile";
import { Price } from "@/components/courses/price";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { EmptyCard } from "@/components/ui/states";

const FILTERS = ["all", "published", "draft", "archived"];

/** Courses list (Figma 58:2 / 58:226). */
export function CoursesView({ academies, courses }) {
  const t = useTranslations("Courses");
  const locale = useLocale();
  const [filter, setFilter] = useState("all");

  if (academies.length === 0) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-8 p-4 sm:p-8">
        <PageHeader t={t} />
        <CreateAcademyCard />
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
    <div className="mx-auto w-full max-w-5xl space-y-8 p-4 sm:p-8">
      <PageHeader t={t}>
        <Button kind="green" href="/dashboard/courses/new">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("newCourse")}
        </Button>
      </PageHeader>

      {academies.some((a) => !a.visible || a.maintenance) ? (
        <div className="space-y-3">
          {academies.map((a) => (
            <AcademyNotices key={a.id} academy={a} />
          ))}
        </div>
      ) : null}

      {courses.length === 0 ? (
        <EmptyCard
          as="h2"
          icon={BookOpen}
          title={t("list.emptyTitle")}
          body={t("list.emptyBody")}
          action={
            <Button kind="green" href="/dashboard/courses/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("newCourse")}
            </Button>
          }
        />
      ) : (
        <>
          <div
            role="group"
            aria-label={t("filters.label")}
            className="flex flex-wrap gap-2"
          >
            {FILTERS.map((f) => (
              <Pill key={f} active={filter === f} onClick={() => setFilter(f)}>
                {t(`filters.${f}`)}
                <span className="tabular-nums opacity-80">{counts[f]}</span>
              </Pill>
            ))}
          </div>

          {visible.length === 0 ? (
            <p className="text-base text-ink-soft">{t("list.emptyFilter")}</p>
          ) : (
            <ul className="space-y-4">
              {visible.map((c, i) => (
                <CourseRow
                  key={c.id}
                  course={c}
                  index={i}
                  locale={locale}
                  t={t}
                />
              ))}
            </ul>
          )}

          <Link
            href="/dashboard/courses/new"
            className="flex min-h-11 items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-border-strong px-6 py-8 text-base font-bold text-ink hover:bg-paper-sunken"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t("newCourse")}
          </Link>
        </>
      )}
    </div>
  );
}

function CourseRow({ course: c, index, locale, t }) {
  const meta = [
    c.category,
    <Price
      key="p"
      price={c.price}
      locale={locale}
      freeLabel={t("list.free")}
    />,
    t("list.materials", { count: c.materialCount }),
    t("list.students", { count: c.studentCount }),
  ].filter(Boolean);

  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-border bg-paper-raised sm:flex-row">
      <CourseTileArt
        course={c}
        index={index}
        className="h-28 sm:h-auto sm:w-44 sm:shrink-0"
        wordSize="text-5xl sm:text-3xl"
      />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-4 p-5">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              dir="auto"
              className="font-display text-2xl break-words text-ink"
            >
              {c.title}
            </h2>
            <StatusBadge status={c.status} />
          </div>
          <p className="mt-1 flex flex-wrap gap-x-2 text-sm text-ink-soft">
            {meta.map((part, i) => (
              <span key={i}>
                {i > 0 ? <span aria-hidden="true">- </span> : null}
                {typeof part === "string" ? <bdi>{part}</bdi> : part}
              </span>
            ))}
          </p>
          {c.academyName ? (
            <p dir="auto" className="mt-1 text-sm text-ink-muted">
              {c.academyName}
            </p>
          ) : null}
        </div>
        <Button
          kind="dark"
          href={`/dashboard/courses/${c.id}`}
          aria-label={`${t("list.manage")}: ${c.title}`}
        >
          {t("list.manage")}
          <ArrowRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

function PageHeader({ t, children }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b-[3px] border-ink pb-6">
      <div>
        <h1 className="font-display text-5xl text-ink sm:text-6xl">
          {t("title")}
        </h1>
        <p className="mt-2 text-base text-ink-soft">{t("subtitle")}</p>
      </div>
      {children}
    </header>
  );
}
