"use client";

import { useTranslations } from "next-intl";
import { Shield } from "lucide-react";
import { Section } from "@/components/settings/ui";
import { Tag } from "@/components/ui/tag";

export function TeamSettings({ name, contact }) {
  const t = useTranslations("Settings.team");

  return (
    <Section title={t("membersTitle")} body={t("membersBody")}>
      <div className="flex items-center gap-4 border-t border-border pt-4">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warm-50 text-base font-bold text-gold-text"
        >
          {(name || "?").trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-base font-bold text-ink">
            {name || t("owner")}
          </p>
          <p className="truncate text-sm text-ink-muted" dir="ltr">
            {contact}
          </p>
        </div>
        <Tag tone="green">
          <Shield className="h-4 w-4" aria-hidden="true" />
          {t("owner")}
        </Tag>
      </div>
    </Section>
  );
}
