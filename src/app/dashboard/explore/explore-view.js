"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, Check, Compass, Search, Wrench } from "lucide-react";
import { CourseTileArt } from "@/components/courses/course-tile";
import { Price } from "@/components/courses/price";
import { cx, input } from "@/components/courses/ui";
import { BandTitle, StudentBand } from "@/components/dashboard/student-band";
import { Button } from "@/components/ui/button";
import { EmptyCard } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";

/** Explore (69:2 / 69:151): the band, a search, then course tiles. */
export function ExploreView({ courses, query }) {
  const t = useTranslations("Learning");
  const tc = useTranslations("Courses");
  const locale = useLocale();

  return (
    <div className="w-full">
      <StudentBand>
        <BandTitle>{t("explore.title")}</BandTitle>
        <p className="mt-3 text-lg text-on-green">{t("explore.subtitle")}</p>
      </StudentBand>

      <div className="mx-auto w-full max-w-7xl space-y-8 p-4 sm:p-8">
        {/* Plain GET form: works without JavaScript and keeps the query in the URL. */}
        <form
          action="/dashboard/explore"
          method="get"
          role="search"
          className="flex max-w-xl gap-2"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute inset-y-0 start-4 my-auto h-5 w-5 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              defaultValue={query}
              maxLength={80}
              placeholder={t("explore.searchPlaceholder")}
              aria-label={t("explore.searchPlaceholder")}
              className={cx(input, "min-h-11 rounded-full ps-11")}
            />
          </div>
          <Button type="submit" kind="green">
            {t("explore.search")}
          </Button>
        </form>

        {courses.length === 0 ? (
          <EmptyCard
            as="h2"
            icon={Compass}
            title={
              query ? t("explore.noResults", { query }) : t("explore.empty")
            }
            action={
              query ? (
                <Button kind="outline" href="/dashboard/explore">
                  {t("explore.clear")}
                </Button>
              ) : null
            }
          />
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {courses.map((c, i) => (
              <li
                key={c.id}
                className="relative flex flex-col overflow-hidden rounded-3xl border border-border bg-paper-raised"
              >
                <CourseTileArt course={c} index={i} className="h-36">
                  <span className="flex flex-wrap gap-2">
                    {c.isEnrolled ? (
                      <Tag tone="light">
                        <Check className="h-4 w-4" aria-hidden="true" />
                        {t("badges.enrolled")}
                      </Tag>
                    ) : null}
                    {c.isOwner ? (
                      <Tag tone="light">{t("badges.yours")}</Tag>
                    ) : null}
                    {c.maintenance ? (
                      <Tag tone="light">
                        <Wrench className="h-4 w-4" aria-hidden="true" />
                        {t("badges.maintenance")}
                      </Tag>
                    ) : null}
                  </span>
                </CourseTileArt>
                <div className="flex flex-1 flex-col gap-3 p-5">
                  {[c.academyName, c.category].some(Boolean) ? (
                    <p dir="auto" className="truncate text-sm text-ink-muted">
                      {[c.academyName, c.category].filter(Boolean).join(" - ")}
                    </p>
                  ) : null}
                  <h2
                    dir="auto"
                    className="text-xl leading-snug font-bold break-words text-ink"
                  >
                    {/* Joined courses open straight into their lessons; others show the overview to join. The link covers the card. */}
                    <Link
                      href={
                        c.isEnrolled
                          ? `/dashboard/learning/${c.id}`
                          : `/dashboard/explore/${c.id}`
                      }
                      className="underline-offset-4 after:absolute after:inset-0 after:rounded-3xl hover:underline"
                    >
                      {c.title}
                    </Link>
                  </h2>
                  {c.description ? (
                    <p
                      dir="auto"
                      className="line-clamp-3 text-base leading-relaxed text-ink-soft"
                    >
                      {c.description}
                    </p>
                  ) : null}
                  <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
                    <span className="text-lg font-bold text-ink">
                      <Price
                        price={c.price}
                        locale={locale}
                        freeLabel={tc("list.free")}
                      />
                    </span>
                    <ArrowRight
                      className="h-5 w-5 text-ink rtl:-scale-x-100"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
