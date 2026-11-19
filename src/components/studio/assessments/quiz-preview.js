"use client";

import { QuizText } from "@/components/learning/quiz-text";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Award, CheckCircle2, Lightbulb, RotateCcw, Send, XCircle } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { scoreQuiz } from "@/lib/studio/assessments/quiz-utils";
import { DifficultyBadge, ProgressBar, ghostBtn, primaryBtn } from "@/components/studio/assessments/parts";

/**
 * "Preview as student": take the quiz exactly as a learner would, then see the score, pass/fail
 * against the passing score, and each question's explanation. Nothing is saved.
 * @param {{ quiz: { title: string, questions: object[], passingScore: number } }} props
 */
export function QuizPreview({ quiz }) {
  const t = useTranslations("Studio.assessments.preview");
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const questions = quiz.questions ?? [];
  const answered = questions.filter((q) => Number.isInteger(answers[q.id])).length;
  const score = useMemo(() => (submitted ? scoreQuiz(quiz, answers) : null), [submitted, quiz, answers]);
  const resultOf = (id) => score?.results.find((r) => r.id === id);

  const retake = () => {
    setAnswers({});
    setSubmitted(false);
    setAttempt((n) => n + 1);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-border bg-paper px-5 py-4">
        <h3 className="font-display text-xl leading-tight text-ink">{quiz.title}</h3>
        <p className="mt-1 text-sm text-ink-muted">
          {t("intro", { count: questions.length, score: quiz.passingScore ?? 70 })}
        </p>
      </div>

      {score ? (
        <div
          role="status"
          className={cx(
            "flex flex-wrap items-center gap-4 rounded-3xl border px-5 py-4",
            score.passed ? "border-success/40 bg-success/10" : "border-danger/30 bg-danger/5",
          )}
        >
          <span
            className={cx(
              "flex h-14 w-14 shrink-0 items-center justify-center rounded-full",
              score.passed ? "bg-success text-paper" : "bg-danger/15 text-danger",
            )}
          >
            {score.passed ? <Award className="h-7 w-7" aria-hidden="true" /> : <XCircle className="h-7 w-7" aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-3xl leading-none text-ink tabular-nums">{t("percent", { value: score.percent })}</p>
            <p className="mt-1 text-sm text-ink-soft">
              {score.passed ? t("passed") : t("notPassed")} · {t("correctCount", { correct: score.correct, total: score.total })}
            </p>
          </div>
          <button type="button" className={ghostBtn} onClick={retake}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t("retake")}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
            <span>{t("answered", { answered, total: questions.length })}</span>
          </div>
          <ProgressBar value={questions.length ? answered / questions.length : 0} label={t("progressLabel")} />
        </div>
      )}

      <ol className="space-y-4">
        {questions.map((q, i) => {
          const result = resultOf(q.id);
          const name = `preview-${attempt}-${q.id}`;
          return (
            <li key={q.id} className="rounded-3xl border border-border bg-paper-raised px-5 py-4">
              <fieldset disabled={submitted}>
                <legend className="flex w-full items-start gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-paper-sunken text-xs font-semibold text-ink-soft">
                    {i + 1}
                  </span>
                  <QuizText as="span" text={q.prompt} className="min-w-0 flex-1 text-[15px] font-medium leading-relaxed text-ink" />
                  {submitted ? <DifficultyBadge difficulty={q.difficulty} /> : null}
                </legend>
                <div className={cx("mt-3 grid gap-2 ps-10", q.type === "true_false" && "sm:grid-cols-2")}>
                  {q.options.map((option, oi) => {
                    const chosen = answers[q.id] === oi;
                    const isAnswer = q.answerIndex === oi;
                    return (
                      <label
                        key={oi}
                        className={cx(
                          "flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-sm transition-colors",
                          !submitted && (chosen ? "border-ink bg-paper-sunken text-ink" : "border-border text-ink-soft hover:bg-paper-sunken"),
                          submitted && isAnswer && "border-success/60 bg-success/10 text-ink",
                          submitted && chosen && !isAnswer && "border-danger/50 bg-danger/5 text-ink",
                          submitted && !chosen && !isAnswer && "border-border text-ink-muted",
                          submitted && "cursor-default",
                        )}
                      >
                        <input
                          type="radio"
                          name={name}
                          className="mt-0.5 accent-current"
                          checked={chosen}
                          onChange={() => setAnswers((a) => ({ ...a, [q.id]: oi }))}
                        />
                        <QuizText as="span" text={option} className="min-w-0 flex-1" />
                        {submitted && isAnswer ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label={t("correctAnswer")} /> : null}
                        {submitted && chosen && !isAnswer ? <XCircle className="h-4 w-4 shrink-0 text-danger" aria-label={t("yourAnswer")} /> : null}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              {result ? (
                <div className="mt-3 ms-10 space-y-2">
                  <p className={cx("text-sm font-semibold", result.correct ? "text-success" : "text-danger")}>
                    {result.chosen == null ? t("unanswered") : result.correct ? t("correct") : t("incorrect")}
                  </p>
                  <div className="flex items-start gap-2 rounded-2xl bg-warm-50 px-4 py-3 text-sm leading-relaxed text-warm-800">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <QuizText text={q.explanation} className="min-w-0 flex-1" />
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {!submitted ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {answered < questions.length ? (
            <span className="text-sm text-ink-muted">{t("unansweredLeft", { count: questions.length - answered })}</span>
          ) : null}
          <button type="button" className={primaryBtn} disabled={!questions.length} onClick={() => setSubmitted(true)}>
            <Send className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
            {t("submit")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
