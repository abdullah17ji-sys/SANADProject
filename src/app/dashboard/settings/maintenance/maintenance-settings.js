"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { updateMaintenanceAction } from "@/app/dashboard/settings/actions";
import { NoAcademy } from "@/components/settings/no-academy";
import {
  ErrorAlert,
  SaveBar,
  Section,
  SwitchRow,
} from "@/components/settings/ui";

export function MaintenanceSettings({ academy }) {
  const t = useTranslations("Settings.maintenance");
  const ta = useTranslations("Academy");
  const [state, formAction, pending] = useActionState(
    updateMaintenanceAction,
    {},
  );

  if (!academy) return <NoAcademy />;

  const on = state?.values
    ? state.values.maintenance === "on"
    : academy.maintenance;

  return (
    <form
      key={
        state?.values
          ? JSON.stringify(state.values) + (state.savedAt ?? "")
          : "initial"
      }
      action={formAction}
      className="space-y-6"
    >
      <input type="hidden" name="academyId" value={academy.id} />
      {state?.error ? (
        <ErrorAlert>
          {ta(
            `errors.${["forbidden", "not_found"].includes(state.error) ? state.error : "unknown"}`,
          )}
        </ErrorAlert>
      ) : null}
      <Section title={t("title")} body={t("body")}>
        <SwitchRow
          name="maintenance"
          title={ta("form.maintenanceTitle")}
          body={ta("form.maintenanceBody")}
          defaultChecked={on}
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
