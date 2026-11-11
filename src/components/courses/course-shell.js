"use client";

import { useActionState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Archive,
  Award,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  CircleHelp,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  Radio,
  Loader2,
  Tag,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import { setCourseStatusAction } from "@/app/dashboard/courses/actions";
import { Price } from "@/components/courses/price";
import { FormAlert } from "@/components/courses/form-alert";
import { cx, formatDate } from "@/components/courses/ui";

const TABS = [
  { key: "overview", path: "", icon: BookOpen },
  {
    key: "materials",
    path: "/materials",
    icon: FileText,
    count: "materialCount",
  },
  { key: "quizzes", path: "/quizzes", icon: CircleHelp, count: "quizCount" },
  { key: "live", path: "/live", icon: Radio },
  { key: "survey", path: "/survey", icon: ClipboardList },
  { key: "certificate", path: "/certificate", icon: Award },
  { key: "students", path: "/students", icon: Users, count: "studentCount" },
];

/**
 * Header + tabs shared by every course page (overview, materials, quizzes,
 * survey, certificate, students), so the instructor always knows which course they are in.
 */
export function CourseShell({ course, children }) {
  const t = useTranslations("CourseShell");
  const locale = useLocale();
  const base = `/dashboard/courses/${course.id}`;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="space-y-4">
        <nav
          aria-label={t("breadcrumb")}
          className="flex flex-wrap items-center gap-1 text-xs font-medium text-ink-muted"
        >
          <Link
            href="/dashboard"
            className="rounded-md px-1.5 py-0.5 hover:text-ink"
          >
            {t("home")}
          </Link>
          <ChevronLeft
            className="h-3 w-3 shrink-0 ltr:rotate-180"
            aria-hidden="true"
          />
          <Link
            href="/dashboard/courses"
            className="rounded-md px-1.5 py-0.5 hover:text-ink"
          >
            {t("courses")}
          </Link>
          <ChevronLeft
            className="h-3 w-3 shrink-0 ltr:rotate-180"
            aria-hidden="true"
          />
          <span
            aria-current="page"
            className="max-w-[16rem] truncate px-1.5 text-ink"
          >
            {course.title}
          </span>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-warm-200 bg-warm-50 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-warm-800 uppercase">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              {t("badge")}
            </span>
            <h1 className="mt-3 font-display text-4xl leading-tight tracking-tight break-words text-ink">
              {course.title}
            </h1>
            {course.description ? (
              <p className="mt-2 text-base leading-relaxed text-ink-soft">
                {course.description}
              </p>
            ) : null}
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
              {course.category ? (
                <span className="inline-flex items-center gap-1.5">
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {course.category}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <Wallet className="h-3 w-3" aria-hidden="true" />
                <Price
                  price={course.price}
                  locale={locale}
                  freeLabel={t("free")}
                />
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3 w-3" aria-hidden="true" />
                {t("createdOn", { date: formatDate(course.createdAt, locale) })}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`${base}/materials`}
              className="shadow-soft inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper transition-opacity hover:opacity-90"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {t("uploadMaterial")}
            </Link>
            <PublishToggle course={course} />
          </div>
        </div>
      </header>

      <CourseTabs base={base} course={course} />

      {children}
    </div>
  );
}

function CourseTabs({ base, course }) {
  const t = useTranslations("CourseShell");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("tabsLabel")}
      className="shadow-soft flex gap-1 overflow-x-auto rounded-full border border-border bg-paper-raised p-1"
    >
      {TABS.map((tab) => {
        const href = base + tab.path;
        const active =
          tab.path === ""
            ? pathname === base
            : pathname === href || pathname?.startsWith(href + "/");
        const Icon = tab.icon;
        const count = tab.count ? course[tab.count] : null;
        return (
          <Link
            key={tab.key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors",
              active
                ? "bg-ink text-paper"
                : "text-ink-soft hover:bg-paper-sunken hover:text-ink",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {t(`tabs.${tab.key}`)}
            {count ? (
              <span
                className={cx(
                  "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold",
                  active ? "bg-warm text-ink" : "bg-warm-100 text-warm-800",
                )}
              >
                {count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** One click between draft and published; archiving is a separate, quieter action. */
function PublishToggle({ course }) {
  const t = useTranslations("CourseShell");
  const [state, formAction, pending] = useActionState(
    setCourseStatusAction,
    {},
  );
  const hasStudents = course.studentCount > 0;

  const main = {
    published: {
      to: "draft",
      Icon: Eye,
      tone: "bg-success/15 text-success",
      disabled: hasStudents,
    },
    draft: {
      to: "published",
      Icon: EyeOff,
      tone: "bg-paper-sunken text-ink-soft hover:text-ink",
    },
    archived: {
      to: "published",
      Icon: Archive,
      tone: "bg-warning/15 text-warning",
    },
  }[course.status];

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="courseId" value={course.id} />
      <button
        type="submit"
        name="status"
        value={main.to}
        disabled={pending || main.disabled}
        title={
          main.disabled
            ? t("unpublishBlocked")
            : t(`toggleHint.${course.status}`)
        }
        className={cx(
          "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-70",
          main.tone,
        )}
      >
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <main.Icon className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {t(`status.${course.status}`)}
      </button>

      {course.status === "published" ? (
        <button
          type="submit"
          name="status"
          value="archived"
          disabled={pending}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-sm font-medium text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink disabled:opacity-60"
        >
          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
          {t("archive")}
        </button>
      ) : null}

      {state?.error ? (
        <div className="basis-full">
          <FormAlert error={state.error} />
        </div>
      ) : null}
    </form>
  );
}
