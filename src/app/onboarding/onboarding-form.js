"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { saveNameAction } from "@/app/onboarding/actions";

export function OnboardingForm() {
  const t = useTranslations("Auth");
  const { locale } = useLocaleSwitcher();
  const isRtl = locale === "ar";

  // On success the Server Action redirects to /welcome, so there is nothing to
  // handle here — only errors come back as state.
  const [state, formAction, pending] = useActionState(saveNameAction, {});

  const errorText =
    state?.error === "invalid"
      ? t("onboarding.invalid")
      : state?.error
        ? t("errors." + state.error)
        : null;

  return (
    <form action={formAction} className="w-full max-w-sm" noValidate>
      <h1
        className={
          isRtl
            ? "font-kufi text-2xl font-medium text-ink"
            : "text-2xl font-semibold tracking-tight text-ink"
        }
      >
        {t("onboarding.title")}
      </h1>
      <p className="mt-2 text-sm text-ink-soft">{t("onboarding.subtitle")}</p>

      {errorText ? (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400"
        >
          {errorText}
        </div>
      ) : null}

      <label
        htmlFor="name"
        className="mb-1.5 mt-6 block text-[13px] font-medium text-ink"
      >
        {t("onboarding.nameLabel")}
      </label>
      <input
        id="name"
        name="name"
        required
        minLength={2}
        maxLength={80}
        autoComplete="name"
        disabled={pending}
        placeholder={t("onboarding.namePlaceholder")}
        className="h-12 w-full rounded-xl border border-border bg-paper px-4 text-start text-[15px] text-ink outline-none transition-colors placeholder:text-ink-soft/60 focus:border-primary/50 disabled:opacity-60"
      />

      <button
        type="submit"
        disabled={pending}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {pending ? t("onboarding.saving") : t("onboarding.save")}
      </button>
    </form>
  );
}
