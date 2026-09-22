"use client";

import { Menu } from "@base-ui/react/menu";
import { useTranslations } from "next-intl";
import { Search, Bell, Plus, LogOut, Menu as MenuIcon } from "lucide-react";
import { LanguageMenu, ThemeToggle } from "@/components/home/header";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { useAuth } from "@/components/auth/auth-provider";

export function DashboardHeader({ name, email, onOpenMobileNav }) {
  const t = useTranslations("Dashboard");
  const tAuth = useTranslations("Auth");
  const { locale, setLocale } = useLocaleSwitcher();
  const { signOut } = useAuth();
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-paper/90 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        onClick={onOpenMobileNav}
        aria-label={t("openNav")}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-paper-sunken md:hidden"
      >
        <MenuIcon className="h-5 w-5" />
      </button>

      <div className="hidden min-w-0 flex-1 items-center sm:flex">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-faint"
            aria-hidden="true"
          />
          <input
            type="search"
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-9 w-full rounded-full border border-border bg-paper-raised ps-9 pe-4 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-primary/50"
          />
        </div>
      </div>

      <div className="ms-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          aria-label={t("notifications")}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-ink-soft transition-colors hover:border-primary/40 hover:text-primary"
        >
          <Bell className="h-4 w-4" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          disabled
          aria-disabled="true"
          title={t("soon")}
          className="hidden h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-paper opacity-50 sm:inline-flex"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          {t("create")}
        </button>

        <LanguageMenu locale={locale} setLocale={setLocale} />
        <ThemeToggle />

        <Menu.Root>
          <Menu.Trigger
            aria-label={name || email}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary outline-none transition-colors data-[popup-open]:ring-2 data-[popup-open]:ring-primary/30"
          >
            {initial}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner side="bottom" align="end" sideOffset={8} className="z-50 outline-none">
              <Menu.Popup className="w-56 origin-[var(--transform-origin)] rounded-xl border border-border bg-paper-raised p-1.5 shadow-lifted outline-none transition-[transform,opacity] duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
                <div className="px-2.5 py-2">
                  <p className="truncate text-[13px] font-semibold text-ink">{name || email}</p>
                  {name ? <p className="truncate text-[12px] text-ink-muted">{email}</p> : null}
                </div>
                <Menu.Separator className="my-1 h-px bg-border" />
                <Menu.Item
                  onClick={signOut}
                  className="flex cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink-soft outline-none transition-colors data-[highlighted]:bg-paper-sunken data-[highlighted]:text-ink"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {tAuth("signOut")}
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
    </header>
  );
}
