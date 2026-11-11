"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  BookOpenText,
  CalendarCheck,
  GalleryVerticalEnd,
  ListChecks,
  MessageCircleQuestion,
  Radio,
} from "lucide-react";
import { cx } from "@/components/courses/ui";

// Enrolled students get every tab; the owner previews lessons and the assistant.
const TABS = [
  { key: "lessons", path: "", icon: BookOpenText },
  { key: "assistant", path: "/assistant", icon: MessageCircleQuestion, owner: true },
  { key: "flashcards", path: "/flashcards", icon: GalleryVerticalEnd, owner: true },
  { key: "plan", path: "/plan", icon: CalendarCheck, owner: true },
  { key: "live", path: "/live", icon: Radio, owner: true },
];

/** Header + tabs shared by every page of a student's course workspace. */
export function StudentCourseShell({ course, children }) {
  const t = useTranslations("StudentAI");
  const pathname = usePathname();
  const base = `/dashboard/learning/${course.id}`;
  const tabs = course.isEnrolled
    ? TABS
    : TABS.filter((tab) => tab.path === "" || tab.owner);

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-border bg-paper-raised">
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              href="/dashboard/learning"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md text-sm font-medium text-ink-soft hover:text-ink"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              {t("shell.back")}
            </Link>
            {course.progress ? (
              <div className="ms-auto flex items-center gap-2.5">
                <span className="text-[13px] text-ink-soft tabular-nums">
                  {t("shell.progress", { percent: course.progress.percent })}
                </span>
                <span
                  className="h-1.5 w-24 overflow-hidden rounded-full bg-paper-sunken"
                  aria-hidden="true"
                >
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${course.progress.percent}%` }}
                  />
                </span>
              </div>
            ) : null}
          </div>

          <div className="mt-3 min-w-0">
            {course.academyName ? (
              <p className="text-[13px] text-ink-muted">{course.academyName}</p>
            ) : null}
            <h1 className="font-display text-3xl leading-tight tracking-tight break-words text-ink sm:text-4xl">
              {course.title}
            </h1>
          </div>

          <nav
            aria-label={t("shell.tabsLabel")}
            className="-mb-px mt-4 flex gap-1 overflow-x-auto"
          >
            {tabs.map((tab) => {
              const href = base + tab.path;
              const active =
                tab.path === ""
                  ? pathname === base
                  : pathname === href || pathname?.startsWith(href + "/");
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.key}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors",
                    active
                      ? "border-primary text-primary"
                      : "border-transparent text-ink-soft hover:text-ink",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {t(`shell.tabs.${tab.key}`)}
                </Link>
              );
            })}
            {course.isEnrolled ? (
              <Link
                href={`/dashboard/explore/${course.id}#student-quizzes`}
                className="inline-flex h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                {t("shell.tabs.quizzes")}
              </Link>
            ) : null}
          </nav>
        </div>
      </header>

      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}
