"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  HelpCircle,
  ListChecks,
  Loader2,
  Plus,
} from "lucide-react";
import { createQuizAction } from "@/app/dashboard/courses/[courseId]/quizzes/actions";
import { FormAlert } from "@/components/courses/form-alert";
import { SectionCard } from "@/components/courses/section-card";
import { input, label } from "@/components/courses/ui";
import { EmptyCard } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";

export function QuizStatusPill({ status }) {
  const t = useTranslations("Quizzes");
  return (
    <Tag tone={status === "published" ? "green" : "neutral"}>
      {t(`status.${status}`)}
    </Tag>
  );
}

/** The course's quizzes tab (Figma 72:1100 / 72:1290). */
export function QuizzesView({ courseId, quizzes }) {
  const t = useTranslations("Quizzes");

  return (
    <div className="space-y-8">
      <CreateQuizCard courseId={courseId} />

      {quizzes.length === 0 ? (
        <EmptyCard
          icon={ListChecks}
          title={t("emptyTitle")}
          body={t("emptyBody")}
        />
      ) : (
        <ul className="space-y-3">
          {quizzes.map((q) => (
            <li key={q.id}>
              <Link
                href={`/dashboard/courses/${courseId}/quizzes/${q.id}`}
                className="group flex items-center gap-4 rounded-3xl border border-border bg-paper-raised p-5 transition-colors hover:border-border-strong"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-warm-50 text-gold-text">
                  <HelpCircle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h3
                      dir="auto"
                      className="text-xl font-bold break-words text-ink"
                    >
                      {q.title}
                    </h3>
                    <QuizStatusPill status={q.status} />
                  </div>
                  <p className="mt-1 text-sm text-ink-soft">
                    {t("questionCount", { count: q.questionCount })}
                    {q.durationMinutes
                      ? ` - ${t("minutes", { count: q.durationMinutes })}`
                      : null}
                  </p>
                </div>
                <ArrowRight
                  className="h-5 w-5 shrink-0 text-ink transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                  aria-hidden="true"
                />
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
              className={input}
            />
            {err("title") ? (
              <p className="mt-1.5 text-sm text-danger">{err("title")}</p>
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
              className={input}
            />
            {err("duration") ? (
              <p className="mt-1.5 text-sm text-danger">{err("duration")}</p>
            ) : null}
          </div>
        </div>
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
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
