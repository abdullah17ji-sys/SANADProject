"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { resetPasswordAction } from "@/app/account-security-actions";
import { PasswordForm } from "@/components/auth/password-form";
import { ErrorAlert } from "@/components/settings/ui";
import { recoveryTokenFromFragment } from "@/lib/auth/password-validation";

export function ResetPasswordForm() {
  const t = useTranslations("Settings.security.password");
  const [recovery, setRecovery] = useState({ ready: false, token: null });
  const captured = useRef(false);
  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    // Fragments never reach HTTP request logs/referrers. Remove immediately;
    // keep the credential only in this tab's memory, not localStorage.
    const token = recoveryTokenFromFragment(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname);
    setRecovery({ ready: true, token });
  }, []);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold text-ink">{t("reset")}</h1>
      {!recovery.ready ? (
        <p role="status">{t("checking")}</p>
      ) : recovery.token ? (
        <PasswordForm
          action={resetPasswordAction}
          token={recovery.token}
          recovery
        />
      ) : (
        <ErrorAlert>{t("errors.invalidRecovery")}</ErrorAlert>
      )}
      <Link
        href="/forgot-password"
        className="block text-sm font-medium text-primary"
      >
        {t("newLink")}
      </Link>
      <Link href="/login" className="block text-sm font-medium text-primary">
        {t("backToLogin")}
      </Link>
    </div>
  );
}
