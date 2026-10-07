"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Clock, HelpCircle, ListChecks, Loader2, Plus } from "lucide-react";
import { createQuizAction } from "@/app/dashboard/courses/[courseId]/quizzes/actions";
import { FormAlert } from "@/components/courses/form-alert";
import { SectionCard } from "@/components/courses/section-card";
import { cx, input, label } from "@/components/courses/ui";

export function QuizStatusPill({ status }) {
  const t = useTranslations("Quizzes");
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        status === "published"
          ? "bg-success/15 text-success"
          : "bg-paper-sunken text-ink-soft",
      )}
    >
      {t(`status.${status}`)}
    </span>
  );
}

export function QuizzesView({ courseId, quizzes }) {
  const t = useTranslations("Quizzes");

  return (
    <div className="space-y-6">
      <CreateQuizCard courseId={courseId} />

      {quizzes.length === 0 ? (
        <div className="flex flex-col items-center rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-warm-800">
            <ListChecks className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-4 text-base font-semibold text-ink">
            {t("emptyTitle")}
          </p>
          <p className="mt-1 max-w-sm text-sm text-ink-muted">
            {t("emptyBody")}
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {quizzes.map((q) => (
            <li key={q.id}>
              <Link
                href={`/dashboard/courses/${courseId}/quizzes/${q.id}`}
                className="group shadow-soft hover:shadow-lifted flex h-full flex-col gap-4 rounded-[2rem] border border-border bg-paper-raised p-5 transition-shadow"
              >
                <div className="flex items-start justify-between gap-3">
                  <QuizStatusPill status={q.status} />
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-warm-50 text-warm-800">
                    <HelpCircle className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <h3 className="font-display text-xl leading-snug break-words text-ink">
                  {q.title}
                </h3>
                <p className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("questionCount", { count: q.questionCount })}
                  </span>
                  {q.durationMinutes ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("minutes", { count: q.durationMinutes })}
                    </span>
                  ) : null}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CreateQuizCard({ courseId }) {
  const t = useTranslations("Quizzes");
  const [state, formAction, pending] = useActionState(createQuizAction, {});
  const values = state?.values ?? { title: "", duration: "" };
  const err = (name) =>
    state?.fields?.[name] ? t(`fields.${state.fields[name]}`) : null;

  return (
    <SectionCard
      icon={Plus}
      title={t("createTitle")}
      subtitle={t("createSubtitle")}
    >
      <form
        action={formAction}
        noValidate
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
      >
        <input type="hidden" name="courseId" value={courseId} />
        {/* Remount on error so the echoed values re-seed the uncontrolled inputs. */}
        <div
          key={state?.error ? JSON.stringify(values) : "fresh"}
          className="contents"
        >
          <div>
            <label htmlFor="quiz-title" className={label}>
              {t("titleLabel")}
            </label>
            <input
              id="quiz-title"
              name="title"
              required
              maxLength={200}
              defaultValue={values.title}
              placeholder={t("titlePlaceholder")}
              aria-invalid={err("title") ? true : undefined}
              disabled={pending}
              className={cx(input, "h-10")}
            />
            {err("title") ? (
              <p className="mt-1.5 text-[13px] text-danger">{err("title")}</p>
            ) : null}
          </div>
          <div>
            <label htmlFor="quiz-duration" className={label}>
              {t("durationLabel")}
            </label>
            <input
              id="quiz-duration"
              name="duration"
              type="number"
              inputMode="numeric"
              min={1}
              max={600}
              defaultValue={values.duration}
              placeholder={t("optional")}
              aria-invalid={err("duration") ? true : undefined}
              disabled={pending}
              className={cx(input, "h-10")}
            />
            {err("duration") ? (
              <p className="mt-1.5 text-[13px] text-danger">
                {err("duration")}
              </p>
            ) : null}
          </div>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="shadow-soft inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {t("create")}
        </button>
        {state?.error && !state?.fields ? (
          <div className="sm:col-span-3">
            <FormAlert error={state.error} />
          </div>
        ) : null}
      </form>
    </SectionCard>
  );
}
