"use client";

import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { LanguageMenu } from "@/components/home/header";

/**
 * Single-column auth shell: a slim top bar (logo + language switcher) over a
 * centered white card on a sunken page background.
 *
 * Used for the neutral /login door. The role-specific /join pages keep the
 * two-pane AuthSplitLayout, whose artwork tells the two doors apart.
 */
export function AuthCardLayout({ children }) {
  const tHome = useTranslations("Home");
  const { locale, setLocale } = useLocaleSwitcher();
  const isRtl = locale === "ar";

  return (
    <div className="flex min-h-screen w-full flex-col bg-paper-sunken">
      <header className="flex items-center justify-between px-5 py-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <Image src="/logo.png" alt="" width={32} height={32} className="h-8 w-8" />
          <span
            className={
              isRtl
                ? "font-kufi text-lg font-medium text-ink"
                : "text-base font-semibold tracking-tight text-ink"
            }
          >
            {tHome("brand")}
          </span>
        </Link>
        <LanguageMenu locale={locale} setLocale={setLocale} />
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-16 pt-6 sm:px-8">
        <div className="w-full max-w-[440px] rounded-2xl border border-border bg-paper-raised p-6 shadow-soft sm:p-10">
          {children}
        </div>
      </main>
    </div>
  );
}
