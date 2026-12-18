"use client";

import { Menu } from "@base-ui/react/menu";
import { useTranslations } from "next-intl";
import { LogOut, Moon, Sun } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { useTheme } from "@/components/theme-provider";

// 44px round icon controls (bell, language, theme, menu) for the two bars. On green
// the outline and icon are light; the bar's data-surface makes the focus ring white.
const ICON_BUTTON = {
  light:
    "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border-strong text-ink transition-colors hover:bg-paper-sunken data-[popup-open]:bg-paper-sunken",
  green:
    "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-on-green text-white transition-colors hover:bg-white/10 data-[popup-open]:bg-white/10",
};

export function iconButtonClass(surface = "light") {
  return ICON_BUTTON[surface] ?? ICON_BUTTON.light;
}

/** First tab stop: jumps past the bar or sidebar to `<main id="main">`. */
export function SkipLink() {
  const t = useTranslations("Dashboard");
  return (
    <a
      href="#main"
      className="sr-only rounded-full bg-ink px-5 py-3 text-base font-semibold text-paper focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[60]"
    >
      {t("skipToContent")}
    </a>
  );
}

const ITEM =
  "flex min-h-11 cursor-default items-center gap-2.5 rounded-lg px-3 text-base text-ink-soft transition-colors outline-none select-none data-[highlighted]:bg-paper-sunken data-[highlighted]:text-ink";

/**
 * The avatar button and its menu: who is signed in, an optional theme switch
 * (the student bar has no separate theme button) and sign out.
 */
export function AccountMenu({
  name,
  email,
  photoUrl = null,
  withTheme = false,
}) {
  const tAuth = useTranslations("Auth");
  const tHome = useTranslations("Home");
  const { signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();
  const isDark = theme === "dark";

  return (
    <Menu.Root>
      {/* Gold fill with theme-constant dark text, as in 60:2. */}
      <Menu.Trigger
        aria-label={name || email}
        className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-warm text-base font-bold text-warm-foreground transition-[filter] hover:brightness-95"
      >
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Storage or Google photo
          <img
            src={photoUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          initial
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          side="bottom"
          align="end"
          sideOffset={8}
          className="z-50 outline-none"
        >
          <Menu.Popup className="shadow-lifted w-64 origin-[var(--transform-origin)] rounded-2xl border border-border bg-paper-raised p-1.5 transition-[transform,opacity] duration-150 ease-out outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="px-3 py-2">
              <p className="truncate text-base font-semibold text-ink">
                {name || email}
              </p>
              {name ? (
                <p className="truncate text-sm text-ink-muted">{email}</p>
              ) : null}
            </div>
            <Menu.Separator className="my-1 h-px bg-border" />
            {withTheme ? (
              <Menu.Item onClick={toggleTheme} className={ITEM}>
                {isDark ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
                {isDark
                  ? tHome("theme.toggleToLight")
                  : tHome("theme.toggleToDark")}
              </Menu.Item>
            ) : null}
            <Menu.Item onClick={signOut} className={ITEM}>
              <LogOut
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {tAuth("signOut")}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
