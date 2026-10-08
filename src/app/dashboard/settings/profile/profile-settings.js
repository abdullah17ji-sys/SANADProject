"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { updateProfileAction } from "@/app/dashboard/settings/actions";
import {
  ErrorAlert,
  Field,
  SaveBar,
  Section,
  fieldInput,
} from "@/components/settings/ui";

function initials(name) {
  const words = (name || "?").trim().split(/\s+/);
  return (
    words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)
  ).toUpperCase();
}

export function ProfileSettings({ name, email, phone }) {
  const t = useTranslations("Settings.profile");
  const ta = useTranslations("Academy");
  const [state, formAction, pending] = useActionState(updateProfileAction, {});
  const current = state?.values?.name ?? name;
  const contact = email || phone;

  return (
    <form
      key={
        state?.values
          ? JSON.stringify(state.values) + (state.savedAt ?? "")
          : "initial"
      }
      action={formAction}
      className="space-y-6"
      noValidate
    >
      {state?.error ? (
        <ErrorAlert>
          {state.fields?.name ? t("nameError") : ta("errors.unknown")}
        </ErrorAlert>
      ) : null}
      <Section title={t("title")} body={t("body")}>
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-warm-50 text-lg font-bold text-warm-800 ring-1 ring-warm-200/70">
            {initials(current)}
          </span>
          <div className="grid flex-1 gap-5 sm:grid-cols-2">
            <Field
              id="pr-name"
              label={t("name")}
              error={state?.fields?.name ? t("nameError") : null}
            >
              <input
                id="pr-name"
                name="name"
                required
                minLength={2}
                maxLength={80}
                defaultValue={current}
                disabled={pending}
                className={fieldInput}
              />
            </Field>
            <Field
              id="pr-contact"
              label={email ? t("email") : t("phone")}
              hint={t("contactHint")}
            >
              <input
                id="pr-contact"
                dir="ltr"
                value={contact}
                readOnly
                className={fieldInput + " cursor-not-allowed opacity-70"}
              />
            </Field>
          </div>
        </div>
      </Section>
      <SaveBar
        pending={pending}
        saved={Boolean(state?.savedAt)}
        label={t("save")}
        savingLabel={ta("form.saving")}
        savedLabel={ta("form.saved")}
      />
    </form>
  );
}
