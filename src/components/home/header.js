"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Menu as MenuIcon, X, Check, Sun, Moon } from "lucide-react";
import { Menu } from "@base-ui/react/menu";
import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { useTheme } from "@/components/theme-provider";

const NAV_ITEMS = ["features", "institutions", "pricing"];

const LOCALES = [
  { code: "ar", name: "العربية", country: "sa" },
  { code: "en", name: "English", country: "us" },
];

function FlagIcon({ country, className = "" }) {
  return (
    <span className={`inline-block overflow-hidden rounded-[3px] ring-1 ring-inset ring-black/10 ${className}`}>
      <img src={`https://flagcdn.com/w40/${country}.png`} alt="" className="h-full w-full object-cover" />
    </span>
  );
}

function LanguageMenu({ locale, setLocale }) {
  const current = LOCALES.find((l) => l.code === locale) ?? LOCALES[0];

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={current.name}
        className="group inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-ink-soft outline-none transition-colors duration-200 hover:border-primary/40 hover:text-primary data-[popup-open]:border-primary/40 data-[popup-open]:text-primary"
      >
        <FlagIcon country={current.country} className="h-4 w-[22px]" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={8} className="z-50 outline-none">
          <Menu.Popup className="w-44 origin-[var(--transform-origin)] rounded-xl border border-border bg-paper-raised p-1.5 shadow-lifted outline-none transition-[transform,opacity] duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <Menu.RadioGroup value={locale} onValueChange={(value) => setLocale(value)}>
              {LOCALES.map((l) => (
                <Menu.RadioItem
                  key={l.code}
                  value={l.code}
                  className="flex cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink-soft outline-none transition-colors data-[highlighted]:bg-paper-sunken data-[highlighted]:text-ink data-[checked]:bg-primary-soft data-[checked]:font-medium data-[checked]:text-primary"
                >
                  <FlagIcon country={l.country} className="h-4 w-[22px]" />
                  <span className="flex-1 text-start">{l.name}</span>
                  <Menu.RadioItemIndicator className="flex items-center">
                    <Check className="h-3.5 w-3.5" />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function ThemeIcon({ isDark }) {
  return (
    <span className="relative flex h-4 w-4 items-center justify-center">
      <Sun
        className={`absolute h-4 w-4 text-warm transition-all duration-500 ${
          isDark ? "-rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"
        }`}
      />
      <Moon
        className={`absolute h-4 w-4 text-primary transition-all duration-500 ${
          isDark ? "rotate-0 scale-100 opacity-100" : "rotate-90 scale-0 opacity-0"
        }`}
      />
    </span>
  );
}

function ThemeToggle({ fullWidth = false }) {
  const t = useTranslations("Home");
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const label = isDark ? t("theme.toggleToLight") : t("theme.toggleToDark");

  if (fullWidth) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        suppressHydrationWarning
        className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border bg-paper-raised text-sm font-medium text-ink shadow-soft transition-colors duration-500"
      >
        <ThemeIcon isDark={isDark} />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      suppressHydrationWarning
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-paper-raised text-ink shadow-soft transition-colors duration-500"
    >
      <ThemeIcon isDark={isDark} />
    </button>
  );
}

export function Header() {
  const t = useTranslations("Home");
  const { locale, setLocale } = useLocaleSwitcher();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-4 sm:pt-4">
      <div className="mx-auto flex max-w-6xl items-stretch gap-3">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-border bg-paper-raised/90 px-4 py-3 shadow-soft backdrop-blur-md"
        >
          <Image src="/logo.png" alt="" width={34} height={34} priority className="h-[34px] w-[34px]" />
          <span
            className={
              locale === "ar"
                ? "font-kufi text-xl font-medium text-ink"
                : "text-lg font-semibold tracking-tight text-ink"
            }
          >
            {t("brand")}
          </span>
        </Link>

        <div className="flex flex-1 items-stretch justify-center">
        <div className="w-full overflow-hidden rounded-2xl border border-border bg-paper-raised/90 shadow-soft backdrop-blur-md md:w-auto">
          <div className="flex h-full items-center gap-8 px-5 py-3 sm:px-6">
            <nav className="hidden items-center gap-8 md:flex">
              {NAV_ITEMS.map((key) => (
                <a
                  key={key}
                  href={`#${key}`}
                  className="text-sm font-medium text-ink-soft transition-colors duration-200 hover:text-primary"
                >
                  {t(`nav.${key}`)}
                </a>
              ))}
            </nav>

            <div className="hidden md:block">
              <LanguageMenu locale={locale} setLocale={setLocale} />
            </div>

            <div className="hidden items-center gap-4 md:flex">
              <Link
                href="/register"
                className="flex h-9 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-soft transition-all duration-200 hover:bg-primary/90 hover:shadow-brand-glow"
              >
                {t("startNow")}
              </Link>
              <ThemeToggle />
            </div>

            <div className="flex w-full items-center justify-end gap-2 md:hidden">
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-label={t("toggle")}
                aria-expanded={open}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-paper-sunken"
              >
                {open ? <X className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <div
            className={`grid transition-[grid-template-rows] duration-300 ease-out md:hidden ${
              open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`}
          >
            <div className="min-h-0 overflow-hidden">
              <nav className="flex flex-col gap-1 border-t border-border px-6 pt-4">
                {NAV_ITEMS.map((key) => (
                  <a
                    key={key}
                    href={`#${key}`}
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-2 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink"
                  >
                    {t(`nav.${key}`)}
                  </a>
                ))}
              </nav>
              <div className="flex flex-col items-start gap-3 px-6 py-4">
                <LanguageMenu locale={locale} setLocale={setLocale} />
                <Link
                  href="/register"
                  onClick={() => setOpen(false)}
                  className="flex h-10 w-full items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground shadow-soft transition-all duration-200 hover:bg-primary/90 hover:shadow-brand-glow"
                >
                  {t("startNow")}
                </Link>
                <ThemeToggle fullWidth />
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </header>
  );
}
