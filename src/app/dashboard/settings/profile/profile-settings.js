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
import { ProfilePhoto } from "@/app/dashboard/settings/profile/profile-photo";

export function ProfileSettings({
  userId,
  name,
  email,
  phone,
  photoUrl = null,
  instructor = false,
}) {
  const t = useTranslations("Settings.profile");
  const ta = useTranslations("Academy");
  const [state, formAction, pending] = useActionState(updateProfileAction, {});
  const current = state?.values?.name ?? name;
  const contact = email || phone;

  return (
    <div className="space-y-6">
      <Section title={t("photoTitle")} body={t("photoBody")}>
        <ProfilePhoto userId={userId} name={current} photoUrl={photoUrl} />
      </Section>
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
        <Section
          title={t("title")}
          body={instructor ? t("body") : t("bodyStudent")}
        >
          <div>
            <div className="grid gap-5 sm:grid-cols-2">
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
    </div>
  );
}
