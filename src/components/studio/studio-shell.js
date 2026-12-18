"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  BookOpenText,
  ChevronLeft,
  CircleHelp,
  Clapperboard,
  FileText,
  Film,
  Hammer,
  LayoutDashboard,
  ListTree,
  Mic,
  Rocket,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import { useProjectStepLabel } from "@/components/studio/hub/project-step";
import { Tag } from "@/components/ui/tag";

/**
 * Tabs of a studio project. "Lesson by lesson" (the project page) builds one lesson at a time,
 * each in its own workspace (/build/<lessonId>); the other tabs work on every lesson by stage.
 */
export const STUDIO_TABS = [
  { key: "builder", path: "", icon: Hammer, also: ["/build"] },
  { key: "overview", path: "/overview", icon: LayoutDashboard },
  { key: "brief", path: "/brief", icon: FileText },
  { key: "syllabus", path: "/syllabus", icon: ListTree },
  { key: "lessons", path: "/lessons", icon: BookOpenText },
  { key: "assessments", path: "/assessments", icon: CircleHelp },
  { key: "storyboard", path: "/storyboard", icon: Clapperboard },
  { key: "voice", path: "/voice", icon: Mic },
  { key: "video", path: "/video", icon: Film },
  { key: "publish", path: "/publish", icon: Rocket },
];

/**
 * Header + tab bar shared by every page of a studio project: a back link, the project title as
 * the page's one h1, where it stands on the hub's 5 steps, pill tabs and a 3px ink rule.
 * @param {{ project: { id: string, title: string, idea: string, stage: string, language: string, hasBrief?: boolean }, children: React.ReactNode }} props
 */
export function StudioShell({ project, children }) {
  const t = useTranslations("Studio.shell");
  const pathname = usePathname();
  const base = `/dashboard/studio/${project.id}`;
  const title = project.title || project.idea.slice(0, 80);
  const { where, label } = useProjectStepLabel(project);

  return (
    <div className="w-full space-y-8 p-4 sm:p-8">
      <header className="space-y-6 border-b-[3px] border-ink pb-6">
        <Link
          href="/dashboard/studio"
          className="inline-flex min-h-6 items-center gap-1 text-sm font-semibold text-ink-muted hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
          {t("back")}
        </Link>
        <div className="min-w-0">
          <h1
            dir="auto"
            className="font-display text-4xl leading-tight break-words text-ink sm:text-5xl"
          >
            {title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Tag tone={where.published ? "green" : "neutral"}>{label}</Tag>
            <span className="text-sm text-ink-muted">{t("title")}</span>
          </div>
        </div>
        {/* Wraps instead of scrolling, so the outside focus ring is never clipped. */}
        <nav
          aria-label={t("title")}
          className="flex w-fit max-w-full flex-wrap gap-1 rounded-3xl bg-paper-sunken p-1"
        >
          {STUDIO_TABS.map((tab) => {
            const href = base + tab.path;
            const within = (p) =>
              pathname === p || pathname?.startsWith(p + "/");
            const active =
              tab.path === ""
                ? pathname === base ||
                  (tab.also ?? []).some((p) => within(base + p))
                : within(href);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.key}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-base transition-colors",
                  active
                    ? "bg-ink font-bold text-paper"
                    : "font-semibold text-ink-soft hover:bg-paper-raised hover:text-ink",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t(`tabs.${tab.key}`)}
              </Link>
            );
          })}
        </nav>
      </header>
      <div>{children}</div>
    </div>
  );
}
