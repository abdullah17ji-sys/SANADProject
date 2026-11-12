"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  BookOpenText,
  CalendarCheck,
  Check,
  GalleryVerticalEnd,
  ListChecks,
  Loader2,
  Radio,
  Target,
} from "lucide-react";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  input,
  label,
} from "@/components/courses/ui";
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
    <p className="mb-6 rounded-xl border border-warm-200 bg-warm-50 px-4 py-3 text-[13px] leading-relaxed text-warm-900">
      {t("plan.previewNote")}
    </p>
  ) : null;

  if (!state.plan || editing) {
    return (
      <Wrap>
        {note}
        <PlanSetup
          course={course}
          plan={state.plan}
          today={state.today}
          onCancel={state.plan ? () => setEditing(false) : null}
          onDone={() => setEditing(false)}
        />
      </Wrap>
    );
  }

  return (
    <Wrap>
      {note}
      <PlanBoard
        course={course}
        plan={state.plan}
        today={state.today}
        onEdit={() => setEditing(true)}
      />
    </Wrap>
  );
}

function Wrap({ children }) {
  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      {children}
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
        <h2 className="font-display text-3xl leading-tight text-ink sm:text-4xl">
          {plan ? t("plan.editTitle") : t("plan.setupTitle")}
        </h2>
        <p className="mt-2 max-w-prose text-[15px] leading-relaxed text-ink-soft">
          {t("plan.setupBody")}
        </p>
      </div>

      <div className={cx(card, "space-y-8")}>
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
              className="h-2 flex-1 accent-[hsl(var(--primary))]"
              aria-valuetext={t("plan.hoursValue", { count: hours })}
            />
            <output htmlFor="plan-hours" className="w-28 shrink-0 text-end">
              <span className="font-display text-4xl text-ink tabular-nums">
                {hours}
              </span>
              <span className="ms-1.5 text-sm text-ink-muted">
                {t("plan.hoursUnit", { count: hours })}
              </span>
            </output>
          </div>
          <p className="mt-2 text-[13px] text-ink-muted">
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
                    "h-10 min-w-14 rounded-xl border px-3 text-sm font-medium transition-colors",
                    on
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-paper-raised text-ink-soft hover:border-primary/40 hover:text-ink",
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
            className={cx(input, "h-11 max-w-xs")}
          />
          <p className="mt-1.5 text-[13px] text-ink-muted">
            {t("plan.targetHint")}
          </p>
        </div>
      </div>

      {state?.error ? (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          {t(
            `plan.errors.${["past_date", "nothing_to_plan", "archived", "forbidden", "invalid"].includes(state.error) ? state.error : "unknown"}`,
          )}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {pending
            ? t("plan.building")
            : plan
              ? t("plan.rebuild")
              : t("plan.build")}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className={btnSecondary}
          >
            {t("plan.cancel")}
          </button>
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
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl min-w-0">
          <h2 className="font-display text-3xl leading-tight text-ink sm:text-4xl">
            {t("plan.title")}
          </h2>
          {plan.summary ? (
            <p
              dir="auto"
              className="mt-2 text-[15px] leading-relaxed text-ink-soft"
            >
              {plan.summary}
            </p>
          ) : null}
          <p className="mt-2 text-[13px] text-ink-muted">
            {t("plan.settingsLine", {
              hours: plan.hoursPerWeek,
              days: plan.studyDays.length,
            })}
            {plan.stats.lastDay
              ? ` ${t("plan.finishOn", { date: dayLabel(plan.stats.lastDay, locale, { day: "numeric", month: "long" }) })}`
              : ""}
          </p>
        </div>
        <button type="button" onClick={onEdit} className={btnSecondary}>
          {t("plan.change")}
        </button>
      </header>

      <div>
        <div className="flex items-baseline justify-between text-[13px]">
          <span className="text-ink-soft">
            {t("plan.progress", {
              done: done.length,
              total: optimistic.length,
            })}
          </span>
          <span className="font-semibold text-ink tabular-nums">
            {percent}%
          </span>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-paper-sunken"
          aria-hidden="true"
        >
          <span
            className="block h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {plan.stats.hoursNeeded ? (
        <p className="flex items-start gap-2 rounded-xl border border-warm-200 bg-warm-50 px-4 py-3 text-sm text-warm-900">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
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
      <section
        aria-labelledby="plan-today"
        className={cx(card, "ring-2 ring-primary/15")}
      >
        <h3
          id="plan-today"
          className="flex items-center gap-2 text-base font-semibold text-ink"
        >
          <CalendarCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          {t("plan.today", { date: dayLabel(today, locale) })}
        </h3>
        {focus.length ? (
          <ul className="mt-3 divide-y divide-border">
            {focus.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                course={course}
                today={today}
                onToggle={toggle}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">
            {optimistic.every((x) => x.done)
              ? t("plan.allDone")
              : t("plan.restDay")}
          </p>
        )}
      </section>

      {weeks.map((w) => (
        <section key={w.week} aria-labelledby={`plan-week-${w.week}`}>
          <h3
            id={`plan-week-${w.week}`}
            className="text-sm font-semibold text-ink-muted"
          >
            {t("plan.week", { n: w.week })}
          </h3>
          <ol className="mt-3 space-y-4 border-s-2 border-border ps-5">
            {w.days.map((d) => (
              <li key={d.day} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -start-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-paper bg-border-strong"
                />
                <p className="text-[13px] font-medium text-ink">
                  {dayLabel(d.day, locale)}
                </p>
                <ul className="mt-1 divide-y divide-border rounded-xl border border-border bg-paper-raised">
                  {d.tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      course={course}
                      today={today}
                      onToggle={toggle}
                      compact
                    />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      ))}

      {error ? (
        <p role="alert" className="text-center text-[13px] text-danger">
          {t("plan.toggleError")}
        </p>
      ) : null}
    </div>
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

function TaskRow({ task, course, today, onToggle, compact = false }) {
  const t = useTranslations("StudentAI");
  const Icon = KIND_ICON[task.kind] ?? BookOpenText;
  const overdue = !task.done && task.scheduledOn < today;
  const title =
    task.kind === "flashcards" ? t("plan.flashcardSession") : task.title;

  return (
    <li
      className={cx("flex items-start gap-3", compact ? "px-3 py-2.5" : "py-3")}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={t(task.done ? "plan.markNotDone" : "plan.markDone", {
          title,
        })}
        onClick={() => onToggle(task)}
        className={cx(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors",
          task.done
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border-strong hover:border-primary",
        )}
      >
        {task.done ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : null}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <Link
            href={taskHref(task, course)}
            className={cx(
              "inline-flex min-w-0 items-center gap-1.5 text-sm font-medium hover:text-primary",
              task.done ? "text-ink-muted line-through" : "text-ink",
            )}
          >
            <Icon
              className="h-3.5 w-3.5 shrink-0 text-ink-muted"
              aria-hidden="true"
            />
            <span className="me-1 shrink-0 text-ink-muted">
              {t(`plan.kinds.${task.kind}`)}:
            </span>
            <span dir="auto" className="truncate">
              {title}
            </span>
          </Link>
          <span className="text-[12px] text-ink-muted tabular-nums">
            {t("plan.minutes", { count: task.minutes ?? 0 })}
          </span>
          {overdue ? (
            <span className="rounded-full bg-warm-100 px-2 py-0.5 text-[11px] font-semibold text-warm-800">
              {t("plan.overdue")}
            </span>
          ) : null}
        </div>
        {task.tip && !task.done ? (
          <p
            dir="auto"
            className="mt-1 text-[13px] leading-relaxed text-ink-soft"
          >
            {task.tip}
          </p>
        ) : null}
      </div>
    </li>
  );
}
