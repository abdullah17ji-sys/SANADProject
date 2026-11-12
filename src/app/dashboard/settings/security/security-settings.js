"use client";

import { useLocale, useTranslations } from "next-intl";
import { KeyRound, Laptop, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { btnSecondary, formatDate } from "@/components/courses/ui";
import { Section } from "@/components/settings/ui";
import { PasswordForm } from "@/components/auth/password-form";
import { changePasswordAction } from "@/app/account-security-actions";
import Link from "next/link";

export function SecuritySettings({
  contact,
  lastSignIn,
  providers,
  passwordCapability,
}) {
  const t = useTranslations("Settings.security");
  const locale = useLocale();
  const { signOut } = useAuth();

  return (
    <div className="space-y-6">
      <Section title={t("signInTitle")} body={t("signInBody")}>
        <dl className="space-y-4 text-sm">
          <Row icon={KeyRound} label={t("method")}>
            {providers.length ? providers.join(", ") : t("oneTimeCode")}
          </Row>
          <Row icon={ShieldCheck} label={t("account")}>
            <span dir="ltr">{contact}</span>
          </Row>
        </dl>
        <p className="mt-4 text-xs text-ink-muted">{t("noPassword")}</p>
      </Section>

      <Section title={t("password.title")} body={t("password.body")}>
        {passwordCapability === "supported" ? (
          <PasswordForm action={changePasswordAction} />
        ) : (
          <p className="text-sm text-ink-muted">
            {t(`password.errors.${passwordCapability}`)}
          </p>
        )}
        <Link
          href="/forgot-password"
          className="mt-4 inline-block text-sm font-medium text-primary"
        >
          {t("password.forgot")}
        </Link>
      </Section>

      <Section title={t("sessionsTitle")} body={t("sessionsBody")}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warm-50 text-warm-800">
            <Laptop className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">{t("thisDevice")}</p>
            {lastSignIn ? (
              <p className="text-xs text-ink-muted">
                {t("signedInOn", { date: formatDate(lastSignIn, locale) })}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={signOut} className={btnSecondary}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t("signOut")}
          </button>
        </div>
      </Section>
    </div>
  );
}

function Row({ icon: Icon, label, children }) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <dt className="w-32 shrink-0 text-ink-muted">{label}</dt>
      <dd className="min-w-0 flex-1 truncate font-medium text-ink">
        {children}
      </dd>
    </div>
  );
}
