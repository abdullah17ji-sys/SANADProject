"use client";

import Link from "next/link";
import {
  ArrowUpLeft,
  ArrowUpRight,
  BookOpen,
  Clock,
  Flame,
  Layers,
  Play,
  Sparkles,
  Star,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";

/*
 * Hero template
 * -------------
 * Copy and mock content come from `Home.hero` in the message files, so the
 * section can be re-skinned per locale (or per tenant) without touching JSX.
 * Visual variants for the mockup course cards live in COURSE_THEMES; add a
 * theme there and reference it by index in the `courses` array.
 */

const COURSE_THEMES = [
  {
    gradient: "from-violet-500 via-violet-600 to-violet-900",
    blob: "bg-white/15",
    typeBadge: "bg-violet-100 text-violet-900",
    countBadge: "bg-white/15 text-white",
    ribbon: "bg-violet-900",
    Icon: BookOpen,
  },
  {
    gradient: "from-yellow-300 via-yellow-400 to-yellow-500",
    blob: "bg-black/10",
    typeBadge: "bg-amber-100 text-yellow-800",
    countBadge: "bg-white/15 text-yellow-950",
    ribbon: "bg-pink-500",
    Icon: Layers,
  },
  {
    gradient: "from-orange-400 via-orange-500 to-orange-600",
    blob: "bg-white/15",
    typeBadge: "bg-orange-100 text-orange-800",
    countBadge: "bg-white/15 text-white",
    ribbon: "bg-orange-800",
    Icon: Flame,
  },
];

const CARD_TILT = ["-rotate-[0.6deg]", "rotate-[0.8deg]", "-rotate-[1.2deg]"];

// Saudi riyal symbol — exact vector exported from the Figma asset, recoloured via currentColor.
function RiyalIcon({ className = "" }) {
  return (
    <svg
      viewBox="0 0 10 10"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <path d="M6.03292 8.76895C5.87488 9.11938 5.77041 9.49968 5.73039 9.89849L9.07489 9.18753C9.23293 8.83717 9.33732 8.4568 9.37742 8.05799L6.03292 8.76895Z" />
      <path d="M9.07488 7.05756C9.23293 6.7072 9.3374 6.32683 9.37742 5.92802L6.77216 6.48212V5.41694L9.0748 4.92761C9.23285 4.57725 9.3374 4.19688 9.3775 3.79807L6.77223 4.35169V0.521005C6.37303 0.745149 6.0185 1.04351 5.7303 1.39544V4.57323L4.68837 4.7947V0C4.28917 0.224065 3.93463 0.522502 3.64644 0.874435V5.01608L0.520958 5.8152V6.95467L3.6451 6.29059V7.35568L0.520958 8.04356V9.18302L3.6451 8.51894V9.89855C4.0443 9.67441 4.39884 9.37597 4.68703 9.02404V8.29772L5.72896 8.07625V8.80257C6.12817 8.57843 6.4827 8.28007 6.77089 7.92814V7.20174L9.06701 6.71382L9.07488 7.05756Z" />
    </svg>
  );
}

function Price({ value, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <RiyalIcon className="h-[10px] w-[10px]" />
      {value}
    </span>
  );
}

function CourseCard({ course, theme, tilt, buyLabel, ArrowIcon }) {
  const { Icon } = theme;
  return (
    <article
      className={`shadow-lifted flex w-[150px] shrink-0 snap-center flex-col overflow-hidden rounded-[28px] bg-paper-raised sm:w-auto ${tilt}`}
    >
      <div
        className={`relative h-36 overflow-hidden bg-gradient-to-br ${theme.gradient}`}
      >
        <span
          className={`absolute -top-7 -left-7 h-32 w-32 rounded-full ${theme.blob}`}
        />
        <span
          className={`absolute top-20 left-[71px] h-[100px] w-[100px] rounded-full ${theme.blob}`}
        />

        <div className="relative flex items-start justify-between p-3.5">
          <span
            className={`inline-flex h-5 items-center gap-1 rounded-full px-2 text-[9px] font-bold tracking-[0.1em] uppercase ${theme.typeBadge}`}
          >
            <Sparkles className="h-2.5 w-2.5" />
            {course.type}
          </span>
          <span
            className={`inline-flex h-5 items-center gap-1 rounded-full px-2 text-[9px] font-semibold ${theme.countBadge}`}
          >
            <Clock className="h-2.5 w-2.5" />
            {course.count}
          </span>
        </div>

        <div className="relative mt-[22px] flex justify-center">
          <span className="flex h-[58px] w-[58px] items-center justify-center rounded-[28px] bg-white/15 text-white">
            <Icon className="h-[25px] w-[25px]" strokeWidth={1.75} />
          </span>
          <span
            className={`shadow-soft absolute end-3.5 top-0 -rotate-6 rounded-[9px] px-2 py-0.5 text-[8px] font-bold tracking-[0.12em] whitespace-nowrap text-white uppercase ${theme.ribbon}`}
          >
            {course.ribbon}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-[18px] pt-[18px] pb-[18px]">
        <h3 className="line-clamp-2 min-h-[48px] text-[17px] leading-[1.4] font-medium tracking-tight text-ink">
          {course.title}
        </h3>
        <p className="mt-1.5 truncate text-[12.6px] leading-[1.85] text-ink-muted">
          {course.subtitle}
        </p>

        <div className="mt-3 flex items-center gap-2 text-[10px]">
          <span className="inline-flex items-center gap-1 font-semibold text-ink">
            <Star className="h-[11px] w-[11px] fill-warm text-warm" />
            {course.rating}
          </span>
          <span className="h-1 w-1 rounded-full bg-ink/20" />
          <span className="inline-flex items-center gap-1 text-ink-muted">
            <BookOpen className="h-[11px] w-[11px]" />
            {course.count}
          </span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-1 pt-4">
          <span className="inline-flex items-center gap-1">
            <Price
              value={course.price}
              className="h-[22px] rounded-[9px] bg-[#141f1b] px-1.5 text-[10.5px] font-bold text-white"
            />
            <Price
              value={course.oldPrice}
              className="text-[10px] font-semibold text-ink-muted line-through"
            />
          </span>
          <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-[#141f1b] px-2.5 text-[10.5px] font-semibold text-white">
            <ArrowIcon className="h-3 w-3" />
            {buyLabel}
          </span>
        </div>
      </div>
    </article>
  );
}

function LessonCard({ lesson }) {
  return (
    <aside className="shadow-lifted w-[270px] rounded-[28px] border border-[#141f1b]/10 bg-pink-100 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full bg-sky-500 px-2 py-0.5 text-[9px] font-bold text-white">
          {lesson.badge}
        </span>
        <span className="truncate text-[9px] font-medium text-[#6c7f78]">
          {lesson.caption}
        </span>
      </div>
      <h4 className="mt-2 text-[16px] font-medium tracking-tight text-[#141f1b]">
        {lesson.title}
      </h4>
      <ul className="mt-3 flex flex-col gap-2">
        {lesson.items.map((item, i) => (
          <li
            key={item}
            className="flex h-8 items-center gap-2 rounded-[9px] bg-white/80 px-2"
          >
            <span
              className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${
                i === 0
                  ? "bg-sky-500 text-white"
                  : "bg-[#141f1b]/10 text-[#141f1b]"
              }`}
            >
              <Play className="h-2 w-2 fill-current" />
            </span>
            <span className="truncate text-[11px] text-[#141f1b]">{item}</span>
          </li>
        ))}
      </ul>
      <span className="mt-3 flex h-7 items-center justify-center rounded-full bg-[#141f1b] text-[11px] font-semibold text-white">
        {lesson.cta}
      </span>
    </aside>
  );
}

function AcademyMockup({ mockup, buyLabel, ArrowIcon }) {
  return (
    <div className="relative w-full max-w-[600px] min-w-0">
      <div className="shadow-lifted relative overflow-hidden rounded-[28px] border border-border bg-paper-raised/90 p-6 backdrop-blur-sm">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage: "url(/hero-texture.png)",
            backgroundSize: "180px",
          }}
        />

        {/* Browser chrome */}
        <div className="relative flex items-center justify-between border-b border-border pb-3.5">
          <div className="flex items-center gap-4">
            <span className="text-[18px] font-medium text-ink">
              {mockup.title}
            </span>
            <span className="flex gap-1.5">
              <span className="h-[9px] w-[9px] rounded-full bg-green-300" />
              <span className="h-[9px] w-[9px] rounded-full bg-amber-300" />
              <span className="h-[9px] w-[9px] rounded-full bg-red-300" />
            </span>
          </div>
          <span
            className="inline-flex h-6 items-center gap-1.5 rounded-full bg-paper-sunken px-3 text-[9px] font-medium text-ink-muted"
            dir="ltr"
          >
            {mockup.domain}
            <Sparkles className="h-[11px] w-[11px] text-warm" />
          </span>
        </div>

        {/* Course cards */}
        <div className="relative -mx-6 mt-5 flex snap-x [scrollbar-width:none] gap-3 overflow-x-auto px-6 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0">
          {mockup.courses.map((course, i) => (
            <CourseCard
              key={course.title}
              course={course}
              theme={COURSE_THEMES[i % COURSE_THEMES.length]}
              tilt={CARD_TILT[i % CARD_TILT.length]}
              buyLabel={buyLabel}
              ArrowIcon={ArrowIcon}
            />
          ))}
        </div>

        {/* Tabs */}
        <div className="relative mt-5 flex gap-2 rounded-full bg-paper-sunken p-1.5">
          {mockup.tabs.map((tab, i) => (
            <span
              key={tab}
              className={`flex h-7 flex-1 items-center justify-center rounded-full text-[10px] font-medium ${
                i === mockup.activeTab
                  ? "bg-[#141f1b] text-white"
                  : "text-ink-muted"
              }`}
            >
              {tab}
            </span>
          ))}
        </div>
      </div>

      <div className="absolute start-1/2 -bottom-6 hidden -translate-x-1/2 sm:block lg:start-[-30px] lg:top-[57%] lg:bottom-auto lg:translate-x-0 rtl:translate-x-1/2 lg:rtl:translate-x-0">
        <LessonCard lesson={mockup.lesson} />
      </div>
    </div>
  );
}

export function Hero() {
  const t = useTranslations("Home.hero");
  const { locale } = useLocaleSwitcher();
  const isAr = locale === "ar";
  const ArrowIcon = isAr ? ArrowUpLeft : ArrowUpRight;
  const mockup = t.raw("mockup");

  return (
    <section className="relative isolate overflow-hidden">
      {/* Backdrop */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-warm-50 via-paper to-paper dark:from-paper dark:via-paper dark:to-paper" />
      <div className="absolute start-[44%] -top-36 -z-10 h-[450px] w-[450px] rounded-full bg-warm-200/40 blur-[58px]" />
      <div className="absolute start-0 top-[300px] -z-10 h-[378px] w-[378px] rounded-full bg-primary-soft/60 blur-[58px]" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-b from-transparent to-paper-sunken/50" />

      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pt-14 pb-24 sm:px-9 lg:grid-cols-[1fr_1.05fr] lg:gap-8 lg:pb-32">
        {/* Copy */}
        <div className="max-w-xl min-w-0">
          <h1
            className={`text-ink ${
              isAr
                ? "font-body text-[clamp(2.5rem,5.5vw,4.95rem)] leading-[1.35] font-normal tracking-[-0.005em]"
                : "text-display-1"
            }`}
          >
            {t("headline")}
            <br />
            <span className="relative inline-block">
              <span className="relative z-10">{t("highlight")}</span>
              <span className="absolute inset-x-0 bottom-[0.08em] h-[0.14em] rounded-full bg-warm/60" />
            </span>
          </h1>

          <p className="text-body-lg mt-6 max-w-[520px]">{t("description")}</p>

          <div className="mt-9 flex flex-wrap items-center gap-6">
            <Link
              href="/join/instructor"
              className="shadow-lifted hover:shadow-brand-glow inline-flex h-14 items-center gap-2.5 rounded-full bg-[#141f1b] px-7 text-base font-semibold text-white transition-all duration-200 hover:opacity-90"
            >
              <ArrowIcon className="h-4 w-4" strokeWidth={1.75} />
              {t("primaryCta")}
            </Link>
          </div>
        </div>

        {/* Product mockup */}
        <div className="flex min-w-0 justify-center lg:justify-end">
          <AcademyMockup
            mockup={mockup}
            buyLabel={mockup.buy}
            ArrowIcon={ArrowIcon}
          />
        </div>
      </div>
    </section>
  );
}
