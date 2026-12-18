"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  BookOpenText,
  Check,
  GalleryVerticalEnd,
  ListChecks,
  Loader2,
  Radio,
  RefreshCw,
  Target,
} from "lucide-react";
import { cx, input, label } from "@/components/courses/ui";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress";
import { SectionHead } from "@/components/ui/section-head";
import { InlineError } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";
import { groupByWeek } from "@/lib/study-plan/schedule";
import { buildPlanAction, toggleTaskAction } from "./actions";

const KIND_ICON = {
  material: BookOpenText,
  quiz: ListChecks,
  flashcards: GalleryVerticalEnd,
  review: Target,
  live: Radio,
};
const DAYS = [0, 1, 2, 3, 4, 5, 6];

function intlLocale(locale) {
  return locale === "ar" ? "ar-SA-u-ca-gregory" : "en-GB";
}

function dayLabel(
  day,
  locale,
  opts = { weekday: "long", day: "numeric", month: "long" },
) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    ...opts,
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

function weekdayName(n, locale) {
  // 2023-01-01 was a Sunday.
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2023, 0, 1 + n)));
}

export function StudyPlanView({ course, state }) {
  const t = useTranslations("StudentAI");
  const [editing, setEditing] = useState(false);

  const note = state.preview ? (
    <p className="mb-6 rounded-2xl border border-warm bg-warm-50 px-5 py-4 text-base text-ink">
      {t("plan.previewNote")}
    </p>
  ) : null;

  if (!state.plan || editing) {
    return (
      <div className="mx-auto w-full max-w-4xl flex-1 p-4 sm:p-8">
        {note}
        <PlanSetup
          course={course}
          plan={state.plan}
          today={state.today}
          onCancel={state.plan ? () => setEditing(false) : null}
          onDone={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-8">
      {note}
      <PlanBoard
        course={course}
        plan={state.plan}
        today={state.today}
        onEdit={() => setEditing(true)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ setup */

function PlanSetup({ course, plan, today, onCancel, onDone }) {
  const t = useTranslations("StudentAI");
  const locale = useLocale();
  const [hours, setHours] = useState(plan?.hoursPerWeek ?? 5);
  const [days, setDays] = useState(
    () => new Set(plan?.studyDays?.length ? plan.studyDays : [0, 1, 2, 3, 4]),
  );
  const [state, formAction, pending] = useActionState(
    async (prev, formData) => {
      const result = await buildPlanAction(prev, formData);
      if (result?.ok) onDone?.();
      return result;
    },
    {},
  );

  return (
    <form action={formAction} className="space-y-8">
      <input type="hidden" name="courseId" value={course.id} />
      <input type="hidden" name="locale" value={locale} />
      {[...days].map((d) => (
        <input key={d} type="hidden" name="studyDays" value={d} />
      ))}

      <div>
        <h2 className="font-display text-4xl leading-tight text-ink">
          {plan ? t("plan.editTitle") : t("plan.setupTitle")}
        </h2>
        <p className="mt-2 max-w-prose text-base text-ink-soft">
          {t("plan.setupBody")}
        </p>
      </div>

      <div className="space-y-8 rounded-3xl border border-border bg-paper-raised p-6 sm:p-8">
        <div>
          <label htmlFor="plan-hours" className={label}>
            {t("plan.hoursLabel")}
          </label>
          <div className="mt-2 flex items-center gap-5">
            <input
              id="plan-hours"
              name="hoursPerWeek"
              type="range"
              min={1}
              max={20}
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              className="h-11 flex-1 accent-[hsl(var(--primary))]"
              aria-valuetext={t("plan.hoursValue", { count: hours })}
            />
            <output
              htmlFor="plan-hours"
              aria-live="off"
              className="w-32 shrink-0 text-end"
            >
              <span className="text-5xl leading-none font-light text-ink tabular-nums rtl:font-normal">
                {hours}
              </span>
              <span className="ms-2 text-base text-ink-muted">
                {t("plan.hoursUnit", { count: hours })}
              </span>
            </output>
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            {t("plan.perDay", {
              minutes: Math.round((hours * 60) / Math.max(1, days.size)),
            })}
          </p>
        </div>

        <fieldset>
          <legend className={label}>{t("plan.daysLabel")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {DAYS.map((d) => {
              const on = days.has(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setDays((set) => {
                      const next = new Set(set);
                      if (on && next.size > 1) next.delete(d);
                      else next.add(d);
                      return next;
                    })
                  }
                  className={cx(
                    "min-h-11 min-w-16 rounded-full px-4 text-base font-semibold transition-colors",
                    on
                      ? "border-2 border-transparent bg-surface-green text-white"
                      : "border border-border-strong text-ink hover:bg-paper-sunken",
                  )}
                >
                  {weekdayName(d, locale)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label htmlFor="plan-target" className={label}>
            {t("plan.targetLabel")}
          </label>
          <input
            id="plan-target"
            name="targetDate"
            type="date"
            min={today}
            defaultValue={plan?.targetDate ?? ""}
            className={cx(input, "max-w-xs")}
          />
          <p className="mt-1.5 text-sm text-ink-muted">
            {t("plan.targetHint")}
          </p>
        </div>
      </div>

      {state?.error ? (
        <InlineError>
          {t(
            `plan.errors.${["past_date", "nothing_to_plan", "archived", "forbidden", "invalid"].includes(state.error) ? state.error : "unknown"}`,
          )}
        </InlineError>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button kind="gold" type="submit" disabled={pending}>
          {pending ? (
            <Loader2
              className="h-5 w-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : null}
          {pending
            ? t("plan.building")
            : plan
              ? t("plan.rebuild")
              : t("plan.build")}
        </Button>
        {onCancel ? (
          <Button kind="outline" onClick={onCancel} disabled={pending}>
            {t("plan.cancel")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ board */

function PlanBoard({ course, plan, today, onEdit }) {
  const t = useTranslations("StudentAI");
  const locale = useLocale();
  const [optimistic, setOptimistic] = useOptimistic(
    plan.tasks,
    (tasks, { id, done }) =>
      tasks.map((task) => (task.id === id ? { ...task, done } : task)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState(false);

  function toggle(task) {
    startTransition(async () => {
      setOptimistic({ id: task.id, done: !task.done });
      const result = await toggleTaskAction({
        courseId: course.id,
        taskId: task.id,
        done: !task.done,
      });
      setError(Boolean(result?.error));
    });
  }

  const done = optimistic.filter((x) => x.done);
  const percent = plan.stats.totalMinutes
    ? Math.round(
        (done.reduce((s, x) => s + (x.minutes ?? 0), 0) /
          plan.stats.totalMinutes) *
          100,
      )
    : 0;
  // Today's tasks (done ones stay, ticked) plus anything left over from earlier days.
  const focus = optimistic.filter(
    (x) => x.scheduledOn === today || (!x.done && x.scheduledOn < today),
  );
  const weeks = groupByWeek(
    optimistic.filter((x) => x.scheduledOn > today),
    today,
  );

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-10">
        <header className="space-y-3">
          <h2 className="font-display text-4xl leading-tight text-ink">
            {t("plan.title")}
          </h2>
          {plan.summary ? (
            <p dir="auto" className="max-w-prose text-base text-ink-soft">
              {plan.summary}
            </p>
          ) : null}
          <div className="max-w-xl pt-2">
            <p className="mb-2 flex items-baseline justify-between gap-3 text-sm">
              <span className="text-ink-soft">
                {t("plan.progress", {
                  done: done.length,
                  total: optimistic.length,
                })}
              </span>
              <span className="font-bold text-ink tabular-nums">
                {percent}%
              </span>
            </p>
            <ProgressBar
              percent={percent}
              label={t("plan.progress", {
                done: done.length,
                total: optimistic.length,
              })}
            />
          </div>
        </header>

        {plan.stats.hoursNeeded ? (
          <p className="flex items-start gap-3 rounded-2xl bg-warning px-5 py-4 text-base font-semibold text-warning-foreground">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0"
              aria-hidden="true"
            />
            {t("plan.tooLittleTime", {
              date: dayLabel(plan.targetDate, locale, {
                day: "numeric",
                month: "long",
              }),
              hours: plan.stats.hoursNeeded,
            })}
          </p>
        ) : null}

        {/* Today, plus anything overdue */}
        <section className="space-y-4">
          <SectionHead
            as="h3"
            title={t("plan.today", { date: dayLabel(today, locale) })}
          />
          {focus.length ? (
            <ul className="space-y-2">
              {focus.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  course={course}
                  today={today}
                  onToggle={toggle}
                  highlight
                />
              ))}
            </ul>
          ) : (
            <p className="text-base text-ink-soft">
              {optimistic.every((x) => x.done)
                ? t("plan.allDone")
                : t("plan.restDay")}
            </p>
          )}
        </section>

        {weeks.map((w) => (
          <section key={w.week} className="space-y-2">
            <SectionHead as="h3" title={t("plan.week", { n: w.week })} />
            <ol className="divide-y divide-border">
              {w.days.map((d) => (
                <li key={d.day} className="flex items-start gap-4 py-4">
                  <DayNumber day={d.day} locale={locale} />
                  <ul className="min-w-0 flex-1 space-y-2">
                    {d.tasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        course={course}
                        today={today}
                        onToggle={toggle}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {error ? <InlineError>{t("plan.toggleError")}</InlineError> : null}
      </div>

      <PlanSettings plan={plan} locale={locale} onEdit={onEdit} />
    </div>
  );
}

/** Big day numeral over the weekday name (60:584). */
function DayNumber({ day, locale }) {
  return (
    <p className="w-20 shrink-0">
      <span className="block text-4xl leading-none font-light text-ink tabular-nums rtl:font-normal">
        {dayLabel(day, locale, { day: "numeric" })}
      </span>
      <span className="mt-1 block text-sm text-ink-muted">
        {dayLabel(day, locale, { weekday: "long" })}
      </span>
    </p>
  );
}

/** The plan's settings at a glance, with the way back to the setup form. */
function PlanSettings({ plan, locale, onEdit }) {
  const t = useTranslations("StudentAI");
  return (
    <aside
      aria-labelledby="plan-settings"
      className="space-y-5 rounded-3xl border border-border bg-paper-raised p-6"
    >
      <h3 id="plan-settings" className="font-display text-xl text-ink">
        {t("plan.settingsTitle")}
      </h3>
      <dl className="space-y-5">
        <div>
          <dt className="sr-only">{t("plan.hoursLabel")}</dt>
          <dd className="text-base text-ink-soft">
            {t("plan.hoursValue", { count: plan.hoursPerWeek })}
          </dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-ink">
            {t("plan.daysLabel")}
          </dt>
          <dd className="mt-2">
            <ul className="flex flex-wrap gap-1.5">
              {DAYS.filter((d) => plan.studyDays.includes(d)).map((d) => (
                <li
                  key={d}
                  className="inline-flex min-h-8 items-center rounded-full bg-surface-green px-3 text-sm font-semibold text-white"
                >
                  {weekdayName(d, locale)}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        {plan.stats.lastDay ? (
          <div>
            <dt className="sr-only">{t("plan.targetLabel")}</dt>
            <dd className="text-sm text-ink-muted">
              {t("plan.finishOn", {
                date: dayLabel(plan.stats.lastDay, locale, {
                  day: "numeric",
                  month: "long",
                }),
              })}
            </dd>
          </div>
        ) : null}
      </dl>
      <Button kind="dark" onClick={onEdit} className="w-full">
        <RefreshCw className="h-5 w-5" aria-hidden="true" />
        {t("plan.change")}
      </Button>
    </aside>
  );
}

function taskHref(task, course) {
  const base = `/dashboard/learning/${course.id}`;
  if (task.kind === "material") return `${base}?m=${task.refId}`;
  if (task.kind === "quiz")
    return `/dashboard/explore/${course.id}/quizzes/${task.refId}`;
  if (task.kind === "flashcards") return `${base}/flashcards`;
  if (task.kind === "live") return `${base}/live`;
  return task.refId ? `${base}?m=${task.refId}` : `${base}/assistant`;
}

// Icon tiles by kind: soft gold for quizzes and live, mint for study.
const KIND_TILE = {
  quiz: "bg-warm-50 text-gold-text",
  live: "bg-warm-50 text-gold-text",
};

function TaskRow({ task, course, today, onToggle, highlight = false }) {
  const t = useTranslations("StudentAI");
  const Icon = KIND_ICON[task.kind] ?? BookOpenText;
  const overdue = !task.done && task.scheduledOn < today;
  const title =
    task.kind === "flashcards" ? t("plan.flashcardSession") : task.title;

  return (
    <li
      className={cx(
        "flex items-start gap-4 rounded-2xl bg-paper-raised p-4",
        highlight && !task.done
          ? "border-2 border-warm"
          : "border border-border",
      )}
    >
      <span
        className={cx(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg",
          KIND_TILE[task.kind] ?? "bg-primary-soft text-primary",
        )}
        aria-hidden="true"
      >
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={taskHref(task, course)}
          className={cx(
            "inline-flex min-h-6 max-w-full items-baseline gap-1.5 text-base font-bold underline-offset-4 hover:underline",
            task.done ? "text-ink-muted line-through" : "text-ink",
          )}
        >
          <span className="shrink-0 font-semibold text-ink-muted">
            {t(`plan.kinds.${task.kind}`)}:
          </span>
          <span dir="auto" className="truncate">
            {title}
          </span>
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-sm text-ink-muted tabular-nums">
            {t("plan.minutes", { count: task.minutes ?? 0 })}
          </span>
          {overdue ? <Tag tone="gold">{t("plan.overdue")}</Tag> : null}
        </div>
        {task.tip && !task.done ? (
          <p dir="auto" className="mt-1 text-sm text-ink-soft">
            {task.tip}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={title}
        onClick={() => onToggle(task)}
        className={cx(
          "mt-2.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition-colors",
          task.done
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border-strong hover:border-primary",
        )}
      >
        {task.done ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
      </button>
    </li>
  );
}
