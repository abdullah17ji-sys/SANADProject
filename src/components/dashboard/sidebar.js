"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAcademyLinks } from "@/components/academy/site-root-provider";
import { Avatar } from "@/components/profile/avatar";
import {
  Award,
  BookOpen,
  Building2,
  ChevronLeft,
  Compass,
  ExternalLink,
  GraduationCap,
  LayoutGrid,
  Plus,
  Settings,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";

const HOME = { key: "home", href: "/dashboard", icon: LayoutGrid };
// Students: their home, the academy's courses, what they're taking, what they earned.
const STUDENT_NAV = [
  HOME,
  { key: "explore", href: "/dashboard/explore", icon: Compass },
  { key: "learning", href: "/dashboard/learning", icon: GraduationCap },
  { key: "certificates", href: "/dashboard/certificates", icon: Award },
];
const ACADEMY_NAV = [
  { key: "academy", href: "/dashboard/academy", icon: Building2 },
  { key: "courses", href: "/dashboard/courses", icon: BookOpen },
  { key: "students", href: "/dashboard/students", icon: Users },
  { key: "studio", href: "/dashboard/studio", icon: Wand2 },
];

// "/dashboard" matches only itself; section links also match their sub-pages
// (e.g. /dashboard/courses/<id> keeps "Courses" highlighted).
function isActive(pathname, href) {
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname?.startsWith(href + "/");
}

function initials(text) {
  const words = (text || "?").trim().split(/\s+/);
  return words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
}

function NavRow({ item, active, t, collapsed = false, accent = null }) {
  const Icon = item.icon;
  const label = t(`sidebar.${item.key}`);
  const base =
    "flex h-10 items-center gap-3 rounded-full text-sm font-medium transition-colors duration-200 " +
    (collapsed ? "mx-auto w-10 justify-center" : "px-3");
  const content = (
    <>
      <Icon
        className="h-4 w-4 shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className={collapsed ? "sr-only" : "flex-1 text-start"}>
        {label}
      </span>
    </>
  );

  if (!item.href) {
    return (
      <div aria-disabled="true" className={base + " text-ink-muted opacity-70"}>
        {content}
        <span className="rounded-full bg-paper-sunken px-2 py-0.5 text-[11px] font-medium text-ink-faint">
          {t("soon")}
        </span>
      </div>
    );
  }

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      style={
        active && accent ? { background: accent, color: "#fff" } : undefined
      }
      className={
        base +
        (active
          ? " shadow-soft bg-ink text-paper"
          : " text-ink-soft hover:bg-paper-sunken hover:text-ink")
      }
    >
      {content}
    </Link>
  );
}

function SectionLabel({ children, collapsed = false }) {
  // In the rail a thin rule keeps the grouping without the words.
  if (collapsed)
    return <hr className="mx-auto mb-2 w-6 border-border" aria-hidden="true" />;
  return (
    <p className="px-3 pb-2 text-[10px] font-semibold tracking-[0.18em] text-ink-muted uppercase">
      {children}
    </p>
  );
}

/**
 * The academy's brand colour as the accent of its student site. Near-white colours can't
 * carry white text, so they fall back to SANAD's ink.
 */
function portalAccent(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // White text needs at least ~4.5:1 contrast.
  return 1.05 / (luminance + 0.05) >= 4.5 ? `#${m[1]}` : null;
}

const softCard =
  "rounded-[2rem] border border-warm-200/70 bg-gradient-to-br from-warm-50 via-paper-raised to-warm-100/50 shadow-soft";

export function DashboardSidebar({
  name,
  email,
  photoUrl = null,
  academy,
  instructor = false,
  mobile = false,
  collapsed: collapsedProp = false,
  onToggle = null,
  portal = null,
}) {
  const t = useTranslations("Dashboard");
  const { academyUrl, academyLabel } = useAcademyLinks();
  const pathname = usePathname();
  // The phone menu is always full width.
  const collapsed = !mobile && collapsedProp;
  // On an academy's site the sidebar belongs to that academy: its name, logo and colour,
  // and the student menu only. SANAD stays in the background ("Powered by SANAD").
  const accent = portal ? portalAccent(portal.primaryColor) : null;
  const showInstructor = instructor && !portal;

  return (
    <aside
      data-collapsed={collapsed || undefined}
      className={
        "sticky top-0 h-screen shrink-0 flex-col border-e border-border bg-paper-raised transition-[width] duration-200 ease-out motion-reduce:transition-none " +
        (collapsed ? "w-[4.5rem] " : "w-64 ") +
        (mobile ? "flex" : "hidden md:flex")
      }
    >
      {onToggle && !mobile ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t("sidebar.expand") : t("sidebar.collapse")}
          title={collapsed ? t("sidebar.expand") : t("sidebar.collapse")}
          className="shadow-soft absolute -end-3 top-[4.25rem] z-20 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-paper-raised text-ink-soft transition-colors hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {/* Points toward the edge it folds into: start when open, end when folded. */}
          <ChevronLeft
            className={
              "h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none " +
              (collapsed ? "rotate-180 rtl:rotate-0" : "rtl:rotate-180")
            }
            aria-hidden="true"
          />
        </button>
      ) : null}
      <div
        className={
          "flex h-16 items-center gap-2 border-b border-border " +
          (collapsed ? "justify-center px-2" : "px-5")
        }
      >
        {portal ? (
          <Link
            href="/dashboard"
            aria-label={portal.name}
            title={collapsed ? portal.name : undefined}
            className="flex min-w-0 items-center gap-2.5"
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg text-sm font-bold text-white"
              style={{ background: accent ?? "hsl(var(--ink))" }}
            >
              {portal.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={portal.logoUrl}
                  alt=""
                  className="h-full w-full bg-white object-contain p-0.5"
                />
              ) : (
                portal.name.slice(0, 1)
              )}
            </span>
            <span
              dir="auto"
              className={
                collapsed
                  ? "sr-only"
                  : "truncate text-[15px] font-semibold tracking-tight text-ink"
              }
            >
              {portal.name}
            </span>
          </Link>
        ) : (
          <Link href="/" aria-label="SANAD" className="flex items-center gap-2">
            <Image
              src="/logo.png"
              alt=""
              width={28}
              height={28}
              className="h-7 w-7"
            />
            <span
              className={
                collapsed
                  ? "sr-only"
                  : "text-[15px] font-semibold tracking-tight text-ink"
              }
            >
              SANAD
            </span>
            <span
              className={
                collapsed
                  ? "hidden"
                  : "shadow-soft inline-flex items-center gap-1 rounded-full bg-warm px-2 py-0.5 text-[10px] font-bold text-ink"
              }
            >
              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
              {instructor
                ? t("sidebar.instructorBadge")
                : t("sidebar.studentBadge")}
            </span>
          </Link>
        )}
      </div>

      {/* Students get their own menu: no academy card, no "New course". */}
      {showInstructor ? (
        <div className="space-y-3 px-3 pt-3">
          <Link
            href="/dashboard/academy"
            title={
              collapsed
                ? academy
                  ? academy.name
                  : t("sidebar.noAcademy")
                : undefined
            }
            className={
              collapsed
                ? "hover:shadow-lifted mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-warm-50 text-sm font-bold text-ink ring-1 ring-warm-200/70 transition-shadow"
                : softCard +
                  " hover:shadow-lifted flex items-center gap-3 p-2.5 transition-shadow"
            }
          >
            {collapsed ? (
              <>
                <span aria-hidden="true">
                  {academy ? (
                    initials(academy.name)
                  ) : (
                    <Building2 className="h-4 w-4" />
                  )}
                </span>
                <span className="sr-only">
                  {academy ? academy.name : t("sidebar.noAcademy")}
                </span>
              </>
            ) : (
              <>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper-raised text-sm font-bold text-ink ring-1 ring-warm-200/70">
                  {academy ? (
                    initials(academy.name)
                  ) : (
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-semibold tracking-[0.14em] text-warm-800 uppercase">
                    {t("sidebar.myAcademy")}
                  </span>
                  <span className="block truncate text-sm font-semibold text-ink">
                    {academy ? academy.name : t("sidebar.noAcademy")}
                  </span>
                </span>
                <ExternalLink
                  className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                  aria-hidden="true"
                />
              </>
            )}
          </Link>

          <Link
            href="/dashboard/courses/new"
            title={collapsed ? t("sidebar.newCourse") : undefined}
            className={
              "shadow-soft flex h-10 items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-paper transition-opacity hover:opacity-90 " +
              (collapsed ? "mx-auto w-10" : "")
            }
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className={collapsed ? "sr-only" : undefined}>
              {t("sidebar.newCourse")}
            </span>
          </Link>
        </div>
      ) : null}

      {showInstructor ? (
        <nav className="flex flex-1 flex-col gap-6 overflow-y-auto p-3 pt-5">
          <NavRow
            item={HOME}
            active={isActive(pathname, HOME.href)}
            t={t}
            collapsed={collapsed}
          />

          <div>
            <SectionLabel collapsed={collapsed}>
              {t("sidebar.section")}
            </SectionLabel>
            <div className="flex flex-col gap-0.5">
              {ACADEMY_NAV.map((item) => (
                <NavRow
                  key={item.key}
                  item={item}
                  active={item.href ? isActive(pathname, item.href) : false}
                  t={t}
                  collapsed={collapsed}
                />
              ))}
            </div>
          </div>

          {academy?.slug && collapsed ? (
            <Link
              href={academyUrl(academy.slug)}
              title={t("sidebar.viewAsStudent")}
              className="mx-auto flex h-10 w-10 items-center justify-center rounded-full text-warm-800 hover:bg-paper-sunken"
            >
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{t("sidebar.viewAsStudent")}</span>
            </Link>
          ) : academy?.slug ? (
            <div className="rounded-[2rem] border border-border bg-paper-sunken/60 p-3">
              <SectionLabel>{t("sidebar.publicLink")}</SectionLabel>
              <p
                dir="ltr"
                className="truncate px-3 font-mono text-[11px] text-ink-soft"
              >
                {academyLabel(academy.slug)}
              </p>
              <Link
                href={academyUrl(academy.slug)}
                className="mt-2 inline-flex items-center gap-1.5 px-3 text-[11px] font-semibold text-warm-800 hover:underline"
              >
                <GraduationCap className="h-3 w-3" aria-hidden="true" />
                {t("sidebar.viewAsStudent")}
              </Link>
            </div>
          ) : null}
        </nav>
      ) : (
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3 pt-5">
          {STUDENT_NAV.map((item) => (
            <NavRow
              key={item.key}
              item={item}
              active={isActive(pathname, item.href)}
              t={t}
              collapsed={collapsed}
              accent={accent}
            />
          ))}
        </nav>
      )}

      <div className="relative space-y-2 overflow-hidden border-t border-border p-3">
        <div
          className="pointer-events-none absolute -end-10 top-6 h-40 w-40 rounded-full bg-warm-200/50 blur-3xl"
          aria-hidden="true"
        />
        <Link
          href={
            showInstructor
              ? "/dashboard/settings/general"
              : "/dashboard/settings/profile"
          }
          aria-current={
            isActive(pathname, "/dashboard/settings") ? "page" : undefined
          }
          title={collapsed ? t("sidebar.settings") : undefined}
          className={
            "relative flex h-10 items-center gap-3 rounded-full text-sm font-medium transition-colors duration-200 " +
            (collapsed ? "mx-auto w-10 justify-center " : "px-3 ") +
            (isActive(pathname, "/dashboard/settings")
              ? "shadow-soft bg-ink text-paper"
              : "text-ink-soft hover:bg-paper-sunken hover:text-ink")
          }
        >
          <Settings
            className="h-4 w-4 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className={collapsed ? "sr-only" : "flex-1 text-start"}>
            {t("sidebar.settings")}
          </span>
        </Link>

        <div
          title={collapsed ? name || email : undefined}
          className={
            collapsed
              ? "relative mx-auto flex w-fit justify-center"
              : softCard + " relative flex items-center gap-3 p-2.5"
          }
        >
          <Avatar
            url={photoUrl}
            name={name || email}
            className="h-9 w-9 text-[13px]"
          />
          <div className={collapsed ? "sr-only" : "min-w-0"}>
            <p className="truncate text-sm font-semibold text-ink">
              {name || email}
            </p>
            {name ? (
              <p className="truncate text-[11px] text-ink-muted">{email}</p>
            ) : null}
          </div>
        </div>
        {portal && !collapsed ? (
          <p className="relative px-3 pt-1 text-[11px] text-ink-faint">
            {t("sidebar.poweredBy")}{" "}
            <span className="font-semibold text-ink-muted">SANAD</span>
          </p>
        ) : null}
      </div>
    </aside>
  );
}
