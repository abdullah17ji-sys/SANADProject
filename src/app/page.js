"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";

export default function Home() {
  const t = useTranslations("Home");
  const { locale, setLocale } = useLocaleSwitcher();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 bg-zinc-50 px-6 py-16 text-center dark:bg-black">
      <button
        type="button"
        onClick={() => setLocale(locale === "en" ? "ar" : "en")}
        className="self-end rounded-full border border-black/[.08] px-4 py-2 text-sm font-medium transition-colors hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a]"
      >
        {t("toggle")}
      </button>

      <div className="flex flex-col items-center gap-4">
        <h1 className="text-4xl font-semibold tracking-tight text-black dark:text-zinc-50">
          {t("brand")}
        </h1>
        <p className="max-w-md text-lg text-zinc-600 dark:text-zinc-400">
          {t("tagline")}
        </p>
      </div>

      <div className="flex gap-4">
        <Link
          href="/login"
          className="flex h-12 items-center justify-center rounded-full bg-foreground px-6 text-background transition-colors hover:bg-[#383838] dark:hover:bg-[#ccc]"
        >
          {t("login")}
        </Link>
        <Link
          href="/register"
          className="flex h-12 items-center justify-center rounded-full border border-black/[.08] px-6 transition-colors hover:border-transparent hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a]"
        >
          {t("register")}
        </Link>
      </div>
    </div>
  );
}
