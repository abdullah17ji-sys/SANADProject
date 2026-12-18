"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  Check,
  Globe,
  KeyRound,
  Laptop,
  LogOut,
  Mail,
  Phone,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { btnSecondary, formatDate } from "@/components/courses/ui";
import { Section } from "@/components/settings/ui";
import { Tag } from "@/components/ui/tag";
import { PasswordForm } from "@/components/auth/password-form";
import { changePasswordAction } from "@/app/account-security-actions";
import Link from "next/link";

// Sign-in providers Supabase records on the account (app_metadata.providers).
const PROVIDER_ICONS = { email: Mail, phone: Phone, google: Globe };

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
          className="mt-4 inline-flex min-h-6 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
        >
          {t("password.forgot")}
        </Link>
      </Section>

      {/* Read-only: what the account already has. No linking or unlinking here. */}
      <Section title={t("signInTitle")} body={t("signInBody")}>
        <ul className="divide-y divide-border border-t border-border">
          {(providers.length ? providers : [null]).map((provider) => {
            const Icon = PROVIDER_ICONS[provider] ?? KeyRound;
            const known = Object.hasOwn(PROVIDER_ICONS, provider ?? "");
            return (
              <li
                key={provider ?? "code"}
                className="flex items-center gap-4 py-4"
              >
                <IconTile icon={Icon} />
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold text-ink">
                    {provider === null ? (
                      t("oneTimeCode")
                    ) : known ? (
                      t(`providers.${provider}`)
                    ) : (
                      <bdi>{provider}</bdi>
                    )}
                  </p>
                  {provider !== "google" && contact ? (
                    <p className="truncate text-sm text-ink-muted">
                      <bdi dir="ltr">{contact}</bdi>
                    </p>
                  ) : null}
                </div>
                <Tag tone="green">
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t("on")}
                </Tag>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-ink-muted">{t("noPassword")}</p>
      </Section>

      {/* One row: active_sessions keeps one session per site, with no device list. */}
      <Section title={t("sessionsTitle")} body={t("sessionsBody")}>
        <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4">
          <IconTile icon={Laptop} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-base font-bold text-ink">
              {t("thisDevice")}
              <Tag tone="gold">{t("current")}</Tag>
            </p>
            {lastSignIn ? (
              <p className="text-sm text-ink-muted">
                {t("signedInOn", { date: formatDate(lastSignIn, locale) })}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={signOut} className={btnSecondary}>
            <LogOut className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
            {t("signOut")}
          </button>
        </div>
      </Section>
    </div>
  );
}

function IconTile({ icon: Icon }) {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}
