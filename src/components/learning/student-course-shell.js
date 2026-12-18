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
import { useBarColor } from "@/components/dashboard/student-shell";
import { ProgressBar } from "@/components/ui/progress";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";
import { isActive } from "@/lib/navigation/active";

// Enrolled students get every tab; the owner previews lessons and the assistant.
const TABS = [
  { key: "lessons", path: "", icon: BookOpenText },
  {
    key: "assistant",
    path: "/assistant",
    icon: MessageCircleQuestion,
    owner: true,
  },
  {
    key: "flashcards",
    path: "/flashcards",
    icon: GalleryVerticalEnd,
    owner: true,
  },
  { key: "plan", path: "/plan", icon: CalendarCheck, owner: true },
  { key: "live", path: "/live", icon: Radio, owner: true },
  { key: "quizzes", path: "/quizzes", icon: ListChecks },
];

/**
 * The course band (60:263): it continues the green top bar with a back link, the
 * course title, progress and the section tabs, and ends in the stepped edge.
 * Shared by every page of a student's course workspace.
 */
export function StudentCourseShell({ course, children }) {
  const t = useTranslations("StudentAI");
  const pathname = usePathname();
  const barColor = useBarColor();
  const base = `/dashboard/learning/${course.id}`;
  const tabs = course.isEnrolled
    ? TABS
    : TABS.filter((tab) => tab.path === "" || tab.owner);

  return (
    <div className="flex min-h-full flex-col">
      <header
        data-surface="green"
        style={barColor ? { backgroundColor: barColor } : undefined}
        className={cx("text-on-green", !barColor && "bg-surface-green")}
      >
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 pb-6 sm:px-8">
          <Link
            href="/dashboard/learning"
            className="inline-flex min-h-11 items-center gap-2 rounded-full text-base font-semibold text-on-green transition-colors hover:text-white"
          >
            {/* Gold for the arrow only: small gold text on green fails (B2). */}
            <ArrowLeft
              className="h-5 w-5 text-warm rtl:-scale-x-100"
              aria-hidden="true"
            />
            {t("shell.back")}
          </Link>

          <div className="mt-2 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
            <div className="max-w-4xl min-w-0">
              {course.academyName ? (
                <p dir="auto" className="text-base text-on-green">
                  {course.academyName}
                </p>
              ) : null}
              <h1
                dir="auto"
                className="font-display text-4xl leading-tight break-words text-white sm:text-6xl"
              >
                {course.title}
              </h1>
            </div>
            {course.progress ? (
              <div className="w-full shrink-0 sm:w-56">
                <p className="mb-2 text-base font-semibold text-white tabular-nums sm:text-end">
                  {t("shell.progress", { percent: course.progress.percent })}
                </p>
                <ProgressBar
                  percent={course.progress.percent}
                  label={t("shell.progressLabel")}
                  surface="green"
                />
              </div>
            ) : null}
          </div>

          <nav
            aria-label={t("shell.tabsLabel")}
            className="mt-6 flex flex-wrap gap-1"
          >
            {tabs.map((tab) => {
              const href = base + tab.path;
              const active =
                tab.path === "" ? pathname === base : isActive(pathname, href);
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.key}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    // Wraps rather than scrolls, so the white ring sits on green.
                    "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-5 text-base transition-colors",
                    active
                      ? "bg-white font-bold text-surface-green"
                      : "font-semibold text-on-green hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {t(`shell.tabs.${tab.key}`)}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <CrenellatedEdge style={barColor ? { color: barColor } : undefined} />

      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}
