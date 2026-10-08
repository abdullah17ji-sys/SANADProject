"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { updateContactAction } from "@/app/dashboard/settings/actions";
import { NoAcademy } from "@/components/settings/no-academy";
import {
  ErrorAlert,
  Field,
  SaveBar,
  Section,
  fieldInput,
} from "@/components/settings/ui";

const URL_FIELDS = [
  "supportUrl",
  "socialTwitter",
  "socialLinkedin",
  "socialInstagram",
  "socialYoutube",
];

export function ContactSettings({ academy }) {
  const t = useTranslations("Settings.contact");
  const ta = useTranslations("Academy");
  const [state, formAction, pending] = useActionState(updateContactAction, {});

  if (!academy) return <NoAcademy />;

  const v = state?.values ?? academy;
  const f = state?.fields ?? {};
  const alertCode = state?.fields ? "invalid" : (state?.error ?? null);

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
      <input type="hidden" name="academyId" value={academy.id} />
      {alertCode ? (
        <ErrorAlert>
          {ta(
            `errors.${["invalid", "forbidden", "not_found"].includes(alertCode) ? alertCode : "unknown"}`,
          )}
        </ErrorAlert>
      ) : null}

      <Section title={t("contactTitle")} body={t("contactBody")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="c-email"
            label={t("email")}
            error={f.contactEmail ? t("emailError") : null}
          >
            <input
              id="c-email"
              name="contactEmail"
              type="email"
              dir="ltr"
              defaultValue={v.contactEmail}
              placeholder="hello@example.com"
              disabled={pending}
              className={fieldInput}
            />
          </Field>
          <Field
            id="c-phone"
            label={t("phone")}
            error={f.contactPhone ? t("phoneError") : null}
          >
            <input
              id="c-phone"
              name="contactPhone"
              type="tel"
              dir="ltr"
              maxLength={30}
              defaultValue={v.contactPhone}
              placeholder="+966 5X XXX XXXX"
              disabled={pending}
              className={fieldInput}
            />
          </Field>
        </div>
      </Section>

      <Section title={t("linksTitle")} body={t("linksBody")}>
        <div className="grid gap-5 sm:grid-cols-2">
          {URL_FIELDS.map((name) => (
            <Field
              key={name}
              id={`c-${name}`}
              label={t(`fields.${name}`)}
              error={f[name] ? t("urlError") : null}
            >
              <input
                id={`c-${name}`}
                name={name}
                type="url"
                dir="ltr"
                defaultValue={v[name]}
                placeholder="https://"
                disabled={pending}
                className={fieldInput}
              />
            </Field>
          ))}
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
