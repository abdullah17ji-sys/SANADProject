"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAcademyLinks } from "@/components/academy/site-root-provider";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";
import { cx } from "@/components/courses/ui";
import {
  ACADEMY_LINK,
  SETTINGS_LINK,
  isNavItemActive,
} from "@/lib/navigation/active";
import {
  BookOpen,
  Building2,
  ChevronLeft,
  ExternalLink,
  LayoutGrid,
  Plus,
  Settings,
  Users,
  Wand2,
} from "lucide-react";

// The instructor's menu (57:2). Students get the top bar in student-shell.js.
const NAV = [
  { key: "home", href: "/dashboard", icon: LayoutGrid },
  { ...ACADEMY_LINK, icon: Building2 },
  { key: "courses", href: "/dashboard/courses", icon: BookOpen },
  { key: "students", href: "/dashboard/students", icon: Users },
  { key: "studio", href: "/dashboard/studio", icon: Wand2 },
];
const SETTINGS = { ...SETTINGS_LINK, icon: Settings };

function initials(text) {
  const words = (text || "?").trim().split(/\s+/);
  return words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
}

// Active vs inactive differs by fill (a white pill), not by hue alone.
function NavRow({ item, active, label, collapsed }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={cx(
        "flex min-h-11 items-center gap-3 rounded-full text-base transition-colors duration-200",
        collapsed ? "mx-auto w-11 justify-center" : "px-4",
        active
          ? "bg-white font-bold text-surface-green"
          : "font-medium text-on-green hover:bg-white/10 hover:text-white",
      )}
    >
      <Icon
        className="h-5 w-5 shrink-0"
        strokeWidth={active ? 2.25 : 1.75}
        aria-hidden="true"
      />
      <span className={collapsed ? "sr-only" : "flex-1 text-start"}>
        {label}
      </span>
    </Link>
  );
}

/**
 * The instructor sidebar: a green panel with a stepped (crenellated) edge on its
 * inline-end side, a white active item and a gold "New course". Folds into an
 * icon rail on desktop; `mobile` renders the full-width drawer version.
 */
export function DashboardSidebar({
  name,
  email,
  photoUrl = null,
  academy,
  mobile = false,
  collapsed: collapsedProp = false,
  onToggle = null,
}) {
  const t = useTranslations("Dashboard");
  const { academyUrl } = useAcademyLinks();
  const pathname = usePathname();
  // The phone menu is always full width.
  const collapsed = !mobile && collapsedProp;
  const publicUrl = academy?.slug ? academyUrl(academy.slug) : null;
  const academyName = academy ? academy.name : t("sidebar.noAcademy");

  return (
    <aside
      data-collapsed={collapsed || undefined}
      data-surface="green"
      className={cx(
        "sticky top-0 z-30 h-dvh shrink-0",
        mobile ? "flex" : "hidden md:flex",
      )}
    >
      {/* The whole panel scrolls on short screens, so no link is ever squeezed out. */}
      <div
        className={cx(
          "flex h-full flex-col overflow-y-auto bg-surface-green text-on-green transition-[width] duration-200 ease-out motion-reduce:transition-none",
          collapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <div
          className={cx(
            "flex shrink-0 items-center",
            collapsed ? "flex-col gap-2 px-2 py-4" : "h-20 gap-2 ps-5 pe-3",
          )}
        >
          <Link
            href="/"
            aria-label="SANAD"
            className="flex items-center gap-2.5 rounded-full"
          >
            <Image
              src="/logo.png"
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 brightness-0 invert"
            />
            <span
              className={
                collapsed ? "sr-only" : "font-display text-lg text-white"
              }
            >
              SANAD
            </span>
          </Link>
          {onToggle && !mobile ? (
            // The label says what it does; no aria-expanded on top of it.
            <button
              type="button"
              onClick={onToggle}
              aria-label={
                collapsed ? t("sidebar.expand") : t("sidebar.collapse")
              }
              title={collapsed ? t("sidebar.expand") : t("sidebar.collapse")}
              className={cx(
                "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-green transition-colors hover:bg-white/10 hover:text-white",
                !collapsed && "ms-auto",
              )}
            >
              {/* Points toward the edge it folds into: start when open, end when folded. */}
              <ChevronLeft
                className={cx(
                  "h-5 w-5 transition-transform duration-200 motion-reduce:transition-none",
                  collapsed ? "rotate-180 rtl:rotate-0" : "rtl:rotate-180",
                )}
                aria-hidden="true"
              />
            </button>
          ) : null}
        </div>

        <div className={cx("space-y-3", collapsed ? "px-2" : "px-4")}>
          <AcademyCard
            academyName={academyName}
            hasAcademy={Boolean(academy)}
            publicUrl={publicUrl}
            collapsed={collapsed}
            t={t}
          />
          <Button
            kind="gold"
            surface="green"
            href="/dashboard/courses/new"
            title={collapsed ? t("sidebar.newCourse") : undefined}
            className={collapsed ? "mx-auto w-11 px-0" : "w-full"}
          >
            <Plus className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            <span className={collapsed ? "sr-only" : undefined}>
              {t("sidebar.newCourse")}
            </span>
          </Button>
        </div>

        <nav
          aria-label={t("sidebar.navLabel")}
          className={cx(
            "flex flex-1 flex-col gap-1 pt-6 pb-6",
            collapsed ? "px-2" : "px-4",
          )}
        >
          {NAV.map((item) => (
            <NavRow
              key={item.key}
              item={item}
              active={isNavItemActive(pathname, item)}
              label={t(`sidebar.${item.key}`)}
              collapsed={collapsed}
            />
          ))}
        </nav>

        <div className={cx("space-y-3 pb-4", collapsed ? "px-2" : "px-4")}>
          <NavRow
            item={SETTINGS}
            active={isNavItemActive(pathname, SETTINGS)}
            label={t("sidebar.settings")}
            collapsed={collapsed}
          />
          <div
            data-surface="dark"
            title={collapsed ? name || email : undefined}
            className={cx(
              "flex items-center gap-3 rounded-2xl bg-surface-dark",
              collapsed ? "mx-auto w-fit justify-center p-1.5" : "p-3",
            )}
          >
            <Avatar
              url={photoUrl}
              name={name || email}
              className="h-10 w-10 text-sm"
            />
            <div className={collapsed ? "sr-only" : "min-w-0"}>
              <p className="truncate text-sm font-semibold text-white">
                {name || email}
              </p>
              {name ? (
                <p className="truncate text-sm text-on-green">{email}</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <CrenellatedEdge orientation="vertical" />
    </aside>
  );
}

/** The academy's name and its public page, or the way to create one. */
function AcademyCard({ academyName, hasAcademy, publicUrl, collapsed, t }) {
  const mark = (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white font-display text-base text-surface-green"
    >
      {hasAcademy ? initials(academyName) : <Building2 className="h-5 w-5" />}
    </span>
  );

  if (!hasAcademy) {
    return (
      <Link
        href="/dashboard/academy"
        data-surface="dark"
        title={collapsed ? academyName : undefined}
        className={cx(
          "flex items-center gap-3 rounded-2xl bg-surface-dark text-white",
          collapsed ? "mx-auto w-fit p-1.5" : "p-3",
        )}
      >
        {mark}
        <span
          className={collapsed ? "sr-only" : "min-w-0 text-sm font-semibold"}
        >
          {academyName}
        </span>
      </Link>
    );
  }

  if (collapsed) {
    return publicUrl ? (
      <Link
        href={publicUrl}
        title={t("sidebar.viewPublicPage")}
        className="mx-auto flex w-fit rounded-lg"
      >
        {mark}
        <span className="sr-only">
          {academyName} - {t("sidebar.viewPublicPage")}
        </span>
      </Link>
    ) : (
      <div title={academyName} className="mx-auto w-fit">
        {mark}
        <span className="sr-only">{academyName}</span>
      </div>
    );
  }

  return (
    <div
      data-surface="dark"
      className="flex items-center gap-3 rounded-2xl bg-surface-dark p-3"
    >
      {mark}
      <div className="min-w-0 flex-1">
        <p
          dir="auto"
          className="line-clamp-2 text-sm leading-snug font-bold text-white"
        >
          {academyName}
        </p>
        {publicUrl ? (
          <Link
            href={publicUrl}
            className="inline-flex min-h-6 items-center gap-1 text-sm text-on-green underline-offset-2 hover:text-white hover:underline"
          >
            {t("sidebar.viewPublicPage")}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
