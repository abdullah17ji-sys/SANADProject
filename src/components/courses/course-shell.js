"use client";

import { useActionState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Archive,
  CalendarDays,
  ChevronLeft,
  Eye,
  EyeOff,
  Loader2,
  Tag as TagIcon,
  Upload,
  Wallet,
} from "lucide-react";
import { setCourseStatusAction } from "@/app/dashboard/courses/actions";
import { Price } from "@/components/courses/price";
import { FormAlert } from "@/components/courses/form-alert";
import { cx, formatDate } from "@/components/courses/ui";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/tag";
import { isActive } from "@/lib/navigation/active";

const TABS = [
  { key: "overview", path: "" },
  { key: "materials", path: "/materials", count: "materialCount" },
  { key: "quizzes", path: "/quizzes", count: "quizCount" },
  { key: "live", path: "/live" },
  { key: "survey", path: "/survey" },
  { key: "certificate", path: "/certificate" },
  { key: "students", path: "/students", count: "studentCount" },
];

// Status chips: tinted fills with dark text; never warning-coloured text.
const STATUS_TONE = { published: "green", draft: "neutral", archived: "gold" };

/**
 * Header + tabs shared by every course page (72:2): breadcrumb, a bold title with
 * its status and facts, the main actions, pill tabs, and a 3px ink rule. The
 * instructor always knows which course they are in.
 */
export function CourseShell({ course, children }) {
  const t = useTranslations("CourseShell");
  const locale = useLocale();
  const base = `/dashboard/courses/${course.id}`;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-8">
      <header className="space-y-6 border-b-[3px] border-ink pb-6">
        <nav
          aria-label={t("breadcrumb")}
          className="flex flex-wrap items-center gap-1 text-sm text-ink-muted"
        >
          <Link
            href="/dashboard"
            className="inline-flex min-h-6 items-center rounded-md px-1 hover:text-ink"
          >
            {t("home")}
          </Link>
          <ChevronLeft
            className="h-4 w-4 shrink-0 ltr:rotate-180"
            aria-hidden="true"
          />
          <Link
            href="/dashboard/courses"
            className="inline-flex min-h-6 items-center rounded-md px-1 hover:text-ink"
          >
            {t("courses")}
          </Link>
          <ChevronLeft
            className="h-4 w-4 shrink-0 ltr:rotate-180"
            aria-hidden="true"
          />
          <span
            aria-current="page"
            dir="auto"
            className="max-w-[16rem] truncate px-1 text-ink"
          >
            {course.title}
          </span>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl min-w-0">
            <h1
              dir="auto"
              className="font-display text-4xl leading-tight break-words text-ink sm:text-5xl"
            >
              {course.title}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-base text-ink-muted">
              <Tag tone={STATUS_TONE[course.status] ?? "neutral"}>
                {t(`status.${course.status}`)}
              </Tag>
              {course.category ? (
                <span className="inline-flex items-center gap-1.5">
                  <TagIcon className="h-4 w-4" aria-hidden="true" />
                  <span dir="auto">{course.category}</span>
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <Wallet className="h-4 w-4" aria-hidden="true" />
                <Price
                  price={course.price}
                  locale={locale}
                  freeLabel={t("free")}
                />
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                {t("createdOn", { date: formatDate(course.createdAt, locale) })}
              </span>
            </div>
            {course.description ? (
              <p
                dir="auto"
                className="mt-3 max-w-prose text-base leading-relaxed text-ink-soft"
              >
                {course.description}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button kind="outline" href={`/dashboard/learning/${course.id}`}>
              <Eye className="h-4 w-4" aria-hidden="true" />
              {t("viewAsStudent")}
            </Button>
            <Button kind="green" href={`${base}/materials`}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              {t("uploadMaterial")}
            </Button>
            <PublishToggle course={course} />
          </div>
        </div>

        <CourseTabs base={base} course={course} />
      </header>

      {children}
    </div>
  );
}

function CourseTabs({ base, course }) {
  const t = useTranslations("CourseShell");
  const pathname = usePathname();

  // Wraps instead of scrolling, so the outside focus ring is never clipped.
  return (
    <nav
      aria-label={t("tabsLabel")}
      className="flex w-fit max-w-full flex-wrap gap-1 rounded-3xl bg-paper-sunken p-1"
    >
      {TABS.map((tab) => {
        const href = base + tab.path;
        const active =
          tab.path === "" ? pathname === base : isActive(pathname, href);
        const count = tab.count ? course[tab.count] : null;
        return (
          <Link
            key={tab.key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-5 text-base transition-colors",
              active
                ? "bg-ink font-bold text-paper"
                : "font-semibold text-ink-soft hover:bg-paper-raised hover:text-ink",
            )}
          >
            {t(`tabs.${tab.key}`)}
            {count ? (
              <span
                className={cx(
                  "text-sm tabular-nums",
                  active ? "text-paper" : "text-ink-muted",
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
      tone: "border-success bg-success/10 text-success",
      disabled: hasStudents,
    },
    draft: {
      to: "published",
      Icon: EyeOff,
      tone: "border-border-strong text-ink-soft hover:bg-paper-sunken hover:text-ink",
    },
    archived: {
      to: "published",
      Icon: Archive,
      tone: "border-border-strong bg-warm-50 text-gold-text",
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
          "inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-5 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-70",
          main.tone,
        )}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <main.Icon className="h-4 w-4" aria-hidden="true" />
        )}
        {t(`status.${course.status}`)}
      </button>

      {course.status === "published" ? (
        <button
          type="submit"
          name="status"
          value="archived"
          disabled={pending}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong px-5 text-base font-medium text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink disabled:opacity-60"
        >
          <Archive className="h-4 w-4" aria-hidden="true" />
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
