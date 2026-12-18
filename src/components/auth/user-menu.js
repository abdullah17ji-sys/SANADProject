"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogOut } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { cx } from "@/components/courses/ui";

// 44px pills. On green the main pill is white with fixed dark text (warm-foreground
// stays #141f1b in both themes) and the outline one turns white.
const PILL =
  "inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-bold transition-opacity duration-200 hover:opacity-90";
const MAIN = { paper: "btn-dark", green: "bg-white text-warm-foreground" };
const OUTLINE = {
  paper:
    "border border-border text-ink transition-colors hover:border-primary/40 hover:text-primary",
  green:
    "border border-white/60 text-white transition-colors hover:bg-white/10",
};

/**
 * Header control: a login link when signed out, a sign-out button when signed
 * in. Rendered by src/components/home/header.js in place of the old
 * always-visible login link. `onGreen` restyles it for the green landing bar.
 */
export function UserMenu({
  arrowIcon: ArrowIcon,
  onNavigate,
  loginLabel,
  loginHref = "/login",
  onGreen = false,
}) {
  const t = useTranslations("Auth");
  const { user, loading, signOut } = useAuth();
  const tone = onGreen ? "green" : "paper";

  if (loading || !user) {
    return (
      <Link
        href={loginHref}
        onClick={onNavigate}
        aria-hidden={loading ? "true" : undefined}
        tabIndex={loading ? -1 : undefined}
        className={cx(
          PILL,
          MAIN[tone],
          loading ? "pointer-events-none opacity-0" : "opacity-100",
        )}
      >
        {ArrowIcon ? (
          <ArrowIcon
            className="h-4 w-4"
            strokeWidth={1.75}
            aria-hidden="true"
          />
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
        className={cx(PILL, MAIN[tone])}
      >
        {t("dashboard")}
      </Link>
      <button
        type="button"
        onClick={() => {
          if (onNavigate) onNavigate();
          signOut();
        }}
        className={cx(
          "inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-bold",
          OUTLINE[tone],
        )}
      >
        <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        {t("signOut")}
      </button>
    </div>
  );
}
