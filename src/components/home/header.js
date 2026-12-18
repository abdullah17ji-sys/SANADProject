"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Menu as MenuIcon,
  X,
  Check,
  Sun,
  Moon,
  ArrowUpLeft,
  ArrowUpRight,
} from "lucide-react";
import { Menu } from "@base-ui/react/menu";
import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { useTheme } from "@/components/theme-provider";
import { UserMenu } from "@/components/auth/user-menu";

const NAV_ITEMS = [
  { key: "home", href: "/" },
  { key: "terms", href: "/terms" },
];

const LOCALES = [
  { code: "ar", name: "العربية", country: "sa" },
  { code: "en", name: "English", country: "us" },
];

function FlagIcon({ country, className = "" }) {
  return (
    <span
      className={`inline-block overflow-hidden rounded-[3px] ring-1 ring-black/10 ring-inset ${className}`}
    >
      <img
        src={`https://flagcdn.com/w40/${country}.png`}
        alt=""
        className="h-full w-full object-cover"
      />
    </span>
  );
}

/** `triggerClassName` replaces the trigger's look (the dashboard shells pass a 44px one). */
export function LanguageMenu({ locale, setLocale, triggerClassName }) {
  const current = LOCALES.find((l) => l.code === locale) ?? LOCALES[0];

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={current.name}
        className={
          triggerClassName ??
          "group inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-ink-soft transition-colors duration-200 outline-none hover:border-primary/40 hover:text-primary data-[popup-open]:border-primary/40 data-[popup-open]:text-primary"
        }
      >
        <FlagIcon country={current.country} className="h-4 w-[22px]" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          side="bottom"
          align="end"
          sideOffset={8}
          className="z-50 outline-none"
        >
          <Menu.Popup className="shadow-lifted w-44 origin-[var(--transform-origin)] rounded-xl border border-border bg-paper-raised p-1.5 transition-[transform,opacity] duration-150 ease-out outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <Menu.RadioGroup
              value={locale}
              onValueChange={(value) => setLocale(value)}
            >
              {LOCALES.map((l) => (
                <Menu.RadioItem
                  key={l.code}
                  value={l.code}
                  className="flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink-soft transition-colors outline-none select-none data-[checked]:bg-primary-soft data-[checked]:font-medium data-[checked]:text-primary data-[highlighted]:bg-paper-sunken data-[highlighted]:text-ink"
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

/**
 * Driven by the `dark` class on <html> through CSS, not by React state.
 *
 * The theme is applied by the inline script in layout.js before hydration, so
 * deriving these classes from JS state made the server render "light" while the
 * client rendered "dark" — a hydration mismatch on every page load. CSS has the
 * answer at paint time, which also removes the flash.
 */
function ThemeIcon() {
  return (
    <span className="relative flex h-4 w-4 items-center justify-center">
      <Sun className="theme-icon-sun absolute h-4 w-4 text-warm transition-all duration-500" />
      <Moon className="theme-icon-moon absolute h-4 w-4 text-primary transition-all duration-500" />
    </span>
  );
}

export function ThemeToggle({ fullWidth = false, className }) {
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
        className="shadow-soft flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border bg-paper-raised text-sm font-medium text-ink transition-colors duration-500"
      >
        <ThemeIcon />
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
      className={
        className ??
        "shadow-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-paper-raised text-ink transition-colors duration-500"
      }
    >
      <ThemeIcon />
    </button>
  );
}

/** `studentLoginHref` turns the login button into the academy's student login. */
export function Header({ studentLoginHref = null }) {
  const t = useTranslations("Home");
  const { locale, setLocale } = useLocaleSwitcher();
  const [open, setOpen] = useState(false);
  const ArrowIcon = locale === "ar" ? ArrowUpLeft : ArrowUpRight;

  const navLinks = NAV_ITEMS.map(({ key, href }) => (
    <Link
      key={key}
      href={href}
      onClick={() => setOpen(false)}
      className={`text-[13px] leading-[18px] font-medium transition-colors duration-200 hover:text-ink ${
        key === "home" ? "text-ink" : "text-ink-soft"
      }`}
    >
      {t(`nav.${key}`)}
    </Link>
  ));

  const creatorLogin = (
    <UserMenu
      arrowIcon={ArrowIcon}
      onNavigate={() => setOpen(false)}
      loginHref={studentLoginHref ?? "/login"}
      loginLabel={t(studentLoginHref ? "studentLogin" : "creatorLogin")}
    />
  );

  return (
    <header className="site-header sticky top-0 z-50 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-9 sm:py-[21.6px]">
        <Link href="/" className="flex h-9 shrink-0 items-center gap-2.5">
          <Image
            src="/logo.png"
            alt=""
            width={36}
            height={36}
            priority
            className="h-9 w-9"
          />
          <span className="text-lg font-semibold tracking-tight text-ink">
            {t("brand")}
          </span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          {navLinks}
          {creatorLogin}
          <div className="flex items-center gap-2">
            <LanguageMenu locale={locale} setLocale={setLocale} />
            <ThemeToggle />
          </div>
        </nav>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={t("menu")}
          aria-expanded={open}
          data-mobile-menu
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-colors hover:bg-paper-sunken md:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
        </button>
      </div>

      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-out md:hidden ${
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <nav className="flex flex-col items-start gap-4 border-t border-border px-5 py-5">
            {navLinks}
            {creatorLogin}
            <div className="flex items-center gap-2">
              <LanguageMenu locale={locale} setLocale={setLocale} />
              <ThemeToggle />
            </div>
          </nav>
        </div>
      </div>
    </header>
  );
}
