"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  MessageSquare,
  Scale,
  Settings2,
  UsersRound,
  Wrench,
} from "lucide-react";
import { AcademyForm } from "@/components/academy/academy-form";
import { cx } from "@/components/courses/ui";
import { useAcademyLinks } from "@/components/academy/site-root-provider";

const QUICK_LINKS = [
  { key: "general", icon: Settings2, href: "/dashboard/settings/general" },
  { key: "contact", icon: MessageSquare, href: "/dashboard/settings/contact" },
  { key: "legal", icon: Scale, href: "/dashboard/settings/policies" },
  { key: "maintenance", icon: Wrench, href: "/dashboard/settings/maintenance" },
  { key: "team", icon: UsersRound, href: "/dashboard/settings/team" },
];

export function AcademyView({ academy, stats, siteHost }) {
  const t = useTranslations("Academy");

  if (!academy) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {t("createTitle")}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">{t("createSubtitle")}</p>
        <div className="mt-6">
          <AcademyForm academy={null} siteOrigin={siteHost} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 p-4 sm:p-8">
      <PageHeader t={t} academy={academy} />
      <Hero t={t} academy={academy} stats={stats} />

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-warm-50 text-warm-800 ring-1 ring-warm-200/60">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-xl text-ink">
              {t("page.detailsTitle")}
            </h2>
            <p className="text-sm text-ink-muted">{t("page.detailsBody")}</p>
          </div>
        </div>
        <AcademyForm academy={academy} siteOrigin={siteHost} />
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-xl text-ink">
              {t("page.advancedTitle")}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t("page.advancedBody")}
            </p>
          </div>
          <Link
            href="/dashboard/settings/general"
            className="inline-flex items-center gap-1 text-xs font-semibold text-ink-soft transition-colors hover:text-ink"
          >
            {t("page.allSettings")}
            <ArrowUpRight
              className="h-3 w-3 rtl:-rotate-90"
              aria-hidden="true"
            />
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_LINKS.map(({ key, icon: Icon, href }) => (
            <QuickLink key={key} href={href} icon={Icon} k={key} />
          ))}
        </div>
      </section>
    </div>
  );
}

function PageHeader({ t, academy }) {
  const { academyUrl } = useAcademyLinks();
  return (
    <header className="space-y-4">
      <nav
        aria-label={t("page.breadcrumb")}
        className="flex items-center gap-1 text-xs text-ink-muted"
      >
        <Link
          href="/dashboard"
          className="rounded-lg px-1.5 py-0.5 hover:text-ink"
        >
          {t("page.home")}
        </Link>
        <ChevronRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
        <span className="px-1.5 font-medium text-ink">
          {t("page.myAcademy")}
        </span>
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-warm-700 uppercase">
            <Building2 className="h-3 w-3" aria-hidden="true" />
            {t("page.eyebrow")}
          </span>
          <h1 className="mt-2 font-display text-4xl text-ink sm:text-[40px]">
            {t("page.manage")}{" "}
            <span className="relative inline-block font-sans">
              {t("page.myAcademy")}
              <span
                className="absolute inset-x-0 bottom-1 -z-10 h-2 rounded-full bg-warm-300/60"
                aria-hidden="true"
              />
            </span>
          </h1>
          <p className="mt-3 text-base text-ink-soft">
            {t("page.description")}
          </p>
        </div>
        {academy.slug ? (
          <a
            href={academyUrl(academy.slug)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-paper transition-opacity hover:opacity-90"
          >
            {t("page.visit")}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : null}
      </div>
    </header>
  );
}

function Hero({ t, academy, stats }) {
  const { academyLabel } = useAcademyLinks();
  return (
    <section className="shadow-lifted relative overflow-hidden rounded-[1.75rem] border border-border bg-paper-raised">
      <div className="relative h-40 w-full overflow-hidden bg-gradient-to-br from-warm-200 via-warm-100 to-warm-300 sm:h-48">
        {academy.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={academy.coverUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <>
            <div className="pointer-events-none absolute end-10 -top-20 h-48 w-48 rounded-full bg-warm-400/40 blur-3xl" />
            <div className="pointer-events-none absolute start-10 -bottom-20 h-48 w-48 rounded-full bg-primary-soft/40 blur-3xl" />
          </>
        )}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-paper-raised to-transparent" />
      </div>

      <div className="relative -mt-10 flex flex-col gap-6 px-6 pb-6 sm:px-8 sm:pb-8 md:flex-row md:items-end md:gap-8">
        <div className="shadow-lifted relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-paper-raised bg-paper-raised text-2xl font-bold text-ink sm:h-24 sm:w-24">
          {academy.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={academy.logoUrl}
              alt={academy.name}
              className="h-full w-full object-cover"
            />
          ) : (
            academy.name.charAt(0).toUpperCase()
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cx(
                "inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.14em] uppercase ring-1",
                academy.visible
                  ? "bg-primary-soft text-primary ring-primary/20"
                  : "bg-warm-50 text-warm-800 ring-warm-200/60",
              )}
            >
              {academy.visible ? t("page.public") : t("page.private")}
            </span>
            {academy.slug ? (
              <span className="font-mono text-[11px] text-ink-muted" dir="ltr">
                {academyLabel(academy.slug)}
              </span>
            ) : null}
          </div>
          <h2 className="mt-2 font-display text-2xl leading-tight break-words text-ink sm:text-3xl">
            {academy.name}
          </h2>
          {academy.tagline ? (
            <p className="mt-1 text-sm font-medium break-words text-warm-800">
              {academy.tagline}
            </p>
          ) : null}
          {academy.description ? (
            <p className="mt-2 line-clamp-2 max-w-2xl text-sm break-words text-ink-soft">
              {academy.description}
            </p>
          ) : null}
        </div>

        <div className="flex min-w-0 shrink-0 flex-col gap-3 md:w-80">
          {academy.slug ? <CopyField t={t} slug={academy.slug} /> : null}
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-warm-50/40 p-2 text-center">
            <HeroStat value={stats.courses} label={t("page.courses")} />
            <HeroStat
              value={stats.published}
              label={t("page.published")}
              tone="primary"
            />
            <HeroStat value={stats.students} label={t("page.students")} />
          </div>
        </div>
      </div>
    </section>
  );
}

function CopyField({ t, slug }) {
  const { academyUrl, academyLabel } = useAcademyLinks();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(
        new URL(academyUrl(slug), window.location.origin).href,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is still visible and selectable.
    }
  }

  return (
    <div>
      <p className="mb-1 text-[10px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
        {t("page.publicLink")}
      </p>
      <div
        className="flex items-center gap-2 rounded-xl border border-border bg-paper-sunken/50 py-1 ps-3 pe-1"
        dir="ltr"
      >
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-soft">
          {academyLabel(slug)}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={t("page.copy")}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-paper-sunken hover:text-ink"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-success" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

function HeroStat({ value, label, tone }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-lg bg-paper-raised px-2 py-2 ring-1 ring-border/60">
      <BookOpen
        className={cx(
          "h-3 w-3",
          tone === "primary" ? "text-primary" : "text-warm-800",
        )}
        strokeWidth={2.5}
        aria-hidden="true"
      />
      <span className="font-display text-lg leading-none text-ink tabular-nums">
        {value}
      </span>
      <span className="text-[10px] text-ink-muted">{label}</span>
    </div>
  );
}

function QuickLink({ href, icon: Icon, k }) {
  const t = useTranslations("Settings.nav");
  return (
    <Link
      href={href}
      className="group shadow-soft hover:shadow-lifted relative overflow-hidden rounded-2xl border border-border bg-paper-raised p-5 transition-all hover:-translate-y-0.5 hover:border-warm-300"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warm-50 text-warm-800 ring-1 ring-warm-200/60 transition-colors group-hover:bg-warm-100">
          <Icon className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{t(`${k}.title`)}</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            {t(`${k}.hint`)}
          </p>
        </div>
        <ArrowUpRight
          className="h-3.5 w-3.5 shrink-0 text-ink-muted transition-all group-hover:-translate-y-0.5 group-hover:text-ink rtl:-rotate-90"
          strokeWidth={2.5}
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
