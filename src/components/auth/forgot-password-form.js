"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { forgotPasswordAction } from "@/app/account-security-actions";
import { ErrorAlert, Field, fieldInput } from "@/components/settings/ui";
import { btnPrimary } from "@/components/courses/ui";

export function ForgotPasswordForm() {
  const t = useTranslations("Settings.security.password");
  const [state, action, pending] = useActionState(forgotPasswordAction, {});
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold text-ink">{t("forgot")}</h1>
      <p className="text-sm text-ink-muted">{t("recoveryBody")}</p>
      <form action={action} className="space-y-4">
        {state.error ? (
          <ErrorAlert>{t(`errors.${state.error}`)}</ErrorAlert>
        ) : null}
        {state.ok ? (
          <p role="status" className="text-sm text-ink">
            {t("sent")}
          </p>
        ) : null}
        <Field id="recovery-email" label={t("email")}>
          <input
            id="recovery-email"
            name="email"
            type="email"
            autoComplete="email"
            dir="ltr"
            required
            maxLength={254}
            disabled={pending}
            className={fieldInput}
          />
        </Field>
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? t("sending") : t("send")}
        </button>
      </form>
      <Link
        href="/login"
        className="inline-block text-sm font-medium text-primary"
      >
        {t("backToLogin")}
      </Link>
    </div>
  );
}
