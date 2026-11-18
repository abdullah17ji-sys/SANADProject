"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Clapperboard, Film, Sparkles, X } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { LessonVideoCard } from "@/components/studio/video/lesson-video-card";
import { DemoPlayer } from "@/components/studio/video/players";

/**
 * @param {{ projectId: string, language: "ar" | "en", lessons: Array<object> }} props
 *   lessons: items of getVideoOverview (src/lib/studio/video/service.js)
 */
export function VideoTab({ projectId, language, lessons }) {
  const t = useTranslations("Studio.video");
  const [demoOpen, setDemoOpen] = useState(false);

  const ready = lessons.filter((l) => l.storyboardReady).length;
  const rendered = lessons.filter((l) => l.video).length;
  const base = `/dashboard/studio/${projectId}`;

  return (
    <div className="space-y-6">
      <section className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-warm-50 text-warm-800">
              <Film className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-2xl leading-tight text-ink">{t("title")}</h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">{t("subtitle")}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="rounded-full bg-paper-sunken px-3 py-1 text-xs font-semibold text-ink-soft">
                  {t("stats.ready", { ready, total: lessons.length })}
                </span>
                <span className="rounded-full bg-paper-sunken px-3 py-1 text-xs font-semibold text-ink-soft">
                  {t("stats.rendered", { count: rendered })}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDemoOpen((v) => !v)}
            aria-expanded={demoOpen}
            aria-controls="studio-video-demo"
            className={cx(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors",
              demoOpen
                ? "border border-border bg-paper text-ink hover:bg-paper-sunken"
                : "bg-ink text-paper hover:opacity-90",
            )}
          >
            {demoOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {demoOpen ? t("demo.hide") : t("demo.show")}
          </button>
        </div>

        {demoOpen ? (
          <div id="studio-video-demo" className="mt-6 space-y-3">
            <DemoPlayer
              language={language}
              label={t("demo.title")}
              errorLabel={t("preview.error")}
              unavailableLabel={t("demo.unavailable")}
            />
            <p className="text-xs leading-relaxed text-ink-muted">{t("demo.body")}</p>
          </div>
        ) : null}
      </section>

      {lessons.length === 0 ? (
        <div className="flex flex-col items-center rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-warm-800">
            <Clapperboard className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-4 text-base font-semibold text-ink">{t("empty.title")}</p>
          <p className="mt-1 max-w-sm text-sm text-ink-muted">{t("empty.body")}</p>
          <Link
            href={`${base}/syllabus`}
            className="mt-5 inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:opacity-90"
          >
            {t("empty.cta")}
          </Link>
        </div>
      ) : (
        <ol className="space-y-4">
          {lessons.map((lesson, index) => (
            <li key={lesson.id}>
              <LessonVideoCard lesson={lesson} number={index + 1} base={base} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
