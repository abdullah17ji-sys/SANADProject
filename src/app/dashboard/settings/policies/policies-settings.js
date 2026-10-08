"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { updatePoliciesAction } from "@/app/dashboard/settings/actions";
import { POLICY_MAX } from "@/lib/academies/validation";
import { cx } from "@/components/courses/ui";
import { NoAcademy } from "@/components/settings/no-academy";
import {
  ErrorAlert,
  Field,
  SaveBar,
  Section,
  fieldInput,
} from "@/components/settings/ui";

const POLICIES = [
  { name: "privacyPolicy", key: "privacy" },
  { name: "termsOfService", key: "terms" },
];

export function PoliciesSettings({ academy }) {
  const t = useTranslations("Settings.policies");
  const ta = useTranslations("Academy");
  const [state, formAction, pending] = useActionState(updatePoliciesAction, {});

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

      {POLICIES.map(({ name, key }) => (
        <Section key={name} title={t(`${key}.title`)} body={t(`${key}.body`)}>
          <Field
            id={`p-${name}`}
            label={t(`${key}.title`)}
            hint={t("hint", { max: POLICY_MAX })}
            error={f[name] ? t("tooLong", { max: POLICY_MAX }) : null}
          >
            <textarea
              id={`p-${name}`}
              name={name}
              rows={10}
              maxLength={POLICY_MAX}
              defaultValue={v[name]}
              placeholder={t(`${key}.placeholder`)}
              disabled={pending}
              className={cx(
                fieldInput,
                "h-auto resize-y py-2.5 leading-relaxed",
              )}
            />
          </Field>
        </Section>
      ))}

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
