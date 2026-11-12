"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Field,
  SaveBar,
  ErrorAlert,
  fieldInput,
} from "@/components/settings/ui";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/lib/auth/password-validation";

export function PasswordForm({ action, token, recovery = false }) {
  const t = useTranslations("Settings.security.password");
  const [state, formAction, pending] = useActionState(action, {});
  const [visible, setVisible] = useState(false);
  return (
    <form action={formAction} className="space-y-5">
      {token ? <input type="hidden" name="token_hash" value={token} /> : null}
      {state.error ? (
        <ErrorAlert>{t(`errors.${state.error}`)}</ErrorAlert>
      ) : null}
      {recovery && state.ok ? (
        <p role="status" className="text-sm text-success">
          {t("resetSuccess")}
        </p>
      ) : (
        <>
          <Field id="new-password" label={t("newPassword")} hint={t("hint")}>
            <input
              id="new-password"
              name="password"
              type={visible ? "text" : "password"}
              autoComplete="new-password"
              dir="ltr"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              disabled={pending}
              className={fieldInput}
            />
          </Field>
          <Field id="confirm-password" label={t("confirmPassword")}>
            <input
              id="confirm-password"
              name="confirmation"
              type={visible ? "text" : "password"}
              autoComplete="new-password"
              dir="ltr"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              disabled={pending}
              className={fieldInput}
            />
          </Field>
          <button
            type="button"
            aria-pressed={visible}
            onClick={() => setVisible((value) => !value)}
            className="text-sm font-medium text-primary"
          >
            {visible ? t("hide") : t("show")}
          </button>
          <SaveBar
            pending={pending}
            saved={Boolean(state.ok)}
            label={recovery ? t("reset") : t("update")}
            savingLabel={t("saving")}
            savedLabel={t("success")}
          />
        </>
      )}
    </form>
  );
}
