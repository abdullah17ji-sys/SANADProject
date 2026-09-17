"use client";

import Link from "next/link";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { useLocaleSwitcher } from "@/components/locale-provider";

/**
 * `audience` is presentation only — it picks a greeting. It must never be used
 * to decide what the user is allowed to do.
 */
export function WelcomeCard({ audience, name }) {
  const t = useTranslations("Auth");
  const tHome = useTranslations("Home");
  const { locale } = useLocaleSwitcher();
  const isRtl = locale === "ar";
  const HomeArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-md text-center">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <Image src="/logo.png" alt="" width={40} height={40} className="h-10 w-10" />
          <span
            className={
              isRtl
                ? "font-kufi text-xl font-medium text-ink"
                : "text-lg font-semibold tracking-tight text-ink"
            }
          >
            {tHome("brand")}
          </span>
        </Link>

        <div className="mt-8 rounded-2xl border border-border bg-paper-raised p-8 shadow-soft">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft">
            <Sparkles className="h-6 w-6 text-primary" aria-hidden="true" />
          </span>

          <h1
            className={
              "mt-5 " +
              (isRtl
                ? "font-kufi text-2xl font-medium text-ink"
                : "text-2xl font-semibold tracking-tight text-ink")
            }
          >
            {t("welcome." + audience + ".greeting")}
          </h1>

          {name ? (
            <p className="mt-1.5 text-sm font-medium text-primary">{name}</p>
          ) : null}

          <p className="mt-4 text-[15px] leading-relaxed text-ink-soft">
            {t("welcome.building")}
          </p>

          <Link
            href="/"
            className="mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-paper transition-opacity hover:opacity-90"
          >
            {t("welcome.backHome")}
            <HomeArrow className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </main>
  );
}
