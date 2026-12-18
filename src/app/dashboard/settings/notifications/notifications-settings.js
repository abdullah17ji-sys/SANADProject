"use client";

import { Fragment, useActionState } from "react";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { updateNotificationsAction } from "@/app/dashboard/settings/actions";
import {
  ErrorAlert,
  SaveBar,
  Section,
  SwitchRow,
} from "@/components/settings/ui";

// instructor: true = about running an academy, so students don't see it.
const GROUPS = [
  {
    key: "email",
    instructor: true,
    items: [
      ["newEnrollments", true],
      ["courseCompletions", true],
      ["studentQuestions", true],
      ["monthlyReport", false],
    ],
  },
  {
    key: "product",
    items: [
      ["productUpdates", false],
      ["teachingTips", true, { instructor: true }],
    ],
  },
];

export function NotificationsSettings({ prefs, instructor = false }) {
  const t = useTranslations("Settings.notifications");
  const ta = useTranslations("Academy");
  const [state, formAction, pending] = useActionState(
    updateNotificationsAction,
    {},
  );
  const current = state?.values ?? prefs;

  return (
    <form
      key={state?.savedAt ?? "initial"}
      action={formAction}
      className="space-y-6"
    >
      {state?.error ? <ErrorAlert>{ta("errors.unknown")}</ErrorAlert> : null}
      <p className="flex items-start gap-3 rounded-2xl bg-warm-50 px-4 py-3 text-sm font-semibold text-gold-text">
        <Bell className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {t("notice")}
      </p>
      {GROUPS.filter((g) => instructor || !g.instructor).map((group) => (
        <Section
          key={group.key}
          title={t(`${group.key}.title`)}
          body={t(`${group.key}.body`)}
        >
          <div className="divide-y divide-border border-t border-border">
            {group.items
              .filter(([, , o]) => instructor || !o?.instructor)
              .map(([name, fallback]) => (
                <Fragment key={name}>
                  <input type="hidden" name="preference" value={name} />
                  <SwitchRow
                    name={name}
                    title={t(`items.${name}.title`)}
                    body={t(`items.${name}.body`)}
                    defaultChecked={current[name] ?? fallback}
                    disabled={pending}
                  />
                </Fragment>
              ))}
          </div>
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
