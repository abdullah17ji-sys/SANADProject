"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Building2 } from "lucide-react";
import { useAcademyLinks } from "@/components/academy/site-root-provider";

/**
 * SANAD's dashboard for an account that studies but doesn't teach. Learning happens on each
 * academy's own site (with its own sign-in), so this page is a list of doors.
 */
export function AcademiesHub({ name, academies }) {
  const { academyUrl, academyLabel } = useAcademyLinks();
  const t = useTranslations("AcademiesHub");
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-8">
      <h1 className="font-display text-4xl leading-tight text-ink">
        {name ? t("titleNamed", { name }) : t("title")}
      </h1>
      <p className="mt-2 max-w-prose text-[15px] leading-relaxed text-ink-soft">
        {t("body")}
      </p>

      {academies.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-border px-6 py-12 text-center">
          <Building2
            className="mx-auto h-6 w-6 text-ink-faint"
            aria-hidden="true"
          />
          <p className="mt-3 font-semibold text-ink">{t("emptyTitle")}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">
            {t("emptyBody")}
          </p>
        </div>
      ) : (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {academies.map((a) => (
            <li key={a.id}>
              <a
                href={`${academyUrl(a.slug)}/dashboard`}
                className="group flex items-center gap-4 rounded-2xl border border-border bg-paper-raised p-4 transition-colors hover:border-ink/30"
              >
                <span
                  className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl text-lg font-bold text-white"
                  style={{
                    background:
                      a.primaryColor && a.primaryColor !== "#ffffff"
                        ? a.primaryColor
                        : "hsl(var(--primary))",
                  }}
                >
                  {a.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={a.logoUrl}
                      alt=""
                      className="h-full w-full bg-white object-contain p-1"
                    />
                  ) : (
                    a.name.slice(0, 1)
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    dir="auto"
                    className="block truncate font-semibold text-ink"
                  >
                    {a.name}
                  </span>
                  <span
                    dir="ltr"
                    className="block truncate text-[12px] text-ink-muted"
                  >
                    {academyLabel(a.slug)}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-ink-soft">
                    {t("courses", { count: a.courseCount })}
                  </span>
                </span>
                <ArrowUpRight
                  className="h-4 w-4 shrink-0 text-ink-faint transition-colors group-hover:text-ink rtl:-scale-x-100"
                  aria-hidden="true"
                />
              </a>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-10 rounded-2xl bg-paper-sunken px-5 py-4 text-sm text-ink-soft">
        {t("teachPrompt")}{" "}
        <Link
          href="/dashboard/academy"
          className="font-semibold text-primary hover:underline"
        >
          {t("teachLink")}
        </Link>
      </div>
    </div>
  );
}
