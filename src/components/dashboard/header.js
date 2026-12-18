"use client";

import { useTranslations } from "next-intl";
import { Menu as MenuIcon } from "lucide-react";
import { LanguageMenu, ThemeToggle } from "@/components/home/header";
import { useLocaleSwitcher } from "@/components/locale-provider";
import {
  CreateMenu,
  NotificationsBell,
} from "@/components/dashboard/header-widgets";
import {
  AccountMenu,
  iconButtonClass,
} from "@/components/dashboard/shell-controls";

/**
 * The instructor's top bar beside the green sidebar (57:2). The global search
 * drawn in Figma is deferred, so the bar holds only the controls.
 */
export function DashboardHeader({
  name,
  email,
  photoUrl = null,
  instructor = false,
  onOpenMobileNav,
  navOpen = false,
  navId,
}) {
  const t = useTranslations("Dashboard");
  const { locale, setLocale } = useLocaleSwitcher();
  const icon = iconButtonClass("light");

  return (
    <header className="sticky top-0 z-20 flex h-20 shrink-0 items-center gap-3 bg-paper/90 px-4 backdrop-blur-md sm:px-8">
      <button
        type="button"
        onClick={onOpenMobileNav}
        aria-label={t("menu")}
        aria-expanded={navOpen}
        aria-controls={navId}
        className={icon + " md:hidden"}
      >
        <MenuIcon className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="ms-auto flex shrink-0 items-center gap-2">
        <NotificationsBell triggerClassName={icon} />
        {instructor ? <CreateMenu /> : null}
        <LanguageMenu
          locale={locale}
          setLocale={setLocale}
          triggerClassName={icon}
        />
        <ThemeToggle className={icon} />
        <AccountMenu name={name} email={email} photoUrl={photoUrl} />
      </div>
    </header>
  );
}
