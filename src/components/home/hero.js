"use client";

import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";

export function Hero() {
  const t = useTranslations("Home");

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-16 text-center">
      <div className="flex flex-col items-center gap-4">
        <Image src="/logo.png" alt={t("brand")} width={96} height={96} priority />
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
