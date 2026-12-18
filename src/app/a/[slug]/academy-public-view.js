"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Award, BookOpen, Check, EyeOff, Wrench } from "lucide-react";
import { LanguageMenu } from "@/components/home/header";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { iconButtonClass } from "@/components/dashboard/shell-controls";
import { Price } from "@/components/courses/price";
import { cx } from "@/components/courses/ui";
import { Button } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/section-head";
import { Tag } from "@/components/ui/tag";
import { portalBarColor } from "@/lib/design/portal-color";
import { tileWord } from "@/lib/academies/tile-word";

// Course tiles rotate through the brand's deep fills; white text reads on all.
// The gold-brown is fixed: the gold-text token turns light in dark mode.
const TILES = ["bg-surface-green", "bg-green-deep", "bg-[#914512]"];

/**
 * The public academy page (Figma 56:254): a green band with the academy's name
 * over a gold rule, its courses in a white panel that overlaps the band, and a
 * note on certificates. The academy's colour tints the band only when its text
 * stays readable; otherwise it is SANAD green.
 */
export function AcademyPublicView({
  academy,
  joinHref = null,
  loginHref,
  coursesBase,
}) {
  const t = useTranslations("Academy.public");
  const tc = useTranslations("Courses");
  const locale = useLocale();
  const { setLocale } = useLocaleSwitcher();
  const accent = portalBarColor(academy.primaryColor);
  const name = academy.name ?? "";
  const courses = academy.courses ?? [];
  const free = courses.filter((c) => !c.price).length;

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <div
        data-surface="green"
        style={accent ? { backgroundColor: accent } : undefined}
        className={cx(accent ? "" : "bg-surface-green", "text-on-green")}
      >
        <header className="mx-auto flex w-full max-w-6xl items-center gap-3 px-5 py-5 sm:px-8">
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-lg font-bold text-surface-green">
              {academy.logoUrl ? (
                <Image
                  src={academy.logoUrl}
                  alt=""
                  width={44}
                  height={44}
                  unoptimized
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <span aria-hidden="true">{Array.from(name)[0] ?? ""}</span>
              )}
            </span>
            <span
              dir="auto"
              className="truncate font-display text-lg text-white"
            >
              {name}
            </span>
          </span>
          <LanguageMenu
            locale={locale}
            setLocale={setLocale}
            triggerClassName={iconButtonClass("green")}
          />
          {joinHref ? (
            <Link
              href={loginHref}
              className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-base font-bold text-surface-green transition-colors hover:bg-on-green"
            >
              {t("signIn")}
            </Link>
          ) : null}
        </header>

        <div className="mx-auto w-full max-w-6xl px-5 pt-6 pb-40 sm:px-8 sm:pt-10">
          <p className="text-base">{t("onSanad")}</p>
          <h1
            dir="auto"
            className="mt-3 w-fit max-w-full border-b-4 border-warm pb-3 font-display text-5xl break-words text-white sm:text-7xl"
          >
            {name}
          </h1>
          <div className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            {academy.description ? (
              <p
                dir="auto"
                className="max-w-xl text-lg leading-relaxed whitespace-pre-line"
              >
                {academy.description}
              </p>
            ) : (
              <span />
            )}
            <dl className="flex gap-10">
              <Stat value={courses.length} label={t("statCourses")} />
              <Stat value={free} label={t("statFree")} />
            </dl>
          </div>
          {academy.coverUrl ? (
            <div className="relative mt-10 aspect-[4/1] max-h-72 w-full overflow-hidden rounded-3xl">
              <Image
                src={academy.coverUrl}
                alt=""
                fill
                priority
                unoptimized
                sizes="100vw"
                className="object-cover"
              />
            </div>
          ) : null}
        </div>
      </div>

      <main className="mx-auto -mt-28 w-full max-w-6xl flex-1 px-5 pb-16 sm:px-8">
        {academy.mode === "preview" ? (
          <Notice icon={EyeOff}>
            <p className="font-bold">{t("previewTitle")}</p>
            <p className="mt-1 text-ink-soft">{t("previewBody")}</p>
            <Link
              href="/dashboard/academy"
              className="mt-2 inline-flex min-h-6 items-center font-bold text-primary underline-offset-4 hover:underline"
            >
              {t("settings")}
            </Link>
          </Notice>
        ) : null}
        {academy.maintenance ? (
          <Notice icon={Wrench}>
            <p>{t("maintenance")}</p>
          </Notice>
        ) : null}

        <section className="shadow-soft rounded-3xl bg-paper-raised p-5 sm:p-8">
          <SectionHead
            title={t("courses")}
            meta={t("coursesMeta", { count: courses.length, free })}
          />
          {courses.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center">
              <BookOpen className="h-6 w-6 text-ink-muted" aria-hidden="true" />
              <p className="mt-3 text-base text-ink-soft">{t("noCourses")}</p>
            </div>
          ) : (
            <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map((c, i) => (
                <CourseCard
                  key={c.id}
                  course={c}
                  tile={TILES[i % TILES.length]}
                  href={`${coursesBase}/${c.id}`}
                  locale={locale}
                  freeLabel={tc("list.free")}
                  t={t}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="mt-16 grid items-center gap-10 lg:grid-cols-[1fr_auto]">
          <div className="max-w-xl">
            <h2 className="font-display text-4xl text-ink">{t("certTitle")}</h2>
            <p className="mt-4 text-lg text-ink-soft">{t("certBody")}</p>
          </div>
          <SampleCertificate t={t} course={courses[0]?.title} />
        </section>
      </main>

      <footer className="bg-paper-sunken">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-5 py-6 text-sm text-ink-soft sm:px-8">
          <Image
            src="/logo.png"
            alt=""
            width={24}
            height={24}
            className="h-6 w-6"
          />
          <span>{t("runsOn")}</span>
        </div>
      </footer>
    </div>
  );
}

function Stat({ value, label }) {
  return (
    <div className="flex flex-col">
      <dt className="mt-1 text-sm">{label}</dt>
      <dd className="order-first font-display text-5xl leading-none text-white tabular-nums sm:text-6xl">
        {value}
      </dd>
    </div>
  );
}

function Notice({ icon: Icon, children }) {
  return (
    <div
      role="status"
      className="mb-5 flex items-start gap-3 rounded-3xl border-2 border-warm bg-warm-50 p-5 text-base text-ink"
    >
      <Icon
        className="mt-0.5 h-5 w-5 shrink-0 text-gold-text"
        aria-hidden="true"
      />
      <div>{children}</div>
    </div>
  );
}

function CourseCard({ course, tile, href, locale, freeLabel, t }) {
  const word = tileWord(course);
  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-border bg-paper">
      <div
        data-surface="green"
        className={cx(tile, "flex h-36 flex-col justify-between p-4")}
      >
        {course.category ? (
          <Tag tone="light" className="w-fit max-w-full truncate">
            {course.category}
          </Tag>
        ) : (
          <span />
        )}
        <span
          aria-hidden="true"
          dir="auto"
          className="truncate font-display text-5xl leading-none text-white"
        >
          {word}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 dir="auto" className="text-lg font-bold break-words text-ink">
          {course.title}
        </h3>
        {course.description ? (
          <p dir="auto" className="mt-2 line-clamp-2 text-sm text-ink-soft">
            {course.description}
          </p>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span className="text-base font-bold text-ink">
            <Price price={course.price} locale={locale} freeLabel={freeLabel} />
          </span>
          <Button kind="dark" href={href} className="px-5">
            {course.price ? t("viewCourse") : t("joinFree")}
          </Button>
        </div>
      </div>
    </li>
  );
}

function SampleCertificate({ t, course }) {
  return (
    <figure className="relative w-full max-w-md rounded-3xl border-2 border-warm bg-paper p-6 text-center lg:w-[26rem]">
      <span className="absolute start-6 -top-3 rounded-full bg-ink px-3 py-0.5 text-sm font-bold text-paper">
        {t("certSample")}
      </span>
      <Award className="mx-auto h-7 w-7 text-gold-text" aria-hidden="true" />
      <p className="mt-2 text-sm font-bold text-gold-text">
        {t("certHeading")}
      </p>
      <p className="mt-2 font-display text-3xl text-ink">{t("certName")}</p>
      {course ? (
        <p dir="auto" className="mt-1 text-base text-ink-soft">
          {course}
        </p>
      ) : null}
      <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-sm text-ink-soft">
        <span>{t("certIssued")}</span>
        <span className="inline-flex items-center gap-1 font-bold text-primary">
          <Check className="h-4 w-4" aria-hidden="true" />
          {t("certVerify")}
        </span>
      </div>
    </figure>
  );
}
