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
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  RotateCcw,
  Timer,
  XCircle,
} from "lucide-react";
import {
  startQuizAction,
  submitQuizAction,
} from "@/app/dashboard/explore/[courseId]/quizzes/actions";
import { ProgressBar } from "@/components/courses/progress-bar";
import { AiFeedback, QuestionNote } from "@/components/learning/quiz-feedback";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  formatDate,
  input,
} from "@/components/courses/ui";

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

function ErrorAlert({ error }) {
  const t = useTranslations("StudentQuizzes");
  if (!error) return null;
  return (
    <p
      role="alert"
      className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {t("errors." + (KNOWN_ERRORS.includes(error) ? error : "unknown"))}
    </p>
  );
}

export function StudentQuizView({ quiz, result }) {
  const t = useTranslations("StudentQuizzes");
  const taking = !result && quiz.openAttempt;

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
      <Link
        href={coursePath(quiz)}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("back")}
      </Link>

      <header className="mt-4">
        <h1 className="text-2xl font-semibold tracking-tight break-words text-ink">
          {quiz.title}
        </h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {t("questionCount", { count: quiz.questionCount })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {quiz.durationMinutes
              ? t("minutes", { count: quiz.durationMinutes })
              : t("untimed")}
          </span>
        </p>
      </header>

      <div className="mt-6">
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
      <ErrorAlert error={state?.error} />
      <button
        type="submit"
        disabled={pending}
        className={cx(retake ? btnSecondary : btnPrimary, className)}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : retake ? (
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        ) : null}
        {pending ? t("starting") : retake ? t("retake") : t("start")}
      </button>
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
    <div className="space-y-6">
      <section className={card}>
        <p className="text-[15px] leading-relaxed text-ink-soft">
          {quiz.durationMinutes
            ? t("introTimed", {
                minutes: t("minutes", { count: quiz.durationMinutes }),
              })
            : t("introUntimed")}
        </p>
        <div className="mt-5">
          <StartButton
            quiz={quiz}
            retake={quiz.attempts.length > 0}
            className="w-full sm:w-auto"
          />
        </div>
      </section>

      {quiz.attempts.length > 0 ? (
        <section aria-labelledby="past-attempts" className={card}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="past-attempts" className="text-base font-semibold text-ink">
              {t("pastAttempts")}
            </h2>
            {best >= 0 ? (
              <span className="text-[13px] text-ink-soft">
                {t("best", { score: best })}
              </span>
            ) : null}
          </div>
          <ol className="mt-4 divide-y divide-border rounded-xl border border-border">
            {quiz.attempts.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-3 px-3 py-2.5"
              >
                <span className="w-12 text-sm font-semibold text-ink tabular-nums">
                  {a.score ?? 0}%
                </span>
                <span className="min-w-0 flex-1 text-[13px] text-ink-muted">
                  {formatDate(a.submittedAt, locale)}
                </span>
                <Link
                  href={`${quizPath(quiz)}?attempt=${a.id}`}
                  className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-medium text-primary hover:bg-primary-soft"
                >
                  {t("viewResult")}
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

  const lowTime = remaining != null && remaining <= 60_000;

  if (!isClient) {
    return (
      <div className={cx(card, "flex justify-center py-12")}>
        <Loader2
          className="h-5 w-5 animate-spin text-ink-faint"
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
      className="space-y-4"
    >
      <input type="hidden" name="courseId" value={quiz.courseId} />
      <input type="hidden" name="quizId" value={quiz.id} />
      <input type="hidden" name="attemptId" value={attempt.id} />
      <input type="hidden" name="answers" value={JSON.stringify(answers)} />
      <input type="hidden" name="locale" value={locale} />

      <div className={cx(card, "flex flex-wrap items-center gap-x-4 gap-y-3")}>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="font-medium text-ink">
              {t("questionOf", { n: index + 1, total })}
            </span>
            <span className="text-ink-muted">
              {t("answeredCount", { answered: answeredCount, total })}
            </span>
          </div>
          <ProgressBar
            percent={(answeredCount / Math.max(1, total)) * 100}
            label={t("answeredCount", { answered: answeredCount, total })}
            className="mt-2"
          />
        </div>
        {attempt.deadline ? (
          <div
            role="timer"
            aria-label={t("timeLeft")}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold tabular-nums",
              lowTime ? "bg-danger/10 text-danger" : "bg-paper-sunken text-ink",
            )}
          >
            <Timer className="h-4 w-4" aria-hidden="true" />
            <span dir="ltr">
              {remaining == null ? "--:--" : formatClock(remaining)}
            </span>
          </div>
        ) : null}
      </div>

      {timeUp ? (
        <p
          role="status"
          className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-ink"
        >
          {t("timeUpSubmitting")}
        </p>
      ) : null}

      <ErrorAlert error={state?.error} />
      {state?.error === "time_up" || state?.error === "already_submitted" ? (
        <Link href={quizPath(quiz)} className={btnSecondary}>
          {t("backToQuiz")}
        </Link>
      ) : null}

      <section
        aria-labelledby="current-question"
        className={card}
        key={question.id}
      >
        <p className="text-[12px] font-medium text-ink-muted">
          {tq(`types.${question.type}`)}
        </p>
        <QuizText
          text={question.text}
          className="mt-1 text-lg leading-relaxed font-semibold break-words text-ink"
          id="current-question"
          role="heading"
          aria-level={2}
        />

        {question.type === "mcq" ? (
          <fieldset className="mt-5 space-y-2.5" disabled={pending}>
            <legend className="sr-only">{quizPlainText(question.text)}</legend>
            {question.options.map((option, i) => {
              const checked = answers[question.id] === option;
              return (
                <label
                  key={`${question.id}-${i}`}
                  className={cx(
                    "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-[15px] transition-colors",
                    checked
                      ? "border-primary bg-primary-soft text-ink"
                      : "border-border text-ink hover:bg-paper-sunken",
                  )}
                >
                  <input
                    type="radio"
                    name={`q-${question.id}`}
                    value={option}
                    checked={checked}
                    onChange={() => setAnswer(question.id, option)}
                    className="h-4 w-4 shrink-0 accent-primary"
                  />
                  <QuizText
                    as="span"
                    text={option}
                    className="min-w-0 break-words"
                  />
                </label>
              );
            })}
          </fieldset>
        ) : (
          <div className="mt-5">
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
              className={cx(input, "py-3")}
            />
          </div>
        )}
      </section>

      <nav
        aria-label={t("questionsNav")}
        className="flex flex-wrap justify-center gap-1.5"
      >
        {questions.map((q, i) => {
          const done = Boolean((answers[q.id] ?? "").trim());
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-current={i === index ? "step" : undefined}
              aria-label={t("goTo", { n: i + 1 })}
              className={cx(
                "h-8 min-w-8 rounded-lg px-2 text-[12px] font-semibold tabular-nums transition-colors",
                i === index
                  ? "bg-primary text-primary-foreground"
                  : done
                    ? "bg-success/15 text-success"
                    : "bg-paper-sunken text-ink-soft hover:text-ink",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </nav>

      {confirming && !timeUp ? (
        <div
          role="alertdialog"
          aria-labelledby="confirm-submit"
          className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4"
        >
          <p id="confirm-submit" className="text-sm leading-relaxed text-ink">
            {t("unansweredWarning", { count: unanswered })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending}
              autoFocus
              className={btnPrimary}
            >
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {t("confirmSubmit")}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className={btnSecondary}
            >
              {t("keepAnswering")}
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0 || pending}
            className={btnSecondary}
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            {t("prev")}
          </button>
          <button
            type="button"
            onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
            disabled={index === total - 1 || pending}
            className={btnSecondary}
          >
            {t("next")}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
        {!confirming || timeUp ? (
          <button
            type="submit"
            disabled={pending}
            className={cx(
              btnPrimary,
              index === total - 1 ? "" : "max-sm:w-full",
            )}
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {pending ? t("submitting") : t("submit")}
          </button>
        ) : null}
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
    <div className="space-y-6">
      <section className={card} aria-labelledby="result-title">
        <h2
          id="result-title"
          className="text-[13px] font-medium text-ink-muted"
        >
          {t("resultTitle")}
        </h2>
        <p className="mt-1 text-4xl font-semibold tracking-tight text-ink tabular-nums">
          {result.score ?? 0}%
        </p>
        <p className="mt-1 text-sm text-ink-soft">
          {t("scoreSummary", {
            correct: result.correctCount,
            total: result.total,
          })}
          {" · "}
          {t("submittedOn", { date: formatDate(result.submittedAt, locale) })}
        </p>
        <ProgressBar
          percent={result.score ?? 0}
          label={t("resultTitle")}
          className="mt-4"
        />
        <div className="mt-5 flex flex-wrap gap-2">
          <StartButton quiz={quiz} retake />
          <Link href={coursePath(quiz)} className={btnSecondary}>
            {t("back")}
          </Link>
        </div>
      </section>

      <AiFeedback quiz={quiz} result={result} />

      <ol className="space-y-3">
        {result.items.map((item, i) => (
          <li
            key={item.questionId ?? i}
            className={cx(
              card,
              "border-s-4",
              item.isCorrect ? "border-s-success" : "border-s-danger",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-[12px] font-medium text-ink-muted">
                {t("questionOf", { n: i + 1, total: result.total })}
                {" · "}
                {tq(`types.${item.type}`)}
              </p>
              <span
                className={cx(
                  "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold",
                  item.isCorrect
                    ? "bg-success/15 text-success"
                    : "bg-danger/10 text-danger",
                )}
              >
                {item.isCorrect ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {item.isCorrect ? t("correct") : t("incorrect")}
              </span>
            </div>
            <QuizText
              text={item.text}
              className="mt-2 text-[15px] font-semibold break-words text-ink"
            />
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div className="rounded-xl bg-paper-sunken px-3 py-2">
                <dt className="text-[12px] text-ink-muted">
                  {t("yourAnswer")}
                </dt>
                <dd
                  dir="auto"
                  className={cx(
                    "mt-0.5 break-words",
                    item.answer ? "text-ink" : "text-ink-faint italic",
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
                <div className="rounded-xl bg-success/10 px-3 py-2">
                  <dt className="text-[12px] text-ink-muted">
                    {t("correctAnswer")}
                  </dt>
                  <dd dir="auto" className="mt-0.5 break-words text-ink">
                    <QuizText as="span" text={item.correctAnswer} />
                  </dd>
                </div>
              ) : null}
            </dl>
            {!item.isCorrect && result.feedback?.notes?.[item.questionId] ? (
              <QuestionNote text={result.feedback.notes[item.questionId]} />
            ) : null}
          </li>
        ))}
      </ol>

      {hasShortAnswers ? (
        <p className="text-[12px] text-ink-muted">{t("shortAnswerNote")}</p>
      ) : null}
    </div>
  );
}
