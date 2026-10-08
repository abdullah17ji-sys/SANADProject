"use client";

import { useTranslations } from "next-intl";
import { Shield } from "lucide-react";
import { Section } from "@/components/settings/ui";

export function TeamSettings({ name, contact }) {
  const t = useTranslations("Settings.team");

  return (
    <Section title={t("membersTitle")} body={t("membersBody")}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warm-50 text-xs font-bold text-warm-800 ring-1 ring-warm-200/70">
          {(name || "?").trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {name || t("owner")}
          </p>
          <p className="truncate text-xs text-ink-muted" dir="ltr">
            {contact}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-paper">
          <Shield className="h-3 w-3" aria-hidden="true" />
          {t("owner")}
        </span>
      </div>
    </Section>
  );
}
