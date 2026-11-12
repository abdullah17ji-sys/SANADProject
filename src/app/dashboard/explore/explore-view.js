"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Search, Compass, CheckCircle2, Wrench } from "lucide-react";
import { btnPrimary, card, cx, input } from "@/components/courses/ui";
import { Price } from "@/components/courses/price";

export function ExploreView({ courses, query }) {
  const t = useTranslations("Learning");
  const tc = useTranslations("Courses");
  const locale = useLocale();

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">
        {t("explore.title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{t("explore.subtitle")}</p>

      {/* Plain GET form: works without JavaScript and keeps the query in the URL. */}
      <form
        action="/dashboard/explore"
        method="get"
        role="search"
        className="mt-6 flex gap-2"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-faint"
            aria-hidden="true"
          />
          <input
            type="search"
            name="q"
            defaultValue={query}
            maxLength={80}
            placeholder={t("explore.searchPlaceholder")}
            aria-label={t("explore.searchPlaceholder")}
            className={cx(input, "h-11 ps-9")}
          />
        </div>
        <button type="submit" className={btnPrimary}>
          {t("explore.search")}
        </button>
      </form>

      {courses.length === 0 ? (
        <div
          className={cx(
            card,
            "mt-6 flex flex-col items-center py-12 text-center",
          )}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Compass className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm text-ink-soft">
            {query ? t("explore.noResults", { query }) : t("explore.empty")}
          </p>
          {query ? (
            <Link
              href="/dashboard/explore"
              className="mt-3 text-sm font-medium text-primary hover:underline"
            >
              {t("explore.clear")}
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <li key={c.id}>
              <Link
                // Joined courses open straight into their lessons; others show the overview to join.
                href={
                  c.isEnrolled
                    ? `/dashboard/learning/${c.id}`
                    : `/dashboard/explore/${c.id}`
                }
                className={cx(
                  card,
                  "flex h-full flex-col transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary",
                )}
              >
                <p className="truncate text-[12px] font-medium text-ink-muted">
                  {[c.academyName, c.category].filter(Boolean).join(" · ")}
                </p>
                <h2 className="mt-1 text-[15px] leading-snug font-semibold break-words text-ink">
                  {c.title}
                </h2>
                {c.description ? (
                  <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-soft">
                    {c.description}
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-4 text-[12px]">
                  <span className="font-semibold text-ink">
                    <Price
                      price={c.price}
                      locale={locale}
                      freeLabel={tc("list.free")}
                    />
                  </span>
                  {c.isEnrolled ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 font-semibold text-success">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {t("badges.enrolled")}
                    </span>
                  ) : null}
                  {c.isOwner ? (
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 font-semibold text-primary">
                      {t("badges.yours")}
                    </span>
                  ) : null}
                  {c.maintenance ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-paper-sunken px-2 py-0.5 font-medium text-ink-soft">
                      <Wrench className="h-3 w-3" aria-hidden="true" />
                      {t("badges.maintenance")}
                    </span>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
