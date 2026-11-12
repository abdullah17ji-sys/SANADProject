"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Building2, EyeOff, Wrench, Loader2 } from "lucide-react";
import {
  createAcademyAction,
  makeAcademyVisibleAction,
} from "@/app/dashboard/courses/actions";
import { FormAlert } from "@/components/courses/form-alert";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  input,
  label,
} from "@/components/courses/ui";

/**
 * Minimal academy creation, shown only when the account owns no academy yet.
 * Owning an academy is what makes an account an instructor (no role flag).
 * Full academy setup (branding, slug, description) is the Academy page's job.
 */
export function CreateAcademyCard() {
  const t = useTranslations("Courses");
  const [state, formAction, pending] = useActionState(createAcademyAction, {});

  return (
    <form action={formAction} className={cx(card, "max-w-lg")} noValidate>
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        <Building2 className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-lg font-semibold text-ink">
        {t("academy.createTitle")}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
        {t("academy.createBody")}
      </p>

      {state?.error && !state?.fields ? (
        <div className="mt-4">
          <FormAlert error={state.error} />
        </div>
      ) : null}

      <label htmlFor="academy-name" className={cx(label, "mt-5")}>
        {t("academy.nameLabel")}
      </label>
      <input
        id="academy-name"
        name="name"
        required
        minLength={2}
        maxLength={80}
        placeholder={t("academy.namePlaceholder")}
        disabled={pending}
        aria-invalid={state?.fields?.name ? true : undefined}
        aria-describedby={
          state?.fields?.name ? "academy-name-error" : undefined
        }
        className={cx(input, "h-11")}
      />
      {state?.fields?.name ? (
        <p id="academy-name-error" className="mt-1.5 text-[13px] text-danger">
          {t("academy.nameInvalid")}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className={cx(btnPrimary, "mt-5")}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : null}
        {pending ? t("academy.creating") : t("academy.create")}
      </button>
    </form>
  );
}

/** Warnings that change what students can see: hidden academy, maintenance mode. */
export function AcademyNotices({ academy }) {
  const t = useTranslations("Courses");
  const [state, formAction, pending] = useActionState(
    makeAcademyVisibleAction,
    {},
  );

  return (
    <>
      {!academy.visible ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4">
          <EyeOff
            className="h-5 w-5 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">
              {t("academy.hiddenTitle")}
            </p>
            <p className="text-[13px] text-ink-soft">
              {t("academy.hiddenBody", { name: academy.name })}
            </p>
            {state?.error ? (
              <p className="mt-1 text-[13px] text-danger">
                {t("errors.unknown")}
              </p>
            ) : null}
          </div>
          <form action={formAction}>
            <input type="hidden" name="academyId" value={academy.id} />
            <button type="submit" disabled={pending} className={btnSecondary}>
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {t("academy.makeVisible")}
            </button>
          </form>
        </div>
      ) : null}

      {academy.maintenance ? (
        <div className="flex items-start gap-3 rounded-2xl border border-border bg-paper-sunken p-4">
          <Wrench
            className="mt-0.5 h-5 w-5 shrink-0 text-ink-soft"
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold text-ink">
              {t("academy.maintenanceTitle")}
            </p>
            <p className="text-[13px] text-ink-soft">
              {t("academy.maintenanceBody")}
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
