"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Bell,
  Gavel,
  MessageSquare,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
  User,
  UsersRound,
  Wrench,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import {
  BandBackLink,
  BandTitle,
  StudentBand,
} from "@/components/dashboard/student-band";

// The one home for account and academy settings (review M1). Branding (logo,
// cover, colour) lives on /dashboard/academy, which renders inside this shell.
const GROUPS = [
  {
    key: "account",
    items: [
      { key: "profile", icon: User, href: "/dashboard/settings/profile" },
      {
        key: "security",
        icon: ShieldCheck,
        href: "/dashboard/settings/security",
      },
      {
        key: "notifications",
        icon: Bell,
        href: "/dashboard/settings/notifications",
      },
    ],
  },
  {
    key: "academy",
    items: [
      {
        key: "general",
        icon: SlidersHorizontal,
        href: "/dashboard/settings/general",
      },
      { key: "branding", icon: Palette, href: "/dashboard/academy" },
      {
        key: "contact",
        icon: MessageSquare,
        href: "/dashboard/settings/contact",
      },
      {
        key: "maintenance",
        icon: Wrench,
        href: "/dashboard/settings/maintenance",
      },
      { key: "legal", icon: Gavel, href: "/dashboard/settings/policies" },
      { key: "team", icon: UsersRound, href: "/dashboard/settings/team" },
    ],
  },
];

export function SettingsShell({ instructor = false, children }) {
  const t = useTranslations("Settings");
  const pathname = usePathname();

  if (!instructor) {
    return (
      <StudentSettings t={t} pathname={pathname}>
        {children}
      </StudentSettings>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-8">
      <header className="border-b-[3px] border-ink pb-6">
        <h1 className="font-display text-4xl leading-tight text-ink sm:text-5xl">
          {t("title")}
        </h1>
        <p className="mt-2 text-base text-ink-soft">{t("subtitle")}</p>
      </header>

      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <nav
          aria-label={t("navLabel")}
          className="w-full shrink-0 space-y-5 rounded-3xl border border-border bg-paper-raised p-3 lg:w-72"
        >
          {GROUPS.map((group) => (
            <div key={group.key}>
              <p className="px-3 pt-2 pb-1 text-sm font-bold text-ink-muted">
                {t(`groups.${group.key}`)}
              </p>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.href === pathname;
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cx(
                          "flex min-h-11 items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors",
                          active
                            ? "nav-active"
                            : "text-ink-soft hover:bg-paper-sunken hover:text-ink",
                        )}
                      >
                        <Icon
                          className={cx(
                            "mt-0.5 h-5 w-5 shrink-0",
                            active && "text-warm",
                          )}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 text-start">
                          <span className="block text-base font-bold">
                            {t(`nav.${item.key}.title`)}
                          </span>
                          <span
                            className={cx(
                              "block text-sm",
                              active ? "text-paper/80" : "text-ink-muted",
                            )}
                          >
                            {t(`nav.${item.key}.hint`)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

/**
 * Students get the green band of the other student pages (76:2095) with their
 * three account pages as tabs: academy settings are for instructors only.
 */
function StudentSettings({ t, pathname, children }) {
  const td = useTranslations("Dashboard");
  const account = GROUPS.find((g) => g.key === "account");
  return (
    <>
      <StudentBand>
        <BandBackLink href="/dashboard">{td("sidebar.home")}</BandBackLink>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <BandTitle>{t("titleStudent")}</BandTitle>
            <p className="mt-2 text-base text-on-green">
              {t("subtitleStudent")}
            </p>
          </div>
          <nav aria-label={t("navLabel")}>
            <ul className="flex flex-wrap gap-1 rounded-full bg-surface-dark p-1">
              {account.items.map((item) => {
                const active = item.href === pathname;
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "inline-flex min-h-11 items-center rounded-full px-5 text-base font-bold transition-colors",
                        active
                          ? "bg-warm text-warm-foreground"
                          : "text-white hover:bg-white/10",
                      )}
                    >
                      {t(`nav.${item.key}.title`)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </StudentBand>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8">
        {children}
      </div>
    </>
  );
}
