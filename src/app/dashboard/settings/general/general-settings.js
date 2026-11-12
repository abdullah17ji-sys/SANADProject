"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Globe } from "lucide-react";
import { updateGeneralAction } from "@/app/dashboard/settings/actions";
import { useAcademyLinks } from "@/components/academy/site-root-provider";
import { ACADEMY_LIMITS } from "@/lib/academies/validation";
import { cx } from "@/components/courses/ui";
import { NoAcademy } from "@/components/settings/no-academy";
import {
  ErrorAlert,
  Field,
  SaveBar,
  Section,
  SwitchRow,
  fieldInput,
} from "@/components/settings/ui";

export function GeneralSettings({ academy, siteHost }) {
  const t = useTranslations("Settings.general");
  const ta = useTranslations("Academy");
  const [state, formAction, pending] = useActionState(updateGeneralAction, {});
  const { root } = useAcademyLinks();

  if (!academy) return <NoAcademy />;

  const v = state?.values
    ? { ...state.values, visible: state.values.visible === "on" }
    : {
        name: academy.name,
        description: academy.description,
        slug: academy.slug,
        tagline: academy.tagline,
        visible: academy.visible,
      };
  const f = state?.fields ?? {};
  const alertCode = state?.fields ? "invalid" : (state?.error ?? null);
  const slugError =
    f.slug === "taken"
      ? ta("fields.slugTaken")
      : f.slug
        ? ta("fields.slug")
        : null;
  const domain = root ? `.${root}` : "";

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
      {/* Not editable here: keep what the Academy page saved. */}
      <input
        type="hidden"
        name="primaryColor"
        value={academy.primaryColor ?? ""}
      />
      {academy.maintenance ? (
        <input type="hidden" name="maintenance" value="on" />
      ) : null}

      {alertCode ? (
        <ErrorAlert>
          {ta(
            `errors.${["invalid", "forbidden", "not_found"].includes(alertCode) ? alertCode : "unknown"}`,
          )}
        </ErrorAlert>
      ) : null}

      <Section title={t("infoTitle")} body={t("infoBody")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="s-name"
            label={ta("form.nameLabel")}
            error={f.name ? ta("fields.name") : null}
          >
            <input
              id="s-name"
              name="name"
              required
              minLength={ACADEMY_LIMITS.nameMin}
              maxLength={ACADEMY_LIMITS.nameMax}
              defaultValue={v.name}
              disabled={pending}
              className={fieldInput}
            />
          </Field>
          <Field id="s-slug" label={ta("form.slugLabel")} error={slugError}>
            <div className="flex items-center gap-2" dir="ltr">
              <input
                id="s-slug"
                name="slug"
                required
                maxLength={ACADEMY_LIMITS.slugMax}
                defaultValue={v.slug}
                disabled={pending}
                className={cx(fieldInput, "min-w-0 flex-1")}
              />
              {domain ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-paper-sunken px-3 py-1.5 font-mono text-[11px] text-ink-muted">
                  <Globe className="h-3 w-3" aria-hidden="true" />
                  {domain}
                </span>
              ) : null}
            </div>
          </Field>
        </div>
        <div className="mt-5 space-y-5">
          <Field
            id="s-tagline"
            label={t("tagline")}
            hint={t("taglineHint")}
            error={f.tagline ? t("taglineError") : null}
          >
            <input
              id="s-tagline"
              name="tagline"
              maxLength={120}
              defaultValue={v.tagline}
              placeholder={t("taglinePlaceholder")}
              disabled={pending}
              className={fieldInput}
            />
          </Field>
          <Field
            id="s-description"
            label={ta("form.descriptionLabel")}
            error={f.description ? ta("fields.description") : null}
          >
            <textarea
              id="s-description"
              name="description"
              rows={4}
              maxLength={ACADEMY_LIMITS.descriptionMax}
              defaultValue={v.description}
              placeholder={ta("form.descriptionPlaceholder")}
              disabled={pending}
              className={cx(
                fieldInput,
                "h-auto resize-y py-2.5 leading-relaxed",
              )}
            />
          </Field>
        </div>
      </Section>

      <Section title={t("visibilityTitle")} body={t("visibilityBody")}>
        <SwitchRow
          name="visible"
          title={ta("form.visibleTitle")}
          body={ta("form.visibleBody")}
          defaultChecked={v.visible}
          disabled={pending}
        />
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
