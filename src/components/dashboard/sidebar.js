"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { academyLabel, academyUrl } from "@/lib/academies/url";
import { Avatar } from "@/components/profile/avatar";
import {
  Award,
  BookOpen,
  Building2,
  Compass,
  ExternalLink,
  GraduationCap,
  LayoutGrid,
  MessagesSquare,
  Plus,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";

const HOME = { key: "home", href: "/dashboard", icon: LayoutGrid };
// Instructor accounts don't browse or join courses as students.
const STUDENT_NAV = [
  { key: "explore", href: "/dashboard/explore", icon: Compass },
  { key: "learning", href: "/dashboard/learning", icon: GraduationCap },
  { key: "certificates", href: "/dashboard/certificates", icon: Award },
];
const ACADEMY_NAV = [
  { key: "academy", href: "/dashboard/academy", icon: Building2 },
  { key: "courses", href: "/dashboard/courses", icon: BookOpen },
  { key: "students", href: "/dashboard/students", icon: Users },
  // TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md).
  {
    key: "ragDemo",
    href: "/dashboard/rag-demo",
    icon: MessagesSquare,
  },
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

function NavRow({ item, active, t }) {
  const Icon = item.icon;
  const base =
    "flex h-10 items-center gap-3 rounded-full px-3 text-sm font-medium transition-colors duration-200";
  const content = (
    <>
      <Icon
        className="h-4 w-4 shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="flex-1 text-start">{t(`sidebar.${item.key}`)}</span>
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

function SectionLabel({ children }) {
  return (
    <p className="px-3 pb-2 text-[10px] font-semibold tracking-[0.18em] text-ink-muted uppercase">
      {children}
    </p>
  );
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
}) {
  const t = useTranslations("Dashboard");
  const pathname = usePathname();

  return (
    <aside
      className={
        "w-64 shrink-0 flex-col border-e border-border bg-paper-raised " +
        (mobile ? "flex" : "hidden md:flex")
      }
    >
      <div className="flex h-16 items-center gap-2 border-b border-border px-5">
        <Link href="/" aria-label="SANAD" className="flex items-center gap-2">
          <Image
            src="/logo.png"
            alt=""
            width={28}
            height={28}
            className="h-7 w-7"
          />
          <span className="text-[15px] font-semibold tracking-tight text-ink">
            SANAD
          </span>
          <span className="shadow-soft inline-flex items-center gap-1 rounded-full bg-warm px-2 py-0.5 text-[10px] font-bold text-ink">
            <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
            {instructor
              ? t("sidebar.instructorBadge")
              : t("sidebar.studentBadge")}
          </span>
        </Link>
      </div>

      {/* Students get their own menu: no academy card, no "New course". */}
      {instructor ? (
        <div className="space-y-3 px-3 pt-3">
          <Link
            href="/dashboard/academy"
            className={
              softCard +
              " hover:shadow-lifted flex items-center gap-3 p-2.5 transition-shadow"
            }
          >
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
          </Link>

          <Link
            href="/dashboard/courses/new"
            className="shadow-soft flex h-10 items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-paper transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("sidebar.newCourse")}
          </Link>
        </div>
      ) : null}

      <nav className="flex flex-1 flex-col gap-6 overflow-y-auto p-3 pt-5">
        <div className="flex flex-col gap-0.5">
          <NavRow item={HOME} active={isActive(pathname, HOME.href)} t={t} />
          {instructor
            ? null
            : STUDENT_NAV.map((item) => (
                <NavRow
                  key={item.key}
                  item={item}
                  active={isActive(pathname, item.href)}
                  t={t}
                />
              ))}
        </div>

        {instructor ? (
          <div>
            <SectionLabel>{t("sidebar.section")}</SectionLabel>
            <div className="flex flex-col gap-0.5">
              {ACADEMY_NAV.map((item) => (
                <NavRow
                  key={item.key}
                  item={item}
                  active={item.href ? isActive(pathname, item.href) : false}
                  t={t}
                />
              ))}
            </div>
          </div>
        ) : (
          // Becoming an instructor stays one click away.
          <Link
            href="/dashboard/academy"
            className="mt-auto inline-flex items-center gap-2 rounded-full px-3 py-2 text-[12px] font-semibold text-warm-800 hover:bg-paper-sunken"
          >
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("sidebar.teach")}
          </Link>
        )}

        {academy?.slug ? (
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

      <div className="relative space-y-2 overflow-hidden border-t border-border p-3">
        <div
          className="pointer-events-none absolute -end-10 top-6 h-40 w-40 rounded-full bg-warm-200/50 blur-3xl"
          aria-hidden="true"
        />
        <Link
          href={
            instructor
              ? "/dashboard/settings/general"
              : "/dashboard/settings/profile"
          }
          aria-current={
            isActive(pathname, "/dashboard/settings") ? "page" : undefined
          }
          className={
            "relative flex h-10 items-center gap-3 rounded-full px-3 text-sm font-medium transition-colors duration-200 " +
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
          <span className="flex-1 text-start">{t("sidebar.settings")}</span>
        </Link>

        <div className={softCard + " relative flex items-center gap-3 p-2.5"}>
          <Avatar
            url={photoUrl}
            name={name || email}
            className="h-9 w-9 text-[13px]"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">
              {name || email}
            </p>
            {name ? (
              <p className="truncate text-[11px] text-ink-muted">{email}</p>
            ) : null}
          </div>
        </div>
      </div>
    </aside>
  );
}
