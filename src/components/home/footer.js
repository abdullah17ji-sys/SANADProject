"use client";

import { useTranslations } from "next-intl";

/**
 * One quiet line (Figma 55:219): the tagline. The frame's Terms, Privacy and
 * Contact links are left out until those pages exist.
 */
export function Footer() {
  const t = useTranslations("Home.footer");

  return (
    <footer className="border-t border-border bg-paper">
      <div className="mx-auto flex max-w-[1256px] flex-col gap-3 px-5 py-8 text-sm text-ink-soft sm:flex-row sm:items-center sm:gap-7 sm:px-9">
        <p className="flex-1">{t("tagline")}</p>
      </div>
    </footer>
  );
}
