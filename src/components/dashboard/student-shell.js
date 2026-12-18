"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Award,
  Compass,
  GraduationCap,
  LayoutGrid,
  Menu as MenuIcon,
  X,
} from "lucide-react";
import { LanguageMenu } from "@/components/home/header";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { NotificationsBell } from "@/components/dashboard/header-widgets";
import {
  AccountMenu,
  SkipLink,
  iconButtonClass,
} from "@/components/dashboard/shell-controls";
import { Pill } from "@/components/ui/pill";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";
import { cx } from "@/components/courses/ui";
import { isActive } from "@/lib/navigation/active";
import { portalBarColor } from "@/lib/design/portal-color";

const NAV = [
  { key: "home", href: "/dashboard", icon: LayoutGrid },
  { key: "explore", href: "/dashboard/explore", icon: Compass },
  { key: "learning", href: "/dashboard/learning", icon: GraduationCap },
  { key: "certificates", href: "/dashboard/certificates", icon: Award },
];

// The bar colour: an academy's brand colour when it passes contrast, else null
// (SANAD green). Course bands under the bar read it so the two stay one colour.
const BarColorContext = createContext(null);
export function useBarColor() {
  return useContext(BarColorContext);
}

// These pages open with their own green band, which carries the stepped edge:
// home, Explore and a course's details, a quiz, My learning and every course
// page, Certificates and Settings.
// An instructor on an academy site gets the instructor home and the instructor
// settings, which have no band: those routes are marked studentOnly.
const BAND_ROUTES = [
  { re: /^\/dashboard\/?$/, studentOnly: true },
  { re: /^\/dashboard\/settings(\/.*)?$/, studentOnly: true },
  { re: /^\/dashboard\/explore\/?$/ },
  { re: /^\/dashboard\/explore\/[^/]+\/?$/ },
  { re: /^\/dashboard\/explore\/[^/]+\/quizzes\/[^/]+\/?$/ },
  { re: /^\/dashboard\/learning(\/.*)?$/ },
  { re: /^\/dashboard\/certificates\/?$/ },
];
function bandFollows(pathname, instructor) {
  return BAND_ROUTES.some(
    ({ re, studentOnly }) =>
      !(instructor && studentOnly) && re.test(pathname ?? ""),
  );
}

function NavPills({ pathname, t, stacked = false, onNavigate }) {
  return NAV.map((item) => {
    const Icon = item.icon;
    return (
      <Pill
        key={item.key}
        href={item.href}
        surface="green"
        active={isActive(pathname, item.href)}
        onClick={onNavigate}
        className={stacked ? "w-full justify-start" : undefined}
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        {t(`sidebar.${item.key}`)}
      </Pill>
    );
  });
}

/**
 * The student's frame (60:2): a green top bar with nav pills, the bell, language
 * and account, and a stepped edge under it. On an academy's own site the bar takes
 * the academy's colour and logo when the colour keeps text readable.
 */
export function StudentShell({
  name,
  email,
  photoUrl = null,
  portal = null,
  instructor = false,
  children,
}) {
  const t = useTranslations("Dashboard");
  const pathname = usePathname();
  const { locale, setLocale } = useLocaleSwitcher();
  const accent = portal ? portalBarColor(portal.primaryColor) : null;
  const icon = iconButtonClass("green");

  const menuId = useId();
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // Following a link closes the menu.
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  // A disclosure: focus stays on the button. Escape closes it only while focus is
  // in the menu or on its button (not inside the language or account popups), and
  // it closes when the bar grows wide enough to show the pills.
  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(event) {
      if (event.key !== "Escape") return;
      const focus = document.activeElement;
      if (focus !== buttonRef.current && !menuRef.current?.contains(focus))
        return;
      setMenuOpen(false);
      buttonRef.current?.focus();
    }
    const wide = window.matchMedia("(min-width: 64rem)");
    function onWide() {
      if (wide.matches) setMenuOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    wide.addEventListener("change", onWide);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      wide.removeEventListener("change", onWide);
    };
  }, [menuOpen]);

  // Following a link from the menu: close it and keep focus on the button, so it
  // does not fall to the page body when the menu hides.
  function closeAfterNavigate() {
    setMenuOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <BarColorContext.Provider value={accent}>
      <div className="app-bg flex min-h-screen w-full flex-col">
        <SkipLink />
        <header
          data-surface="green"
          style={accent ? { backgroundColor: accent } : undefined}
          className={cx(
            "relative z-30 text-on-green",
            !accent && "bg-surface-green",
          )}
        >
          <div className="mx-auto flex h-20 w-full max-w-7xl items-center gap-4 px-4 sm:px-8">
            <Brand portal={portal} />

            <nav
              aria-label={t("studentNav.label")}
              className="hidden flex-1 items-center justify-center gap-1 lg:flex"
            >
              <NavPills pathname={pathname} t={t} />
            </nav>

            <div className="ms-auto flex shrink-0 items-center gap-2">
              <NotificationsBell triggerClassName={icon} />
              <LanguageMenu
                locale={locale}
                setLocale={setLocale}
                triggerClassName={icon}
              />
              <AccountMenu
                name={name}
                email={email}
                photoUrl={photoUrl}
                withTheme
              />
              <button
                ref={buttonRef}
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-controls={menuId}
                aria-label={t("menu")}
                className={icon + " lg:hidden"}
              >
                {menuOpen ? (
                  <X className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <MenuIcon className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <nav
            id={menuId}
            ref={menuRef}
            hidden={!menuOpen}
            aria-label={t("studentNav.label")}
            className="flex flex-col gap-1 border-t border-white/15 px-4 pt-3 pb-5 lg:hidden"
          >
            <NavPills
              pathname={pathname}
              t={t}
              stacked
              onNavigate={closeAfterNavigate}
            />
          </nav>
        </header>

        {bandFollows(pathname, instructor) ? null : (
          <CrenellatedEdge style={accent ? { color: accent } : undefined} />
        )}

        <main id="main" tabIndex={-1} className="flex-1">
          {children}
        </main>

        {portal ? (
          <p className="px-4 py-6 text-center text-sm text-ink-muted">
            {t("sidebar.poweredBy")}{" "}
            <span className="font-semibold text-ink-soft">SANAD</span>
          </p>
        ) : null}
      </div>
    </BarColorContext.Provider>
  );
}

/** SANAD's mark, or the academy's logo and name on its own site. */
function Brand({ portal }) {
  const t = useTranslations("Dashboard");
  if (!portal) {
    return (
      <Link
        href="/"
        aria-label="SANAD"
        className="flex shrink-0 items-center gap-2.5 rounded-full"
      >
        <Image
          src="/logo.png"
          alt=""
          width={28}
          height={28}
          className="h-7 w-7 brightness-0 invert"
        />
        <span className="hidden font-display text-lg text-white sm:inline">
          SANAD
        </span>
      </Link>
    );
  }
  // An academy may not have a name yet; the link still needs one.
  const label = portal.name || t("sidebar.home");
  const initial = Array.from(portal.name ?? "")[0] ?? "";
  return (
    <Link
      href="/dashboard"
      className="flex min-w-0 items-center gap-2.5 rounded-full"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white font-display text-base text-surface-green">
        {portal.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- academy logo from Storage
          <img
            src={portal.logoUrl}
            alt=""
            className="h-full w-full object-contain p-0.5"
          />
        ) : (
          <span aria-hidden="true">{initial}</span>
        )}
      </span>
      <span
        dir="auto"
        className="hidden truncate font-display text-lg text-white sm:inline"
      >
        {label}
      </span>
      <span className="sr-only sm:hidden">{label}</span>
    </Link>
  );
}
