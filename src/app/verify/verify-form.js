"use client";

import { useTranslations } from "next-intl";
import { BadgeCheck, Search } from "lucide-react";
import { btnPrimary, card, cx, input } from "@/components/courses/ui";

export function VerifyForm({ initial, invalid }) {
  const t = useTranslations("CertificateView");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center p-6">
      <section className={card}>
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
          <BadgeCheck className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-ink">
          {t("verifyTitle")}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">{t("verifyBody")}</p>
        <form method="get" action="/verify" className="mt-5 space-y-3">
          <label htmlFor="code" className="sr-only">
            {t("codeLabel")}
          </label>
          <input
            id="code"
            name="code"
            dir="ltr"
            defaultValue={initial}
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. mAObgSC85EuT"
            aria-invalid={invalid ? true : undefined}
            className={cx(input, "h-11 font-mono")}
          />
          {invalid ? (
            <p role="alert" className="text-[13px] text-danger">
              {t("codeInvalid")}
            </p>
          ) : null}
          <button type="submit" className={cx(btnPrimary, "w-full")}>
            <Search className="h-4 w-4" aria-hidden="true" />
            {t("verify")}
          </button>
        </form>
      </section>
    </main>
  );
}
