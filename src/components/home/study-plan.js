"use client";

import { useLocale, useTranslations } from "next-intl";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";
import { cx } from "@/components/courses/ui";

/*
 * An example week (Figma 55:88). Every task kind here is one the study plan
 * really schedules (src/lib/study-plan/schedule.js), and the labels come from the
 * plan screen's own copy (StudentAI.plan). The week itself is illustration.
 * Totals match the tasks: 7 tasks, 2 done, 180 minutes over 4 days.
 */
const WEEK = [
  {
    weekday: 0,
    date: 20,
    tasks: [
      { kind: "material", title: "lesson1", minutes: 20, done: true },
      { kind: "material", title: "lesson2", minutes: 25, done: true },
    ],
  },
  { weekday: 1, date: 21, tasks: [{ kind: "live", minutes: 45 }] },
  {
    weekday: 2,
    date: 22,
    today: true,
    tasks: [
      { kind: "flashcards", minutes: 15 },
      { kind: "material", title: "lesson3", minutes: 30 },
    ],
  },
  { weekday: 3, date: 23, tasks: [] },
  {
    weekday: 4,
    date: 24,
    tasks: [
      { kind: "quiz", title: "quiz", minutes: 15 },
      { kind: "material", title: "lesson4", minutes: 30 },
    ],
  },
];

// Same locales as the plan screen, so Arabic shows Arabic digits there and here.
const intlLocale = (locale) =>
  locale === "ar" ? "ar-SA-u-ca-gregory" : "en-GB";

function weekdayName(n, locale) {
  // 2023-01-01 was a Sunday.
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2023, 0, 1 + n)));
}

// Live sessions are gold, quizzes green, finished tasks muted and struck through.
function taskLook(task) {
  if (task.done)
    return {
      card: "border-border text-ink-muted",
      label: "",
      title: "line-through",
    };
  if (task.kind === "live")
    return {
      card: "border-warm bg-warm text-warm-foreground",
      label: "",
      title: "",
    };
  if (task.kind === "quiz")
    return {
      card: "border-surface-green bg-surface-green text-white",
      label: "text-on-green",
      title: "",
    };
  return {
    card: "border-border bg-paper-raised text-ink",
    label: "text-primary",
    title: "",
  };
}

function Task({ task, t, tp, num }) {
  const look = taskLook(task);
  const minutes = tp("minutes", { count: num(task.minutes) });
  const title =
    task.kind === "live"
      ? t("liveTitle")
      : task.kind === "flashcards"
        ? tp("flashcardSession")
        : t(task.title);
  return (
    <div className={cx("flex flex-col gap-1 rounded-lg border p-3", look.card)}>
      <span className={cx("text-sm font-bold", look.label)}>
        {tp(`kinds.${task.kind}`)}
      </span>
      <span dir="auto" className={cx("text-sm leading-snug", look.title)}>
        {title}
      </span>
      <span className="text-sm">
        {task.kind === "live" ? t("liveTime", { minutes }) : minutes}
      </span>
    </div>
  );
}

function Week({ t, tp, locale }) {
  const nf = new Intl.NumberFormat(intlLocale(locale));
  const num = (n) => nf.format(n);
  return (
    <div aria-hidden="true">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b-[3px] border-ink pb-3.5">
        <p className="font-display text-4xl text-ink">{tp("title")}</p>
        <div className="text-sm sm:text-end">
          <p className="text-ink-soft">
            <span className="font-semibold text-ink">
              {tp("week", { n: num(1) })}
            </span>
            {" - "}
            {tp("progress", { done: num(2), total: num(7) })}
          </p>
          <p className="text-ink-soft">{t("weekHours")}</p>
        </div>
      </div>
      <div className="grid xl:grid-cols-5 xl:border-s xl:border-border">
        {WEEK.map((day) => (
          <div
            key={day.weekday}
            className={cx(
              "flex min-w-0 flex-col gap-2.5 border-b border-border px-3 py-4 [overflow-wrap:anywhere] xl:border-e xl:border-b-0",
              day.today && "bg-paper-raised",
            )}
          >
            <div className="flex items-end justify-between gap-2">
              {day.today ? (
                <span className="rounded-full bg-surface-green px-2.5 py-0.5 text-sm font-bold text-white">
                  {t("today")}
                </span>
              ) : (
                <span className="text-base font-semibold text-ink-soft">
                  {weekdayName(day.weekday, locale)}
                </span>
              )}
              <span
                className={cx(
                  "text-5xl leading-none",
                  day.today
                    ? "font-display text-primary"
                    : "font-light text-ink",
                )}
              >
                {num(day.date)}
              </span>
            </div>
            {day.tasks.length ? (
              day.tasks.map((task, i) => (
                <Task key={i} task={task} t={t} tp={tp} num={num} />
              ))
            ) : (
              <p className="text-sm leading-normal text-ink-soft">
                {tp("restDay")}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Green poster with the stepped edge, beside an example week of the study plan. */
export function StudyPlanSection() {
  const t = useTranslations("Home.plan");
  const tp = useTranslations("StudentAI.plan");
  const locale = useLocale();

  return (
    <section
      aria-labelledby="landing-plan"
      className="mt-16 flex flex-col lg:mt-24 lg:flex-row"
    >
      <div className="flex flex-col lg:w-[39%] lg:max-w-[560px] lg:shrink-0 lg:flex-row">
        <div
          data-surface="green"
          className="flex flex-1 flex-col justify-center bg-surface-green px-5 pt-12 pb-10 sm:px-9 lg:py-14 lg:ps-14 lg:pe-16"
        >
          <p className="text-xl font-bold text-warm">{t("eyebrow")}</p>
          <h2
            id="landing-plan"
            className="mt-4 font-display text-[clamp(2.25rem,4vw,3.625rem)] leading-[1.02] text-white"
          >
            {t("title")}
          </h2>
          <p className="mt-7 text-lg leading-[1.55] text-on-green">
            {t("body")}
          </p>
        </div>
        <CrenellatedEdge orientation="vertical" className="hidden lg:block" />
        <CrenellatedEdge className="lg:hidden" />
      </div>
      <figure className="min-w-0 flex-1 px-5 py-12 sm:px-9 lg:py-[72px] lg:ps-[60px] lg:pe-14">
        <Week t={t} tp={tp} locale={locale} />
        <figcaption className="mt-3.5 text-sm text-ink-soft">
          {t("caption")}
        </figcaption>
      </figure>
    </section>
  );
}
