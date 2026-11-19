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
  Wand2,
} from "lucide-react";
import { cx } from "@/components/courses/ui";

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
 * Header + tab bar shared by every page of a studio project.
 * @param {{ project: { id: string, title: string, idea: string, stage: string, language: string }, children: React.ReactNode }} props
 */
export function StudioShell({ project, children }) {
  const t = useTranslations("Studio.shell");
  const pathname = usePathname();
  const base = `/dashboard/studio/${project.id}`;
  const title = project.title || project.idea.slice(0, 80);

  return (
    <div className="w-full space-y-6 p-4 sm:p-8">
      <header className="space-y-4">
        <Link
          href="/dashboard/studio"
          className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <ChevronLeft className="h-3 w-3 ltr:rotate-180" aria-hidden="true" />
          {t("back")}
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-warm-200 bg-warm-50 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-warm-800 uppercase">
              <Wand2 className="h-3 w-3" aria-hidden="true" />
              {t("title")}
            </span>
            <h1 className="mt-3 font-display text-3xl leading-tight tracking-tight break-words text-ink sm:text-4xl">
              {title}
            </h1>
          </div>
          <span className="rounded-full bg-paper-sunken px-3 py-1 text-xs font-semibold text-ink-soft">
            {t(`stage.${project.stage}`)}
          </span>
        </div>
        <nav
          aria-label={t("title")}
          className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1"
        >
          {STUDIO_TABS.map((tab) => {
            const href = base + tab.path;
            const within = (p) => pathname === p || pathname?.startsWith(p + "/");
            const active =
              tab.path === ""
                ? pathname === base || (tab.also ?? []).some((p) => within(base + p))
                : within(href);
            const Icon = tab.icon;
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
              </Link>
            );
          })}
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
