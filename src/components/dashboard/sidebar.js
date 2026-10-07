"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Home, Building2, BookOpen, Settings, Compass, GraduationCap, MessagesSquare } from "lucide-react";

const NAV_ITEMS = [
  { key: "home", href: "/dashboard", icon: Home, enabled: true },
  // Instructor accounts don't browse or join courses as students.
  { key: "explore", href: "/dashboard/explore", icon: Compass, enabled: true, studentOnly: true },
  { key: "learning", href: "/dashboard/learning", icon: GraduationCap, enabled: true, studentOnly: true },
  { key: "academy", href: "/dashboard/academy", icon: Building2, enabled: true },
  { key: "courses", href: "/dashboard/courses", icon: BookOpen, enabled: true },
  // TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md).
  { key: "ragDemo", href: "/dashboard/rag-demo", icon: MessagesSquare, enabled: true, instructorOnly: true },
];

 
function NavRow({ item, active, t }) {
  const Icon = item.icon;
  const content = (
    <>
      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="flex-1 text-start">{t(`nav.${item.key}`)}</span>
      {!item.enabled ? (
        <span className="rounded-full bg-paper-sunken px-2 py-0.5 text-[11px] font-medium text-ink-faint">
          {t("soon")}
        </span>
      ) : null}
    </>
  );

  if (!item.enabled) {
    return (
      <div
        aria-disabled="true"
        className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-ink-muted opacity-70"
      >
        {content}
      </div>
    );
  }

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={
        "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors duration-200 " +
        (active
          ? "bg-primary text-primary-foreground"
          : "text-ink-soft hover:bg-paper-sunken hover:text-ink")
      }
    >
      {content}
    </Link>
  );
}

// "/dashboard" matches only itself; section links also match their sub-pages
// (e.g. /dashboard/courses/<id> keeps "Courses" highlighted).
function isActive(pathname, href) {
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname?.startsWith(href + "/");
}

export function DashboardSidebar({ name, email, instructor = false, mobile = false }) {
  const t = useTranslations("Dashboard");
  const pathname = usePathname();
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();

  return (
    <aside
      className={
        "w-64 shrink-0 flex-col border-e border-border bg-paper-raised " +
        (mobile ? "flex" : "hidden md:flex")
      }
    >
      <Link href="/" className="flex h-16 items-center gap-2.5 border-b border-border px-5">
        <Image src="/logo.png" alt="" width={28} height={28} className="h-7 w-7" />
        <span className="text-[15px] font-semibold tracking-tight text-ink">SANAD</span>
      </Link>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
        {NAV_ITEMS.filter((item) =>
          instructor ? !item.studentOnly : !item.instructorOnly,
        ).map((item) => (
          <NavRow key={item.key} item={item} active={isActive(pathname, item.href)} t={t} />
        ))}

        <div className="mt-2 border-t border-border pt-2">
          <div
            aria-disabled="true"
            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-ink-muted opacity-70"
          >
            <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="flex-1 text-start">{t("nav.settings")}</span>
            <span className="rounded-full bg-paper-sunken px-2 py-0.5 text-[11px] font-medium text-ink-faint">
              {t("soon")}
            </span>
          </div>
        </div>
      </nav>

      <div className="flex items-center gap-2.5 border-t border-border p-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary">
          {initial}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold leading-[18px] text-ink">
            {name || email}
          </p>
          {name ? (
            <p className="truncate text-[12px] leading-[16px] text-ink-muted">{email}</p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
