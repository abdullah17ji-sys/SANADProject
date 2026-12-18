"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { QuizText, quizPlainText } from "@/components/learning/quiz-text";
import { useLocale, useTranslations } from "next-intl";
import {
  AlarmClock,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  RotateCcw,
  Timer,
  X,
  XCircle,
} from "lucide-react";
import {
  startQuizAction,
  submitQuizAction,
} from "@/app/dashboard/explore/[courseId]/quizzes/actions";
import { AiFeedback, QuestionNote } from "@/components/learning/quiz-feedback";
import { cx, formatDate, input } from "@/components/courses/ui";
import { FormAlert } from "@/components/courses/form-alert";
import {
  BandBackLink,
  BandTitle,
  StudentBand,
} from "@/components/dashboard/student-band";
import { Button } from "@/components/ui/button";
import { StepBar } from "@/components/ui/progress";
import { SectionHead } from "@/components/ui/section-head";
import { Tag } from "@/components/ui/tag";

const STORAGE_PREFIX = "sanad:quiz-attempt:";
const KNOWN_ERRORS = [
  "not_enrolled",
  "not_found",
  "time_up",
  "already_submitted",
  "no_questions",
  "invalid",
  "unauthenticated",
];

/** "Back" returns to the course's Exams tab. */
function coursePath(quiz) {
  return `/dashboard/learning/${quiz.courseId}/quizzes`;
}
function quizPath(quiz) {
  return `/dashboard/explore/${quiz.courseId}/quizzes/${quiz.id}`;
}

/** Answers typed so far survive a refresh (per attempt, this browser only). */
function readSaved(attemptId) {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + attemptId);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}
function writeSaved(attemptId, answers) {
  try {
    window.localStorage.setItem(
      STORAGE_PREFIX + attemptId,
      JSON.stringify(answers),
    );
  } catch {
    // storage unavailable (private mode): answers just aren't kept on refresh
  }
}
function clearSaved(attemptId) {
  try {
    window.localStorage.removeItem(STORAGE_PREFIX + attemptId);
  } catch {
    // ignore
  }
}

const noopSubscribe = () => () => {};
/** false while rendering on the server and hydrating, true once in the browser. */
function useIsClient() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/**
 * One quiz (66:2 / 66:261): a green band with the quiz title, then the intro,
 * the questions or the result.
 */
export function StudentQuizView({ quiz, result }) {
  const t = useTranslations("StudentQuizzes");
  const taking = !result && quiz.openAttempt;

  return (
    <div className="w-full">
      <StudentBand>
        <BandBackLink href={coursePath(quiz)}>{t("back")}</BandBackLink>
        <BandTitle className="mt-2">{quiz.title}</BandTitle>
        <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-base text-on-green">
          <span className="inline-flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-warm" aria-hidden="true" />
            {t("questionCount", { count: quiz.questionCount })}
          </span>
          <span className="inline-flex items-center gap-2">
            <Clock className="h-5 w-5 text-warm" aria-hidden="true" />
            {quiz.durationMinutes
              ? t("minutes", { count: quiz.durationMinutes })
              : t("untimed")}
          </span>
        </p>
      </StudentBand>

      <div className="mx-auto w-full max-w-4xl p-4 sm:p-8">
        {result ? (
          <QuizResult quiz={quiz} result={result} />
        ) : taking ? (
          <QuizTaker
            key={quiz.openAttempt.id}
            quiz={quiz}
            attempt={quiz.openAttempt}
          />
        ) : (
          <QuizIntro quiz={quiz} />
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ intro */

function StartButton({ quiz, retake = false, className }) {
  const t = useTranslations("StudentQuizzes");
  const [state, formAction, pending] = useActionState(startQuizAction, {});
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="courseId" value={quiz.courseId} />
      <input type="hidden" name="quizId" value={quiz.id} />
      <FormAlert
        namespace="StudentQuizzes"
        known={KNOWN_ERRORS}
        error={state?.error}
      />
      <Button
        type="submit"
        kind={retake ? "outline" : "gold"}
        disabled={pending}
        className={className}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : retake ? (
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        ) : null}
        {pending ? t("starting") : retake ? t("retake") : t("start")}
      </Button>
    </form>
  );
}

function QuizIntro({ quiz }) {
  const t = useTranslations("StudentQuizzes");
  const locale = useLocale();
  const best = quiz.attempts.reduce(
    (max, a) => (a.score != null && a.score > max ? a.score : max),
    -1,
  );

  return (
    <div className="space-y-12">
      <section className="rounded-3xl border border-border bg-paper-raised p-6 sm:p-8">
        <p className="max-w-prose text-lg leading-relaxed text-ink">
          {quiz.durationMinutes
            ? t("introTimed", {
                minutes: t("minutes", { count: quiz.durationMinutes }),
              })
            : t("introUntimed")}
        </p>
        <div className="mt-6">
          <StartButton
            quiz={quiz}
            retake={quiz.attempts.length > 0}
            className="w-full sm:w-auto"
          />
        </div>
      </section>

      {quiz.attempts.length > 0 ? (
        <section className="space-y-4">
          <SectionHead
            title={t("pastAttempts")}
            meta={best >= 0 ? t("best", { score: best }) : null}
          />
          <ol className="divide-y divide-border">
            {quiz.attempts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-4 py-3">
                <span className="w-24 text-3xl font-light text-ink tabular-nums rtl:font-normal">
                  {a.score ?? 0}%
                </span>
                <span className="min-w-0 flex-1 text-base text-ink-soft">
                  {formatDate(a.submittedAt, locale)}
                </span>
                <Link
                  href={`${quizPath(quiz)}?attempt=${a.id}`}
                  className="inline-flex min-h-11 items-center gap-1.5 text-base font-bold text-primary underline-offset-4 hover:underline"
                >
                  {t("viewResult")}
                  <ArrowRight
                    className="h-4 w-4 rtl:-scale-x-100"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------- take a quiz */

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Which warning the timer is in (M9): null, "five" (5 minutes or less), "one"
 * (1 minute or less) or "end". It only changes at those points, so the live
 * region built on it speaks three times at most, never every second.
 */
export function timerStage(remaining) {
  if (remaining == null) return null;
  if (remaining <= 0) return "end";
  if (remaining <= 60_000) return "one";
  if (remaining <= 5 * 60_000) return "five";
  return null;
}

const STAGE_LOOK = {
  calm: "bg-paper-raised text-ink border-border-strong",
  five: "bg-warning text-warning-foreground border-transparent",
  one: "bg-danger text-danger-foreground border-transparent",
  end: "bg-danger text-danger-foreground border-transparent",
};
// The end is announced by the form's own "Time's up" status line.
const STAGE_MESSAGE = {
  five: "timeWarningFive",
  one: "timeWarningOne",
};

/**
 * The countdown pill. role="timer" is not live, so the seconds are never read
 * out; the polite region beside it only changes at 5 minutes, 1 minute and the
 * end. Almost up: a gold fill and an alarm icon, then red in the last minute.
 */
export function QuizTimer({ remaining }) {
  const t = useTranslations("StudentQuizzes");
  const stage = timerStage(remaining);
  const Icon = stage ? AlarmClock : Timer;
  return (
    <div className="shrink-0">
      <div
        role="timer"
        aria-label={t("timeLeft")}
        data-stage={stage ?? "calm"}
        className={cx(
          "inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-5 text-base font-bold tabular-nums",
          STAGE_LOOK[stage ?? "calm"],
        )}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
        <span dir="ltr">
          {remaining == null ? "--:--" : formatClock(remaining)}
        </span>
      </div>
      <p aria-live="polite" className="sr-only">
        {STAGE_MESSAGE[stage] ? t(STAGE_MESSAGE[stage]) : ""}
      </p>
    </div>
  );
}

/**
 * Jump-to circles (B3): the current question is a solid green circle (and
 * aria-current), answered ones get a check mark and say so in their name.
 */
export function QuestionJump({ questions, answers, index, onJump, disabled }) {
  const t = useTranslations("StudentQuizzes");
  return (
    <nav
      aria-label={t("questionsNav")}
      className="flex flex-wrap items-center gap-2"
    >
      {questions.map((q, i) => {
        const done = Boolean((answers[q.id] ?? "").trim());
        const current = i === index;
        return (
          <button
            key={q.id}
            type="button"
            onClick={() => onJump(i)}
            disabled={disabled}
            aria-current={current ? "step" : undefined}
            aria-label={
              done ? t("goToAnswered", { n: i + 1 }) : t("goTo", { n: i + 1 })
            }
            className={cx(
              "relative inline-flex h-11 w-11 items-center justify-center rounded-full border-2 text-base font-bold tabular-nums transition-colors",
              current
                ? "border-transparent bg-surface-green text-white"
                : done
                  ? "border-ink bg-paper-raised text-ink"
                  : "border-border-strong bg-transparent text-ink-soft hover:bg-paper-sunken",
            )}
          >
            {i + 1}
            {done ? (
              <Check
                className="absolute -end-1 -top-1 h-5 w-5 rounded-full bg-primary p-0.5 text-primary-foreground"
                aria-hidden="true"
              />
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

function QuizTaker({ quiz, attempt }) {
  const t = useTranslations("StudentQuizzes");
  const tq = useTranslations("Quizzes");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(submitQuizAction, {});
  // Answers typed before a refresh come back (browser only; the quiz body
  // below renders after hydration, so server and browser HTML match).
  const [answers, setAnswers] = useState(() =>
    typeof window === "undefined" ? {} : readSaved(attempt.id),
  );
  const isClient = useIsClient();
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [remaining, setRemaining] = useState(null);
  const [timeUp, setTimeUp] = useState(false);
  const formRef = useRef(null);
  const autoSubmitted = useRef(false);

  const questions = attempt.questions;
  const total = questions.length;
  const question = questions[index];
  const answeredCount = useMemo(
    () => questions.filter((q) => (answers[q.id] ?? "").trim()).length,
    [questions, answers],
  );
  const unanswered = total - answeredCount;

  // Countdown against the SERVER clock (the server decides when time is up).
  useEffect(() => {
    if (!attempt.deadline) return undefined;
    const offset = quiz.serverNow
      ? new Date(quiz.serverNow).getTime() - Date.now()
      : 0;
    const deadline = new Date(attempt.deadline).getTime();
    const tick = () => setRemaining(deadline - (Date.now() + offset));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [attempt.deadline, quiz.serverNow]);

  // At 00:00, send whatever is answered.
  useEffect(() => {
    if (remaining == null || remaining > 0 || autoSubmitted.current) return;
    autoSubmitted.current = true;
    setTimeUp(true);
    formRef.current?.requestSubmit();
  }, [remaining]);

  function setAnswer(questionId, value) {
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: value };
      writeSaved(attempt.id, next);
      return next;
    });
  }

  function onSubmit(event) {
    // Ask once when questions are still empty (never when the timer sent it;
    // the ref is already set then, the timeUp state may not be yet).
    if (unanswered > 0 && !confirming && !autoSubmitted.current) {
      event.preventDefault();
      setConfirming(true);
    }
  }

  if (!isClient) {
    return (
      <div className="flex justify-center rounded-3xl border border-border bg-paper-raised py-12">
        <Loader2
          className="h-6 w-6 animate-spin text-ink-muted"
          aria-hidden="true"
        />
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={onSubmit}
      className="space-y-8"
    >
      <input type="hidden" name="courseId" value={quiz.courseId} />
      <input type="hidden" name="quizId" value={quiz.id} />
      <input type="hidden" name="attemptId" value={attempt.id} />
      <input type="hidden" name="answers" value={JSON.stringify(answers)} />
      <input type="hidden" name="locale" value={locale} />

      {/* Progress (B3): "Question x of y" in text, one current marker. */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-base">
            <span className="font-bold text-ink">
              {t("questionOf", { n: index + 1, total })}
            </span>
            <span className="text-sm text-ink-soft">
              {t("answeredCount", { answered: answeredCount, total })}
            </span>
          </p>
          <StepBar
            total={total}
            done={questions
              .map((q, i) => ((answers[q.id] ?? "").trim() ? i : -1))
              .filter((i) => i >= 0)}
            current={index}
            label={t("questionOf", { n: index + 1, total })}
            className="mt-3"
          />
        </div>
        {attempt.deadline ? <QuizTimer remaining={remaining} /> : null}
      </div>

      {timeUp ? (
        <p
          role="status"
          className="rounded-2xl bg-warning px-5 py-4 text-base font-bold text-warning-foreground"
        >
          {t("timeUpSubmitting")}
        </p>
      ) : null}

      <FormAlert
        namespace="StudentQuizzes"
        known={KNOWN_ERRORS}
        error={state?.error}
      />
      {state?.error === "time_up" || state?.error === "already_submitted" ? (
        <Button kind="outline" href={quizPath(quiz)}>
          {t("backToQuiz")}
        </Button>
      ) : null}

      <section aria-labelledby="current-question" key={question.id}>
        <Tag tone="gold">{tq(`types.${question.type}`)}</Tag>
        <QuizText
          text={question.text}
          className="mt-3 font-display text-2xl leading-snug break-words text-ink sm:text-3xl"
          id="current-question"
          role="heading"
          aria-level={2}
        />

        {question.type === "mcq" ? (
          <fieldset className="mt-6 space-y-3" disabled={pending}>
            <legend className="sr-only">{quizPlainText(question.text)}</legend>
            {question.options.map((option, i) => {
              const checked = answers[question.id] === option;
              return (
                <label
                  key={`${question.id}-${i}`}
                  className={cx(
                    "flex min-h-14 cursor-pointer items-center gap-4 rounded-2xl border-2 px-5 py-3 text-lg transition-colors",
                    checked
                      ? "border-ink bg-warm-50 font-bold text-ink"
                      : "border-border-strong text-ink hover:bg-paper-sunken",
                  )}
                >
                  <input
                    type="radio"
                    name={`q-${question.id}`}
                    value={option}
                    checked={checked}
                    onChange={() => setAnswer(question.id, option)}
                    className="h-5 w-5 shrink-0 accent-primary"
                  />
                  <QuizText
                    as="span"
                    text={option}
                    className="min-w-0 flex-1 break-words"
                  />
                  {checked ? (
                    <Check
                      className="h-5 w-5 shrink-0 text-ink"
                      aria-hidden="true"
                    />
                  ) : null}
                </label>
              );
            })}
          </fieldset>
        ) : (
          <div className="mt-6">
            <label htmlFor={`a-${question.id}`} className="sr-only">
              {t("answerPlaceholder")}
            </label>
            <textarea
              id={`a-${question.id}`}
              dir="auto"
              rows={3}
              maxLength={500}
              disabled={pending}
              value={answers[question.id] ?? ""}
              onChange={(e) => setAnswer(question.id, e.target.value)}
              placeholder={t("answerPlaceholder")}
              className={cx(input, "py-3 text-lg")}
            />
          </div>
        )}
      </section>

      {confirming && !timeUp ? (
        <div
          role="alertdialog"
          aria-labelledby="confirm-submit"
          className="space-y-4 rounded-2xl border-2 border-warm bg-warm-50 p-5"
        >
          <p id="confirm-submit" className="text-base font-bold text-ink">
            {t("unansweredWarning", { count: unanswered })}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" kind="gold" disabled={pending} autoFocus>
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {t("confirmSubmit")}
            </Button>
            <Button
              kind="outline"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              {t("keepAnswering")}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            kind="outline"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0 || pending}
          >
            <ArrowLeft
              className="h-4 w-4 rtl:-scale-x-100"
              aria-hidden="true"
            />
            {t("prev")}
          </Button>
          <Button
            kind="outline"
            onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
            disabled={index === total - 1 || pending}
          >
            {t("next")}
            <ArrowRight
              className="h-4 w-4 rtl:-scale-x-100"
              aria-hidden="true"
            />
          </Button>
        </div>
        {!confirming || timeUp ? (
          <Button
            type="submit"
            kind="gold"
            disabled={pending}
            className={index === total - 1 ? "" : "max-sm:w-full"}
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {pending ? t("submitting") : t("submit")}
          </Button>
        ) : null}
      </div>

      <div className="border-t border-border pt-6">
        <QuestionJump
          questions={questions}
          answers={answers}
          index={index}
          onJump={setIndex}
          disabled={pending}
        />
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ result */

function QuizResult({ quiz, result }) {
  const t = useTranslations("StudentQuizzes");
  const tq = useTranslations("Quizzes");
  const locale = useLocale();
  const hasShortAnswers = result.items.some((i) => i.type === "short_answer");

  // The attempt is graded: drop the answers kept for refreshes.
  useEffect(() => {
    clearSaved(result.id);
  }, [result.id]);

  return (
    <div className="space-y-12">
      <section
        aria-labelledby="result-title"
        className="flex flex-col gap-6 rounded-3xl bg-primary-soft p-6 sm:flex-row sm:items-center sm:p-8"
      >
        <div className="shrink-0 text-center sm:border-e sm:border-border-strong sm:pe-8">
          <p className="text-6xl font-light text-primary tabular-nums sm:text-8xl rtl:font-normal">
            {result.score ?? 0}%
          </p>
          <p className="mt-1 text-sm font-bold text-ink">
            {t("scoreSummary", {
              correct: result.correctCount,
              total: result.total,
            })}
          </p>
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="result-title" className="font-display text-3xl text-ink">
            {t("resultTitle")}
          </h2>
          <p className="mt-1 text-base text-ink-soft">
            {t("submittedOn", { date: formatDate(result.submittedAt, locale) })}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <StartButton quiz={quiz} retake />
            <Button kind="outline" href={coursePath(quiz)}>
              {t("back")}
            </Button>
          </div>
        </div>
      </section>

      <AiFeedback quiz={quiz} result={result} />

      <section className="space-y-2">
        <SectionHead
          title={t("answersTitle")}
          meta={t("scoreSummary", {
            correct: result.correctCount,
            total: result.total,
          })}
        />
        <ol className="divide-y divide-border">
          {result.items.map((item, i) => (
            <li
              key={item.questionId ?? i}
              className={cx(
                "flex gap-4 px-2 py-5 sm:gap-5",
                !item.isCorrect && "rounded-2xl bg-warm-50 px-4",
              )}
            >
              <span className="w-8 shrink-0 text-3xl leading-none font-light text-ink-muted tabular-nums rtl:font-normal">
                {i + 1}
              </span>
              {item.isCorrect ? (
                <CheckCircle2
                  className="h-7 w-7 shrink-0 text-primary"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="h-7 w-7 shrink-0 text-danger"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag tone={item.isCorrect ? "green" : "danger"}>
                    {item.isCorrect ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <X className="h-4 w-4" aria-hidden="true" />
                    )}
                    {item.isCorrect ? t("correct") : t("incorrect")}
                  </Tag>
                  <span className="text-sm text-ink-muted">
                    {tq(`types.${item.type}`)}
                  </span>
                </div>
                <QuizText
                  text={item.text}
                  className="mt-2 text-lg font-bold break-words text-ink"
                />
                <dl className="mt-2 space-y-1 text-base">
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-sm text-ink-muted">
                      {t("yourAnswer")}
                    </dt>
                    <dd
                      dir="auto"
                      className={cx(
                        "min-w-0 break-words",
                        item.answer
                          ? item.isCorrect
                            ? "text-ink"
                            : "font-bold text-ink"
                          : "text-ink-muted italic",
                      )}
                    >
                      {item.answer ? (
                        <QuizText as="span" text={item.answer} />
                      ) : (
                        t("noAnswer")
                      )}
                    </dd>
                  </div>
                  {!item.isCorrect ? (
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-sm text-ink-muted">
                        {t("correctAnswer")}
                      </dt>
                      <dd
                        dir="auto"
                        className="min-w-0 font-bold break-words text-primary"
                      >
                        <QuizText as="span" text={item.correctAnswer} />
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {!item.isCorrect &&
                result.feedback?.notes?.[item.questionId] ? (
                  <QuestionNote text={result.feedback.notes[item.questionId]} />
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {hasShortAnswers ? (
        <p className="text-sm text-ink-muted">{t("shortAnswerNote")}</p>
      ) : null}
    </div>
  );
}
