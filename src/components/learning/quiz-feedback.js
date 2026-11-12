"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { BookOpenText, Check, Lightbulb, Loader2, Target } from "lucide-react";
import { requestFeedbackAction } from "@/app/dashboard/explore/[courseId]/quizzes/actions";
import { btnSecondary, card, cx } from "@/components/courses/ui";

const POLL_MS = 4000;
const MAX_POLLS = 38; // about 2.5 minutes
const DIFFICULTIES = ["easy", "medium", "hard"];

/** FR82: AI feedback on a submitted attempt (pending -> polls, ready -> shows, failed -> retry). */
export function AiFeedback({ quiz, result }) {
  const t = useTranslations("StudentAI");
  const router = useRouter();
  const status = result.feedbackStatus;
  const [polls, setPolls] = useState(0);
  const timedOut = polls >= MAX_POLLS;

  useEffect(() => {
    if (status !== "pending" || timedOut) return undefined;
    const id = setTimeout(() => {
      setPolls((n) => n + 1);
      router.refresh();
    }, POLL_MS);
    return () => clearTimeout(id);
  }, [status, timedOut, polls, router]);

  if (status === "pending") {
    return (
      <section className={card} aria-live="polite">
        {timedOut ? (
          <p className="text-sm text-ink-soft">{t("feedback.slow")}</p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <Loader2
              className="h-4 w-4 animate-spin text-primary"
              aria-hidden="true"
            />
            {t("feedback.pending")}
          </p>
        )}
      </section>
    );
  }

  if (status !== "ready" || !result.feedback) {
    return (
      <section
        className={cx(
          card,
          "flex flex-wrap items-center justify-between gap-3",
        )}
      >
        <p className="text-sm text-ink-soft">
          {status === "failed"
            ? t("feedback.failed")
            : t("feedback.notRequested")}
        </p>
        <RequestButton
          quiz={quiz}
          result={result}
          retry={status === "failed"}
        />
      </section>
    );
  }

  const fb = result.feedback;
  const lessons = `/dashboard/learning/${quiz.courseId}`;

  return (
    <section
      className={cx(card, "space-y-6")}
      aria-labelledby="ai-feedback-title"
    >
      <div>
        <h2 id="ai-feedback-title" className="font-display text-2xl text-ink">
          {t("feedback.title")}
        </h2>
        <p dir="auto" className="mt-2 text-[15px] leading-7 text-ink-soft">
          {fb.summary}
        </p>
      </div>

      {fb.analysis ? <Breakdown analysis={fb.analysis} /> : null}

      {fb.strengths?.length ? (
        <div>
          <h3 className="text-sm font-semibold text-ink">
            {t("feedback.strengths")}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {fb.strengths.map((s) => (
              <li
                key={s}
                dir="auto"
                className="flex items-start gap-2 text-sm text-ink-soft"
              >
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-success"
                  aria-hidden="true"
                />
                {s}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {fb.weakAreas?.length ? (
        <div>
          <h3 className="text-sm font-semibold text-ink">
            {t("feedback.weakAreas")}
          </h3>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {fb.weakAreas.map((w) => (
              <li key={w.topic} className="px-4 py-3">
                <p
                  dir="auto"
                  className="flex items-start gap-2 text-sm font-semibold text-ink"
                >
                  <Target
                    className="mt-0.5 h-4 w-4 shrink-0 text-warm-600"
                    aria-hidden="true"
                  />
                  {w.topic}
                </p>
                <p
                  dir="auto"
                  className="mt-1 ps-6 text-sm leading-6 text-ink-soft"
                >
                  {w.advice}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 ps-6 text-[12px] text-ink-muted">
                  {w.questions?.length ? (
                    <span>
                      {t("feedback.questions", {
                        list: w.questions.join(", "),
                      })}
                    </span>
                  ) : null}
                  {w.source ? (
                    <Link
                      href={`${lessons}?m=${w.source.materialId}${w.source.page ? `&p=${w.source.page}` : ""}`}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      <BookOpenText
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span dir="auto">
                        {w.source.page
                          ? t("feedback.reviewPage", {
                              title: w.source.materialTitle,
                              page: w.source.page,
                            })
                          : t("feedback.review", {
                              title: w.source.materialTitle,
                            })}
                      </span>
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={`${lessons}/flashcards`} className={btnSecondary}>
              {t("feedback.toFlashcards")}
            </Link>
            <Link href={`${lessons}/assistant`} className={btnSecondary}>
              {t("feedback.toAssistant")}
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** FR79: score per difficulty (only levels the quiz used). */
function Breakdown({ analysis }) {
  const t = useTranslations("StudentAI");
  const rows = DIFFICULTIES.filter((d) => analysis.byDifficulty?.[d]);
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">
        {t("feedback.byDifficulty")}
      </h3>
      <dl className="mt-2 grid gap-2 sm:grid-cols-3">
        {rows.map((d) => {
          const { correct, total } = analysis.byDifficulty[d];
          const pct = Math.round((correct / total) * 100);
          return (
            <div key={d} className="rounded-xl bg-paper-sunken px-3 py-2.5">
              <dt className="flex items-baseline justify-between text-[12px] text-ink-muted">
                {t(`feedback.difficulty.${d}`)}
                <span className="text-ink tabular-nums">
                  {correct}/{total}
                </span>
              </dt>
              <dd
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
                aria-label={`${pct}%`}
              >
                <span
                  className={cx(
                    "block h-full rounded-full",
                    pct >= 70
                      ? "bg-success"
                      : pct >= 40
                        ? "bg-warm-400"
                        : "bg-danger",
                  )}
                  style={{ width: `${pct}%` }}
                />
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function RequestButton({ quiz, result, retry }) {
  const t = useTranslations("StudentAI");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(
    requestFeedbackAction,
    {},
  );
  return (
    <form action={formAction}>
      <input type="hidden" name="courseId" value={quiz.courseId} />
      <input type="hidden" name="quizId" value={quiz.id} />
      <input type="hidden" name="attemptId" value={result.id} />
      <input type="hidden" name="locale" value={locale} />
      <button type="submit" disabled={pending} className={btnSecondary}>
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : null}
        {retry ? t("feedback.retry") : t("feedback.request")}
      </button>
      {state?.error ? (
        <p role="alert" className="mt-1 text-[12px] text-danger">
          {t("feedback.requestError")}
        </p>
      ) : null}
    </form>
  );
}

/** The AI's explanation under a wrong answer (FR81). */
export function QuestionNote({ text }) {
  const t = useTranslations("StudentAI");
  return (
    <div className="mt-3 flex gap-2 rounded-xl border border-warm-200 bg-warm-50 px-3 py-2.5">
      <Lightbulb
        className="mt-0.5 h-4 w-4 shrink-0 text-warm-700"
        aria-hidden="true"
      />
      <p dir="auto" className="flex-1 text-sm leading-6 text-ink-soft">
        <span className="sr-only">{t("feedback.why")}: </span>
        {text}
      </p>
    </div>
  );
}
