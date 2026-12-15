"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  BookOpenText,
  Check,
  CircleHelp,
  Clapperboard,
  FileText,
  Film,
  Lightbulb,
  ListTree,
  Mic,
  MicOff,
  Rocket,
  TriangleAlert,
} from "lucide-react";
import { cx } from "@/components/courses/ui";

const ICONS = {
  idea: Lightbulb,
  brief: FileText,
  syllabus: ListTree,
  content: BookOpenText,
  assessments: CircleHelp,
  storyboard: Clapperboard,
  voice: Mic,
  video: Film,
  publish: Rocket,
};

const TAB_PATH = {
  overview: "",
  brief: "/brief",
  syllabus: "/syllabus",
  lessons: "/lessons",
  assessments: "/assessments",
  storyboard: "/storyboard",
  voice: "/voice",
  video: "/video",
  publish: "/publish",
};

const STATE_STYLE = {
  done: {
    card: "border-success/30 bg-paper-raised",
    badge: "bg-success text-success-foreground",
    pill: "bg-success/10 text-success",
    bar: "bg-success",
  },
  partial: {
    card: "border-warm-300 bg-paper-raised",
    badge: "bg-warm-100 text-warm-800",
    pill: "bg-warm-100 text-warm-800",
    bar: "bg-warm-500",
  },
  todo: {
    card: "border-border bg-paper-raised",
    badge: "bg-paper-sunken text-ink-muted",
    pill: "bg-paper-sunken text-ink-muted",
    bar: "bg-ink-faint",
  },
  off: {
    card: "border-dashed border-border bg-paper",
    badge: "bg-paper-sunken text-ink-faint",
    pill: "bg-paper-sunken text-ink-faint",
    bar: "bg-ink-faint",
  },
};

/**
 * The nine stage cards (Idea -> ... -> Publish), each linking to its tab.
 * @param {{ projectId: string, stats: ReturnType<typeof import("@/lib/studio/pipeline/overview").computeStageStats>, completion: number }} props
 */
export function PipelineBoard({ projectId, stats, completion }) {
  const t = useTranslations("Studio.overview");
  const base = `/dashboard/studio/${projectId}`;

  return (
    <section
      aria-labelledby="studio-pipeline-title"
      className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 id="studio-pipeline-title" className="font-display text-2xl tracking-tight text-ink">
            {t("pipeline.title")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t("pipeline.subtitle")}</p>
        </div>
        <div className="w-full max-w-56 sm:w-56">
          <p className="text-end text-xs font-semibold text-ink-soft">
            {t("pipeline.completion", { percent: completion })}
          </p>
          <div
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-paper-sunken"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={completion}
            aria-label={t("pipeline.title")}
          >
            <div className="h-full rounded-full bg-ink transition-[width] duration-700" style={{ width: `${completion}%` }} />
          </div>
        </div>
      </div>

      <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stage, index) => (
          <li key={stage.key}>
            <StageCard stage={stage} index={index} href={base + (TAB_PATH[stage.tab] ?? "")} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function StageCard({ stage, index, href }) {
  const t = useTranslations("Studio.overview");
  const style = STATE_STYLE[stage.state] ?? STATE_STYLE.todo;
  const Icon = stage.key === "voice" && stage.state === "off" ? MicOff : ICONS[stage.key];
  const hasFraction = typeof stage.total === "number" && stage.total > 0 && stage.key !== "syllabus";
  const percent = hasFraction ? Math.round((Math.min(stage.done, stage.total) / stage.total) * 100) : null;
  const name = t(`stages.${stage.key}`);

  return (
    <Link
      href={href}
      aria-label={t("pipeline.open", { stage: name })}
      className={cx(
        "group flex h-full flex-col gap-3 rounded-[1.5rem] border p-4 transition-all hover:-translate-y-0.5 hover:shadow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        style.card,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2.5">
          <span
            className={cx("inline-flex h-9 w-9 items-center justify-center rounded-xl", style.badge)}
            aria-hidden="true"
          >
            {stage.state === "done" ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
          </span>
          <span className="flex flex-col">
            <span className="text-[10px] font-semibold tracking-[0.14em] text-ink-faint uppercase tabular-nums">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="font-display text-lg leading-tight text-ink">{name}</span>
          </span>
        </span>
        <span className={cx("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", style.pill)}>
          {t(`state.${stage.state}`)}
        </span>
      </div>

      <p className="text-sm text-ink-soft">{describe(stage, t)}</p>

      {stage.failed > 0 ? (
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-danger">
          <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
          {t("counts.failed", { count: stage.failed })}
        </p>
      ) : null}

      {percent !== null ? (
        <div className="mt-auto h-1.5 overflow-hidden rounded-full bg-paper-sunken" aria-hidden="true">
          <div className={cx("h-full rounded-full transition-[width] duration-700", style.bar)} style={{ width: `${percent}%` }} />
        </div>
      ) : null}
    </Link>
  );
}

function describe(stage, t) {
  const fraction = { done: stage.done ?? 0, total: stage.total ?? 0 };
  const needsLessons = stage.total === 0;
  switch (stage.key) {
    case "idea":
      return t(stage.state === "done" ? "counts.ideaDone" : "counts.ideaTodo");
    case "brief":
      return t(stage.state === "done" ? "counts.briefDone" : "counts.briefTodo");
    case "syllabus":
      return stage.total > 0
        ? t("counts.syllabus", { modules: stage.extra?.modules ?? 0, lessons: stage.total })
        : t("counts.syllabusTodo");
    case "content":
      return needsLessons ? t("counts.needsSyllabus") : t("counts.written", fraction);
    case "assessments":
      if (needsLessons) return t("counts.needsSyllabus");
      return `${t("counts.quizzes", fraction)} · ${t(
        stage.extra?.finalExam ? "counts.finalExamReady" : "counts.finalExamMissing",
      )}`;
    case "storyboard":
      return needsLessons ? t("counts.needsSyllabus") : t("counts.storyboards", fraction);
    case "voice":
      if (stage.state === "off") return t("counts.voiceOff");
      return needsLessons ? t("counts.needsSyllabus") : t("counts.voiced", fraction);
    case "video":
      return needsLessons ? t("counts.needsSyllabus") : t("counts.rendered", fraction);
    case "publish":
      return t(stage.state === "done" ? "counts.published" : "counts.notPublished");
    default:
      return "";
  }
}
