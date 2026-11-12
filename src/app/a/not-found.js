"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { SearchX } from "lucide-react";
import { Header } from "@/components/home/header";
import { Footer } from "@/components/home/footer";
import { btnPrimary } from "@/components/courses/ui";

/** Shown for an unknown slug and for a hidden academy (so hidden ones can't be told apart). */
export default function AcademyNotFound() {
  const t = useTranslations("Academy.public");
  return (
    <div className="flex flex-1 flex-col bg-paper">
      <Header />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-ink">
          {t("notFoundTitle")}
        </h1>
        <p className="mt-2 text-sm text-ink-soft">{t("notFoundBody")}</p>
        <Link href="/" className={`${btnPrimary} mt-6`}>
          {t("home")}
        </Link>
      </main>
      <Footer />
    </div>
  );
}
