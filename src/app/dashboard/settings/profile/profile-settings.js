"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Award, Lock } from "lucide-react";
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
  // What the certificate preview shows; follows the name field as it is typed.
  const [typed, setTyped] = useState(null);
  const previewName = (typed ?? current).trim() || current;

  const form = (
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
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="pr-name"
              label={t("name")}
              hint={instructor ? null : t("nameHintStudent")}
              error={state?.fields?.name ? t("nameError") : null}
            >
              <input
                id="pr-name"
                name="name"
                required
                minLength={2}
                maxLength={80}
                defaultValue={current}
                onChange={(e) => setTyped(e.target.value)}
                disabled={pending}
                className={fieldInput}
              />
            </Field>
            <Field
              id="pr-contact"
              label={email ? t("email") : t("phone")}
              hint={t("contactHint")}
            >
              <div className="relative">
                <input
                  id="pr-contact"
                  dir="ltr"
                  value={contact}
                  readOnly
                  className={
                    fieldInput + " cursor-not-allowed pe-10 text-ink-soft"
                  }
                />
                <Lock
                  className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
              </div>
            </Field>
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

  if (instructor) return form;

  // Students: how the name reads on a certificate (76:2095). Certificates copy
  // the profile name when they are issued, so earned ones keep the old name.
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      {form}
      <aside aria-labelledby="cert-preview-title" className="space-y-3">
        <h2 id="cert-preview-title" className="font-display text-xl text-ink">
          {t("previewTitle")}
        </h2>
        <div className="rounded-2xl border-2 border-warm bg-paper-raised px-6 py-8 text-center">
          <Award className="mx-auto h-6 w-6 text-warm" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-gold-text">
            {t("previewCertificate")}
          </p>
          <p
            dir="auto"
            className="mt-2 font-display text-3xl break-words text-ink"
          >
            {previewName}
          </p>
        </div>
        <p className="text-sm text-ink-muted">{t("previewNote")}</p>
      </aside>
    </div>
  );
}
