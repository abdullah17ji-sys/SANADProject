"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogOut } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";

/**
 * Header control: a login link when signed out, a sign-out button when signed
 * in. Rendered by src/components/home/header.js in place of the old
 * always-visible login link.
 */
export function UserMenu({
  arrowIcon: ArrowIcon,
  onNavigate,
  loginLabel,
  loginHref = "/login",
}) {
  const t = useTranslations("Auth");
  const { user, loading, signOut } = useAuth();

  if (loading || !user) {
    return (
      <Link
        href={loginHref}
        onClick={onNavigate}
        aria-hidden={loading ? "true" : undefined}
        className={
          "inline-flex h-9 items-center gap-2 rounded-full bg-ink px-[18px] text-[13px] leading-[18px] font-semibold text-paper transition-opacity duration-200 hover:opacity-90 " +
          (loading ? "pointer-events-none opacity-0" : "opacity-100")
        }
      >
        {ArrowIcon ? (
          <ArrowIcon className="h-[13px] w-[13px]" strokeWidth={1.75} />
        ) : null}
        {loginLabel}
      </Link>
    );
  }

  return (
    <div className="inline-flex items-center gap-2">
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-[18px] text-[13px] leading-[18px] font-semibold text-paper transition-opacity duration-200 hover:opacity-90"
      >
        {t("dashboard")}
      </Link>
      <button
        type="button"
        onClick={() => {
          if (onNavigate) onNavigate();
          signOut();
        }}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-[18px] text-[13px] leading-[18px] font-semibold text-ink transition-colors duration-200 hover:border-primary/40 hover:text-primary"
      >
        <LogOut
          className="h-[13px] w-[13px]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        {t("signOut")}
      </button>
    </div>
  );
}
