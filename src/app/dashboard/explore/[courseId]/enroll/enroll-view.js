"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { enrollAction } from "@/app/dashboard/explore/actions";
import { btnPrimary, btnSecondary, card, cx } from "@/components/courses/ui";
import { Price } from "@/components/courses/price";

const STEPS = ["review", "confirm", "done"];
const ERRORS = ["paid", "maintenance", "unavailable", "unauthenticated"];

/** Join a free course in three steps: review it, confirm (terms, if any), done. */
export function EnrollView({ course, blocked, enrolled }) {
  const t = useTranslations("Learning");
  const [state, formAction, pending] = useActionState(enrollAction, {});
  const [step, setStep] = useState("review");
  const current = enrolled || state?.ok ? "done" : step;

  // Move focus to each new step's heading so screen readers announce it.
  const heading = useRef(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [current]);

  return (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-8">
      <Link
        href={`/dashboard/explore/${course.id}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("enroll.backToCourse")}
      </Link>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">
        {t("enroll.title")}
      </h1>

      {blocked ? (
        <Blocked reason={blocked} />
      ) : (
        <>
          <Stepper current={current} />
          {current === "review" ? (
            <Review
              course={course}
              headingRef={heading}
              onNext={() => setStep("confirm")}
            />
          ) : current === "confirm" ? (
            <Confirm
              course={course}
              headingRef={heading}
              formAction={formAction}
              pending={pending}
              error={state?.error}
              onBack={() => setStep("review")}
            />
          ) : (
            <Done course={course} headingRef={heading} />
          )}
        </>
      )}
    </div>
  );
}

function Stepper({ current }) {
  const t = useTranslations("Learning.enroll");
  const at = STEPS.indexOf(current);
  return (
    <ol aria-label={t("stepsLabel")} className="mt-5 flex items-center gap-2">
      {STEPS.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? "step" : undefined}
          className="flex flex-1 items-center gap-2"
        >
          <span
            className={cx(
              "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums",
              i < at
                ? "bg-success text-success-foreground"
                : i === at
                  ? "bg-primary text-primary-foreground"
                  : "bg-paper-sunken text-ink-muted",
            )}
          >
            {i < at ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
          </span>
          <span
            className={cx(
              "text-[13px]",
              i === at ? "font-semibold text-ink" : "text-ink-soft",
            )}
          >
            {t(`steps.${s}`)}
            {i < at ? (
              <span className="sr-only"> ({t("completed")})</span>
            ) : null}
          </span>
          {i < STEPS.length - 1 ? (
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function StepHeading({ headingRef, children }) {
  return (
    <h2
      ref={headingRef}
      tabIndex={-1}
      className="text-base font-semibold text-ink outline-none"
    >
      {children}
    </h2>
  );
}

function Review({ course, headingRef, onNext }) {
  const t = useTranslations("Learning.enroll");
  const tc = useTranslations("Courses");
  const locale = useLocale();
  return (
    <section className={cx(card, "mt-5 space-y-5")}>
      <StepHeading headingRef={headingRef}>{t("reviewTitle")}</StepHeading>
      <div>
        {course.academy ? (
          <p className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            {course.academy.name}
            {course.category ? ` · ${course.category}` : ""}
          </p>
        ) : null}
        <p
          dir="auto"
          className="mt-1 text-lg font-semibold break-words text-ink"
        >
          {course.title}
        </p>
        {course.description ? (
          <p
            dir="auto"
            className="mt-2 line-clamp-4 text-[14px] leading-relaxed whitespace-pre-line text-ink-soft"
          >
            {course.description}
          </p>
        ) : null}
        <p className="mt-3 text-xl font-semibold text-ink">
          <Price
            price={course.price}
            locale={locale}
            freeLabel={tc("list.free")}
          />
        </p>
      </div>
      <div>
        <p className="text-[13px] font-medium text-ink">{t("included")}</p>
        <ul className="mt-2 space-y-1.5">
          {["materials", "quizzes", "certificate"].map((k) => (
            <li
              key={k}
              className="flex items-start gap-2 text-[14px] text-ink-soft"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-success"
                aria-hidden="true"
              />
              {t(`includes.${k}`)}
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        onClick={onNext}
        className={cx(btnPrimary, "w-full")}
      >
        {t("continue")}
      </button>
    </section>
  );
}

function Confirm({ course, headingRef, formAction, pending, error, onBack }) {
  const t = useTranslations("Learning");
  const terms = course.academy?.terms?.trim() ?? "";
  const [agreed, setAgreed] = useState(false);
  const canJoin = !terms || agreed;
  const termsTitleId = useId();
  const hintId = useId();

  // A failed join returns focus to the message, not to the top of the page.
  const errorRef = useRef(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  return (
    <form action={formAction} className={cx(card, "mt-5 space-y-4")}>
      <input type="hidden" name="courseId" value={course.id} />
      <StepHeading headingRef={headingRef}>
        {t("enroll.confirmTitle")}
      </StepHeading>
      <p className="text-[14px] leading-relaxed text-ink-soft">
        {t("enroll.confirmBody", { title: course.title })}
      </p>

      {terms ? (
        <div className="space-y-2">
          <p id={termsTitleId} className="text-[13px] font-medium text-ink">
            {t("enroll.termsTitle", { academy: course.academy.name })}
          </p>
          <div
            role="region"
            aria-labelledby={termsTitleId}
            tabIndex={0}
            dir="auto"
            className="max-h-48 overflow-y-auto rounded-xl border border-border bg-paper-sunken p-3 text-[13px] leading-relaxed whitespace-pre-line text-ink-soft"
          >
            {terms}
          </div>
          <label className="flex items-start gap-2 text-[14px] text-ink">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            />
            {t("enroll.agree")}
          </label>
          {!canJoin ? (
            <p id={hintId} className="text-[13px] text-ink-muted">
              {t("enroll.agreeHint")}
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="text-[13px] text-danger outline-none"
        >
          {error === "instructor"
            ? t("enroll.instructor")
            : t("errors." + (ERRORS.includes(error) ? error : "unknown"))}
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onBack}
          disabled={pending}
          className={cx(btnSecondary, "sm:flex-1")}
        >
          {t("enroll.back")}
        </button>
        <button
          type="submit"
          disabled={!canJoin || pending}
          aria-describedby={!canJoin ? hintId : undefined}
          className={cx(btnPrimary, "sm:flex-1")}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {pending ? t("course.enrolling") : t("course.enroll")}
        </button>
      </div>
    </form>
  );
}

function Done({ course, headingRef }) {
  const t = useTranslations("Learning.enroll");
  return (
    <section className={cx(card, "mt-5 space-y-4 text-center")}>
      <CheckCircle2
        className="mx-auto h-12 w-12 text-success"
        aria-hidden="true"
      />
      <StepHeading headingRef={headingRef}>{t("doneTitle")}</StepHeading>
      <p className="text-[14px] leading-relaxed text-ink-soft">
        {t("doneBody", { title: course.title })}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Link
          href={`/dashboard/learning/${course.id}`}
          className={cx(btnPrimary, "sm:flex-1")}
        >
          {t("start")}
        </Link>
        <Link
          href="/dashboard/explore"
          className={cx(btnSecondary, "sm:flex-1")}
        >
          {t("explore")}
        </Link>
      </div>
    </section>
  );
}

function Blocked({ reason }) {
  const t = useTranslations("Learning");
  const message =
    reason === "instructor"
      ? t("enroll.instructor")
      : reason === "paid"
        ? t("course.paidSoon")
        : reason === "maintenance"
          ? t("course.maintenance")
          : t("course.unavailable");
  return (
    <section className={cx(card, "mt-5 flex items-start gap-3")}>
      <ShieldAlert
        className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted"
        aria-hidden="true"
      />
      <div>
        <h2 className="text-base font-semibold text-ink">
          {t("enroll.blockedTitle")}
        </h2>
        <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">
          {message}
        </p>
      </div>
    </section>
  );
}
