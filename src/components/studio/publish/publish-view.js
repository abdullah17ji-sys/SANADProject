"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowUpRight,
  BookOpenText,
  Building2,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  Clapperboard,
  ExternalLink,
  FileText,
  Film,
  GraduationCap,
  Info,
  ListTree,
  Loader2,
  Presentation,
  RefreshCw,
  Rocket,
  TriangleAlert,
  X,
} from "lucide-react";
import { publishProjectAction } from "@/app/dashboard/studio/[projectId]/publish/actions";
import { cx, formatDate } from "@/components/courses/ui";

/**
 * Publish tab: readiness checklist, academy, what to include, and the publish / re-publish
 * button with live progress (polled from ./status while the Server Action runs) and a result.
 * All data comes from loadPublishOverview() (server); nothing here imports server code
 * except the Server Action.
 */

const card = "rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7";

const CHECKLIST = [
  { key: "brief", path: "/brief", icon: FileText, required: true },
  { key: "syllabus", path: "/syllabus", icon: ListTree, required: true },
  { key: "lessons", path: "/lessons", icon: BookOpenText },
  { key: "quizzes", path: "/assessments", icon: CircleHelp },
  { key: "videos", path: "/video", icon: Film },
  { key: "finalExam", path: "/assessments", icon: GraduationCap },
];

const OPTIONS = [
  { key: "includeVideos", icon: Clapperboard },
  { key: "includeText", icon: Presentation },
  { key: "includeQuizzes", icon: CircleHelp },
  { key: "includeFinalExam", icon: GraduationCap },
];

const ERROR_KEYS = new Set([
  "unauthenticated",
  "not_found",
  "invalid",
  "not_ready",
  "forbidden",
  "no_academy",
  "academy",
  "busy",
  "unavailable",
  "unknown",
]);
const REASON_KEYS = new Set(["too_large", "forbidden", "not_found", "invalid", "invalid_output", "unavailable", "unknown"]);
const ITEM_KEYS = new Set(["video", "text", "quiz", "finalExam", "cleanup"]);

function itemState(item) {
  if (typeof item.total !== "number") return item.done ? "done" : "missing";
  if (item.total > 0 && item.done >= item.total) return "done";
  return item.done > 0 ? "partial" : "missing";
}

/** @param {{ overview: Awaited<ReturnType<typeof import("@/lib/studio/publish/overview").loadPublishOverview>> }} props */
export function PublishView({ overview }) {
  const t = useTranslations("Studio.publish");
  const { project, course, academies, readiness, lessons, lastJob } = overview;
  const base = `/dashboard/studio/${project.id}`;

  const [options, setOptions] = useState({
    includeVideos: true,
    includeText: true,
    includeQuizzes: true,
    includeFinalExam: true,
    publishQuizzes: true,
  });
  const [academyId, setAcademyId] = useState(
    academies.some((a) => a.id === project.academyId) ? project.academyId : (academies[0]?.id ?? ""),
  );
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const poll = useRef(null);

  useEffect(() => () => clearInterval(poll.current), []);

  async function publish() {
    if (pending) return;
    setPending(true);
    setOutcome(null);
    setProgress({ value: 0, message: null });
    const startedAt = Date.now();
    clearInterval(poll.current);
    poll.current = setInterval(async () => {
      try {
        const res = await fetch(`${base}/publish/status`, { cache: "no-store" });
        if (!res.ok) return;
        const { job } = await res.json();
        // Ignore the previous run until this one has written its first update.
        if (job && new Date(job.updatedAt).getTime() >= startedAt - 5000) {
          setProgress({ value: job.progress, message: job.message });
        }
      } catch {
        // polling is cosmetic
      }
    }, 1500);

    let result;
    try {
      result = await publishProjectAction({
        projectId: project.id,
        ...(course ? {} : academyId ? { academyId } : {}),
        ...options,
      });
    } catch {
      result = { ok: false, reason: "unknown" };
    }
    clearInterval(poll.current);
    setProgress(null);
    setPending(false);
    setOutcome(result);
  }

  const anyQuizzes = options.includeQuizzes || options.includeFinalExam;
  const canPublish = readiness.canPublish && !pending && (course || academyId);

  return (
    <div className="space-y-6">
      <Hero t={t} course={course} project={project} />

      {lastJob?.status === "failed" && !outcome ? (
        <Notice tone="warning" icon={TriangleAlert}>
          {t("lastFailed")}
        </Notice>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)]">
        <div className="min-w-0 space-y-6">
          <Checklist t={t} base={base} readiness={readiness} />
          <LessonList t={t} lessons={lessons} />
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-6">
          <section className={card} aria-labelledby="publish-options">
            <AcademyPanel
              t={t}
              academies={academies}
              course={course}
              academyId={academyId}
              onChange={setAcademyId}
              disabled={pending}
            />

            <div className="mt-6 border-t border-border pt-6">
              <h2 id="publish-options" className="font-display text-lg text-ink">
                {t("options.title")}
              </h2>
              <div className="mt-3 space-y-1">
                {OPTIONS.map((opt) => (
                  <Toggle
                    key={opt.key}
                    icon={opt.icon}
                    label={t(`options.${opt.key}`)}
                    hint={t(`options.${opt.key}Hint`)}
                    checked={options[opt.key]}
                    disabled={pending}
                    onChange={(value) => setOptions((o) => ({ ...o, [opt.key]: value }))}
                  />
                ))}
              </div>
              <label
                className={cx(
                  "mt-3 flex items-start gap-3 rounded-2xl bg-paper-sunken px-4 py-3",
                  (!anyQuizzes || pending) && "opacity-60",
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
                  checked={options.publishQuizzes}
                  disabled={!anyQuizzes || pending}
                  onChange={(e) => setOptions((o) => ({ ...o, publishQuizzes: e.target.checked }))}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{t("options.publishQuizzes")}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                    {t("options.publishQuizzesHint")}
                  </span>
                </span>
              </label>
              {course ? <p className="mt-3 text-xs leading-relaxed text-ink-muted">{t("options.keepNote")}</p> : null}
            </div>

            <div className="mt-6 border-t border-border pt-6">
              {!readiness.canPublish ? <Blocking t={t} blocking={readiness.blocking} /> : null}
              <button
                type="button"
                onClick={publish}
                disabled={!canPublish}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper shadow-soft transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {pending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : course ? (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Rocket className="h-4 w-4" aria-hidden="true" />
                )}
                {pending ? t("action.publishing") : course ? t("action.republish") : t("action.publish")}
              </button>
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                {course ? t("republishNote") : t("draftNote")}
              </p>
              {progress ? <Progress t={t} progress={progress} /> : null}
            </div>
          </section>

          <section className="rounded-[2rem] border border-dashed border-border px-5 py-5 sm:px-7">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Info className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              {t("format.title")}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">{t("format.body")}</p>
          </section>
        </aside>
      </div>

      {outcome ? (
        <Outcome t={t} outcome={outcome} lessons={lessons} course={course} onDismiss={() => setOutcome(null)} />
      ) : null}
    </div>
  );
}

function Hero({ t, course, project }) {
  const locale = useLocale();
  return (
    <section className={cx(card, "relative overflow-hidden")}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-16 -top-16 h-48 w-48 rounded-full bg-warm-100 opacity-70 blur-2xl"
      />
      <div className="relative flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-2xl min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warm-200 bg-warm-50 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-warm-800 uppercase">
            <Rocket className="h-3 w-3" aria-hidden="true" />
            {t("eyebrow")}
          </span>
          <h2 className="mt-3 font-display text-2xl leading-tight tracking-tight text-ink sm:text-3xl">
            {t("title")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">{t("subtitle")}</p>
        </div>

        {course ? (
          <div className="w-full rounded-3xl border border-border bg-paper p-4 sm:w-auto sm:min-w-[16rem]">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">{t("course.title")}</p>
            <p className="mt-1 line-clamp-2 font-medium text-ink">{course.title}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span
                className={cx(
                  "rounded-full px-2.5 py-0.5 font-semibold",
                  course.status === "published"
                    ? "bg-success/15 text-success"
                    : course.status === "archived"
                      ? "bg-paper-sunken text-ink-muted"
                      : "bg-warm-100 text-warm-800",
                )}
              >
                {t(`course.status.${course.status}`)}
              </span>
              {project.publishedAt ? (
                <span>{t("course.lastPublished", { date: formatDate(project.publishedAt, locale) })}</span>
              ) : null}
            </div>
            <Link
              href={`/dashboard/courses/${course.id}`}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:underline"
            >
              {t("course.open")}
              <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Checklist({ t, base, readiness }) {
  return (
    <section className={card} aria-labelledby="publish-checklist">
      <h2 id="publish-checklist" className="font-display text-xl text-ink">
        {t("checklist.title")}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{t("checklist.subtitle")}</p>
      <ul className="mt-5 divide-y divide-border">
        {CHECKLIST.map((row) => {
          const item = readiness.items[row.key];
          const state = itemState(item);
          const Icon = row.icon;
          const StateIcon = state === "done" ? CircleCheck : state === "partial" ? CircleDashed : CircleAlert;
          return (
            <li key={row.key} className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-paper-sunken text-ink-soft">
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                  {t(`checklist.items.${row.key}`)}
                  {row.required ? (
                    <span className="rounded-full bg-paper-sunken px-2 py-0.5 text-[10px] font-semibold tracking-wide text-ink-muted uppercase">
                      {t("checklist.required")}
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 truncate text-xs text-ink-muted">{t(`checklist.hints.${row.key}`)}</p>
              </div>
              <span
                className={cx(
                  "inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold tabular-nums",
                  state === "done"
                    ? "text-success"
                    : state === "partial"
                      ? "text-warm-700"
                      : row.required
                        ? "text-danger"
                        : "text-ink-muted",
                )}
              >
                <StateIcon className="h-4 w-4" aria-hidden="true" />
                {typeof item.total === "number"
                  ? t("checklist.count", { done: item.done, total: item.total })
                  : t(state === "done" ? "checklist.done" : "checklist.missing")}
              </span>
              <Link
                href={base + row.path}
                className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink"
              >
                {state === "done" ? t("checklist.review") : t("checklist.fix")}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AcademyPanel({ t, academies, course, academyId, onChange, disabled }) {
  return (
    <div>
      <h2 className="flex items-center gap-2 font-display text-lg text-ink">
        <Building2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        {t("academy.title")}
      </h2>
      {course ? (
        <p className="mt-2 text-sm text-ink-soft">{t("academy.existing")}</p>
      ) : academies.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-warning/40 bg-warning/10 p-4">
          <p className="text-sm text-ink">{t("academy.missing")}</p>
          <Link
            href="/dashboard/academy"
            className="mt-3 inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-xs font-semibold text-paper hover:opacity-90"
          >
            {t("academy.create")}
            <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
          </Link>
        </div>
      ) : academies.length === 1 ? (
        <p className="mt-2 text-sm text-ink-soft">{t("academy.into", { name: academies[0].name })}</p>
      ) : (
        <label className="mt-3 block">
          <span className="mb-1.5 block text-xs font-medium text-ink-muted">{t("academy.choose")}</span>
          <select
            value={academyId}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-paper px-3 text-sm text-ink outline-none focus:border-primary/60"
          >
            {academies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function Toggle({ icon: Icon, label, hint, checked, disabled, onChange }) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-paper-sunken",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <Icon className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cx(
          "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
          checked ? "bg-ink" : "bg-border-strong",
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 h-5 w-5 rounded-full bg-paper shadow-soft transition-all",
            checked ? "start-[1.375rem]" : "start-0.5",
          )}
        />
      </span>
    </label>
  );
}

function Blocking({ t, blocking }) {
  return (
    <div className="mb-4 rounded-2xl border border-border bg-paper-sunken p-4">
      <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{t("blocking.title")}</p>
      <ul className="mt-2 space-y-1.5">
        {blocking.map((key) => (
          <li key={key} className="flex items-start gap-2 text-sm text-ink">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
            {t(`blocking.${key}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function progressLabel(t, message) {
  const lesson = /^lesson (\d+)\/(\d+)$/.exec(message ?? "");
  if (lesson) return t("progress.lesson", { current: Number(lesson[1]), total: Number(lesson[2]) });
  if (message === "course") return t("progress.course");
  if (message === "final exam") return t("progress.finalExam");
  if (message === "done") return t("progress.done");
  return t("progress.starting");
}

function Progress({ t, progress }) {
  const value = Math.max(4, Math.min(100, progress.value ?? 0));
  return (
    <div className="mt-5" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium text-ink">{progressLabel(t, progress.message)}</span>
        <span className="text-ink-muted tabular-nums">{Math.round(value)}%</span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-paper-sunken"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
        aria-label={t("progress.title")}
      >
        <div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${value}%` }} />
      </div>
      <p className="mt-2 text-xs text-ink-muted">{t("progress.keepOpen")}</p>
    </div>
  );
}

function StatusDot({ ready, label }) {
  return (
    <span className="inline-flex items-center justify-center" title={label}>
      {ready ? (
        <CircleCheck className="h-4 w-4 text-success" aria-hidden="true" />
      ) : (
        <CircleDashed className="h-4 w-4 text-ink-faint" aria-hidden="true" />
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}

const LESSON_PREVIEW = 8;

function LessonList({ t, lessons }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? lessons : lessons.slice(0, LESSON_PREVIEW);
  const columns = ["text", "quiz", "video"];
  return (
    <section className={card} aria-labelledby="publish-lessons">
      <h2 id="publish-lessons" className="font-display text-xl text-ink">
        {t("lessons.title")}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{t("lessons.subtitle")}</p>
      {lessons.length === 0 ? (
        <p className="mt-5 rounded-2xl bg-paper-sunken px-4 py-6 text-center text-sm text-ink-muted">
          {t("lessons.empty")}
        </p>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="text-xs text-ink-muted">
                <th className="pb-2 text-start font-medium" scope="col">
                  <span className="sr-only">{t("lessons.title")}</span>
                </th>
                {columns.map((c) => (
                  <th key={c} className="w-16 pb-2 text-center font-medium" scope="col">
                    {t(`lessons.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((lesson) => (
                <tr key={lesson.key}>
                  <td className="py-2.5 pe-3">
                    <span className="me-2 inline-block min-w-[2.25rem] font-mono text-xs text-ink-muted tabular-nums">
                      {lesson.number}
                    </span>
                    <span className="text-ink">{lesson.title}</span>
                  </td>
                  {columns.map((c) => (
                    <td key={c} className="py-2.5 text-center">
                      <StatusDot
                        ready={lesson[c]}
                        label={`${t(`lessons.${c}`)}: ${lesson[c] ? t("lessons.ready") : t("lessons.missing")}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {lessons.length > LESSON_PREVIEW ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-3 text-xs font-semibold text-ink-soft hover:text-ink"
            >
              {expanded ? t("lessons.hide") : t("lessons.show", { count: lessons.length })}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function Notice({ tone, icon: Icon, children }) {
  return (
    <div
      className={cx(
        "flex items-start gap-3 rounded-3xl border px-5 py-4 text-sm",
        tone === "danger" ? "border-danger/30 bg-danger/10 text-ink" : "border-warning/40 bg-warning/10 text-ink",
      )}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon className={cx("mt-0.5 h-4 w-4 shrink-0", tone === "danger" ? "text-danger" : "text-warning")} aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Outcome({ t, outcome, lessons, course, onDismiss }) {
  if (!outcome.ok) {
    const key = outcome.detail && ERROR_KEYS.has(outcome.detail) ? outcome.detail : ERROR_KEYS.has(outcome.reason) ? outcome.reason : "unknown";
    return (
      <Notice tone="danger" icon={CircleAlert}>
        <p>{outcome.courseId ? t("errors.partial") : t(`errors.${key}`)}</p>
        {outcome.courseId ? (
          <Link
            href={`/dashboard/courses/${outcome.courseId}`}
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold underline-offset-2 hover:underline"
          >
            {t("result.openCourse")}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </Notice>
    );
  }

  const { summary } = outcome;
  const numberOf = new Map(lessons.map((l) => [l.key, l.number]));
  const live = course?.status === "published";
  const counts = (group) =>
    ["created", "updated", "unchanged", "removed"]
      .filter((k) => summary?.[group]?.[k] > 0)
      .map((k) => t(`result.${k}`, { count: summary[group][k] }))
      .join(" · ") || "—";

  return (
    <section
      className="relative rounded-[2rem] border border-success/30 bg-success/5 p-5 shadow-soft sm:p-7"
      role="status"
      aria-live="polite"
    >
      <button
        type="button"
        onClick={onDismiss}
        className="absolute end-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-paper-sunken hover:text-ink"
        aria-label={t("result.dismiss")}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-success/15 text-success">
          <CircleCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 pe-8">
          <h2 className="font-display text-xl text-ink">
            {outcome.created ? t("result.createdTitle") : t("result.updatedTitle")}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{live ? t("result.bodyLive") : t("result.body")}</p>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {["materials", "quizzes"].map((group) => (
              <div key={group} className="rounded-2xl bg-paper-raised px-4 py-3">
                <dt className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{t(`result.${group}`)}</dt>
                <dd className="mt-1 text-sm text-ink">{counts(group)}</dd>
              </div>
            ))}
          </dl>

          {summary?.skippedQuestions > 0 ? (
            <p className="mt-3 text-xs text-ink-muted">{t("result.skippedQuestions", { count: summary.skippedQuestions })}</p>
          ) : null}

          {summary?.warnings?.length ? (
            <div className="mt-4 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                <TriangleAlert className="h-4 w-4 text-warning" aria-hidden="true" />
                {t("result.warningsTitle")}
              </p>
              <ul className="mt-2 space-y-1 text-xs text-ink-soft">
                {summary.warnings.slice(0, 12).map((w, i) => {
                  const item = t(`result.item.${ITEM_KEYS.has(w.item) ? w.item : "cleanup"}`);
                  const reason = t(`result.reason.${REASON_KEYS.has(w.reason) ? w.reason : "unknown"}`);
                  const lesson = w.lessonKey ? numberOf.get(w.lessonKey) : null;
                  return (
                    <li key={i}>
                      {lesson
                        ? t("result.warningLesson", { item, lesson, reason })
                        : t("result.warningCourse", { item, reason })}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <Link
            href={`/dashboard/courses/${outcome.courseId}`}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper shadow-soft hover:opacity-90"
          >
            {t("result.openCourse")}
            <ArrowUpRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
