"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Footprints,
  Sparkles,
} from "lucide-react";

/** Tab of each stage (idea has no tab of its own: it lives in the brief). */
const STAGE_TAB = {
  idea: "/brief",
  brief: "/brief",
  syllabus: "/syllabus",
  content: "/lessons",
  assessments: "/assessments",
  storyboard: "/storyboard",
  voice: "/voice",
  video: "/video",
  publish: "/publish",
};

/**
 * The first stage that still needs work, or null when everything is done. Stages that are
 * unavailable ("off", e.g. no voice service) are skipped. Pure.
 * @param {Array<{ key: string, state: string }>} stats
 */
export function nextStage(stats) {
  return stats.find((s) => s.state !== "done" && s.state !== "off") ?? null;
}

/**
 * Guided "one step at a time" card: the course is built stage by stage, each one reviewed before
 * moving on, instead of generating everything at once.
 */
export function NextStep({ projectId, stats }) {
  const t = useTranslations("Studio.overview");
  const rtl = useLocale() === "ar";
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  const base = `/dashboard/studio/${projectId}`;
  const next = nextStage(stats);
  const position = next
    ? stats.findIndex((s) => s.key === next.key) + 1
    : stats.length;

  if (!next) {
    return (
      <section className="shadow-soft rounded-[2rem] border border-success/30 bg-paper-raised p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-success/10 text-success">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-2xl leading-tight text-ink">
              {t("nextStep.doneTitle")}
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink-soft">
              {t("nextStep.doneBody")}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const stageName = t(`stages.${next.key}`);
  return (
    <section className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-warm-50 text-warm-800">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
              {t("nextStep.eyebrow", { n: position, total: stats.length })}
            </p>
            <h2 className="mt-1 font-display text-2xl leading-tight text-ink">
              {t("nextStep.title", { stage: stageName })}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
              {t(`nextStep.hints.${next.key}`)}
            </p>
            {next.state === "partial" && next.total ? (
              <p className="mt-2 text-xs font-semibold text-warm-800">
                {t("nextStep.progress", {
                  done: next.done ?? 0,
                  total: next.total,
                })}
              </p>
            ) : null}
          </div>
        </div>
        <Link
          href={base + (STAGE_TAB[next.key] ?? "")}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-paper hover:opacity-90"
        >
          {t("nextStep.open", { stage: stageName })}
          <Arrow className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <p className="mt-6 flex items-start gap-2 rounded-2xl bg-paper-sunken px-4 py-3 text-xs leading-relaxed text-ink-soft">
        <Footprints className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {t("nextStep.why")}
      </p>
    </section>
  );
}
