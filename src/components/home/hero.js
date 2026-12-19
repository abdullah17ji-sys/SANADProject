"use client";

import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/tag";
import { COURSE_TILES } from "@/components/courses/course-tile";
import { Price } from "@/components/courses/price";
import { cx } from "@/components/courses/ui";
import {
  AcademyAddress,
  addressDomain,
} from "@/components/home/academy-address";

// Example courses in the preview window (Figma 55:38). Illustration, not data.
const PREVIEW_COURSES = [
  { key: "c1", price: 0 },
  { key: "c2", price: 0 },
  { key: "c3", price: 199 },
];

function PreviewCourse({ course, index, t, locale }) {
  return (
    <div
      className={cx(
        "flex-col overflow-hidden rounded-2xl border border-border bg-paper-raised",
        index === 0 ? "flex" : "hidden sm:flex",
      )}
    >
      <div
        className={cx(COURSE_TILES[index % COURSE_TILES.length], "h-24 p-3")}
      >
        <Tag tone="light">{t("preview.course")}</Tag>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <p dir="auto" className="text-base leading-snug font-bold text-ink">
          {t(`preview.${course.key}Title`)}
        </p>
        <p dir="auto" className="text-sm text-ink-soft">
          {t(`preview.${course.key}Sub`)}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="text-base font-bold text-ink">
            <Price
              price={course.price}
              locale={locale}
              freeLabel={t("preview.free")}
            />
          </span>
          <span className="inline-flex min-h-8 items-center rounded-full bg-ink px-4 text-sm font-bold text-paper">
            {course.price ? t("preview.viewCourse") : t("preview.join")}
          </span>
        </div>
      </div>
    </div>
  );
}

/** A white academy window rising out of the green (Figma 55:29). Decorative. */
function AcademyPreview({ t, locale }) {
  return (
    <div
      data-preview
      aria-hidden="true"
      className="rounded-t-3xl bg-paper px-5 pt-6 pb-8 shadow-[0_-20px_60px_-20px_rgb(5_26_18/0.5)] sm:px-8 sm:pb-10"
    >
      <div className="flex items-center gap-3.5 border-b border-border pb-4">
        <span
          lang="en"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface-green text-xl font-extrabold text-white"
        >
          y
        </span>
        <span dir="ltr" lang="en" className="text-2xl font-bold text-ink">
          yourname
        </span>
        <span
          dir="ltr"
          lang="en"
          className="ms-auto hidden items-center rounded-full border border-border px-3.5 py-1 text-sm sm:inline-flex"
        >
          <b className="text-primary">yourname</b>
          <span className="text-ink-soft">.{addressDomain()}</span>
        </span>
      </div>
      <div className="grid gap-4 pt-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_17.5rem]">
        {PREVIEW_COURSES.map((course, i) => (
          <PreviewCourse
            key={course.key}
            course={course}
            index={i}
            t={t}
            locale={locale}
          />
        ))}
        <div className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-border bg-paper-raised p-5 text-center">
          <p className="text-sm text-ink-soft">{t("preview.certLabel")}</p>
          <p dir="ltr" lang="en" className="text-base font-bold text-primary">
            yourname
          </p>
          <p className="text-xl font-bold text-ink">{t("preview.certTitle")}</p>
          <p className="mt-2 text-sm text-ink-soft">{t("preview.certNote")}</p>
        </div>
      </div>
    </div>
  );
}

/** The green hero (Figma 55:3): eyebrow and giant address as the h1, then the CTA. */
export function Hero() {
  const t = useTranslations("Home.hero");
  const locale = useLocale();

  return (
    <section data-surface="green" className="bg-surface-green">
      <div className="mx-auto max-w-[1256px] px-5 pt-10 sm:px-9 lg:pt-14">
        <h1 className="@container flex flex-col items-center gap-4 text-center">
          <span className="font-body text-lg leading-normal font-normal text-on-green sm:text-xl">
            {t("eyebrow")}
          </span>{" "}
          <AcademyAddress className="justify-center text-[2.75rem] sm:text-[min(7rem,9.2cqi)]" />
        </h1>
        <div className="mt-8 flex flex-col items-start gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
          <p className="max-w-[640px] text-lg leading-[1.55] text-on-green">
            {t("description")}
          </p>
          <Button
            href="/join/instructor"
            surface="green"
            className="shrink-0 sm:min-h-15 sm:px-8 sm:text-lg"
          >
            {t("cta")}
          </Button>
        </div>
      </div>
      <div className="mx-auto mt-14 max-w-[1180px] px-3 sm:px-9 xl:px-0">
        <AcademyPreview t={t} locale={locale} />
      </div>
    </section>
  );
}
