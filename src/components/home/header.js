"use client";

import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";

export function Header() {
  const t = useTranslations("Home");
  const { locale, setLocale } = useLocaleSwitcher();

  return (
    <header className="flex w-full justify-end px-6 pt-6">
      <button
        type="button"
        onClick={() => setLocale(locale === "en" ? "ar" : "en")}
        className="rounded-full border border-black/[.08] px-4 py-2 text-sm font-medium transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a]"
      >
        {t("toggle")}
      </button>
    </header>
  );
}
