"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Bell,
  Building2,
  Gavel,
  MessageSquare,
  Palette,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  User,
  UsersRound,
  Wrench,
} from "lucide-react";
import { cx } from "@/components/courses/ui";

// Branding (logo, cover, colour) lives on the Academy page.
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

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-8">
      <header className="border-b border-border pb-8">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-warm-700 uppercase">
          <Settings className="h-3 w-3" aria-hidden="true" />
          {t("eyebrow")}
        </span>
        <h1 className="mt-3 font-display text-4xl text-ink sm:text-[40px]">
          {instructor ? t("title") : t("titleStudent")}
        </h1>
        <p className="mt-2 text-base text-ink-soft">
          {instructor ? t("subtitle") : t("subtitleStudent")}
        </p>
      </header>

      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <nav
          aria-label={t("navLabel")}
          className="w-full shrink-0 space-y-6 lg:order-last lg:w-64"
        >
          {/* Academy settings are for instructor accounts only. */}
          {GROUPS.filter((g) => instructor || g.key !== "academy").map(
            (group) => (
              <div key={group.key}>
                <p className="px-3 pb-2 text-[10px] font-semibold tracking-[0.18em] text-ink-muted uppercase">
                  {t(`groups.${group.key}`)}
                </p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.href === pathname;
                    const body = (
                      <>
                        <Icon
                          className="mt-0.5 h-4 w-4 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 text-start">
                          <span className="flex items-center gap-2 text-sm font-semibold">
                            {t(`nav.${item.key}.title`)}
                          </span>
                          <span
                            className={cx(
                              "block text-[11px]",
                              active ? "text-paper/70" : "text-ink-muted",
                            )}
                          >
                            {t(`nav.${item.key}.hint`)}
                          </span>
                        </span>
                      </>
                    );
                    const base =
                      "flex items-start gap-3 rounded-[1.25rem] px-3 py-2.5 transition-colors";
                    return (
                      <li key={item.key}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={cx(
                            base,
                            active
                              ? "shadow-soft bg-ink text-paper"
                              : "text-ink-soft hover:bg-paper-sunken hover:text-ink",
                          )}
                        >
                          {body}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ),
          )}
        </nav>

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
