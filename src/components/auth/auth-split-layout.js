"use client";

import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { useLocaleSwitcher } from "@/components/locale-provider";

/**
 * Two-pane auth shell: brand panel on the physical left, form on the right.
 *
 * The panel is kept on the physical left in BOTH directions. Under RTL a plain
 * flex row would put the first child on the right, so the row is reversed for
 * Arabic — the panel stays left while the text inside each pane keeps the
 * document's own direction.
 *
 * Below `lg` the decorative panel is dropped entirely rather than stacked, so
 * phones go straight to the form instead of scrolling past artwork.
 *
 * `variant` only changes the artwork and copy. It is decoration reflecting
 * which door the visitor came through, never a permission — see
 * academy-repository.js for what actually decides instructor access.
 */
const VARIANTS = {
  default: {
    bg: "bg-brand-dark",
    accent: "text-warm",
    check: "text-warm",
    washOne: "from-warm-400/25 to-orange-500/10",
    washTwo: "from-violet-500/20 to-transparent",
  },
  // Deep green, matching the "create your academy" hero button.
  instructor: {
    bg: "bg-brand-dark",
    accent: "text-warm",
    check: "text-warm",
    washOne: "from-warm-400/30 to-orange-500/10",
    washTwo: "from-emerald-400/20 to-transparent",
  },
  // Deliberately a different family from the instructor panel so the two doors
  // are distinguishable at a glance.
  student: {
    bg: "bg-[#101826]",
    accent: "text-sky-300",
    check: "text-sky-300",
    washOne: "from-sky-400/25 to-cyan-500/10",
    washTwo: "from-indigo-500/25 to-transparent",
  },
};

/**
 * `academy` ({ name, description, logoUrl, primaryColor }) turns the panel into that
 * academy's: on an academy's own site students sign in to the academy, not to SANAD.
 */
export function AuthSplitLayout({
  children,
  variant = "default",
  academy = null,
}) {
  const t = useTranslations("Auth");
  const tHome = useTranslations("Home");
  const { locale } = useLocaleSwitcher();
  const isRtl = locale === "ar";

  const theme = VARIANTS[variant] ?? VARIANTS.default;
  const key = VARIANTS[variant] ? variant : "default";
  const panel = "panels." + key;
  const points = t.raw(panel + ".points");

  return (
    <div
      className={
        "flex min-h-screen w-full " +
        (isRtl ? "lg:flex-row-reverse" : "lg:flex-row")
      }
    >
      {/* Brand panel — decorative, so it is hidden from assistive tech order
          only by virtue of being purely presentational content. */}
      <aside
        data-surface="dark"
        className={
          "relative hidden w-1/2 overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 " +
          theme.bg
        }
      >
        {/* Ambient wash, matching the landing hero */}
        <div
          aria-hidden="true"
          className={
            "pointer-events-none absolute start-[-6rem] -top-24 h-96 w-96 rounded-full bg-gradient-to-br blur-3xl " +
            theme.washOne
          }
        />
        <div
          aria-hidden="true"
          className={
            "pointer-events-none absolute end-[-4rem] bottom-[-8rem] h-96 w-96 rounded-full bg-gradient-to-br blur-3xl " +
            theme.washTwo
          }
        />

        {academy ? (
          <Link href="/" className="relative flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-white text-lg font-bold text-ink">
              {academy.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={academy.logoUrl}
                  alt=""
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                academy.name.slice(0, 1)
              )}
            </span>
            <span
              dir="auto"
              className="text-lg font-semibold tracking-tight text-white"
            >
              {academy.name}
            </span>
          </Link>
        ) : (
          <Link href="/" className="relative flex items-center gap-2.5">
            <Image
              src="/logo.png"
              alt=""
              width={36}
              height={36}
              className="h-9 w-9"
            />
            <span className="text-lg font-semibold tracking-tight text-white">
              {tHome("brand")}
            </span>
          </Link>
        )}

        {academy ? (
          <div className="relative max-w-md">
            <h2 className="text-4xl leading-tight font-semibold tracking-tight text-white">
              {t("academyPanel.headline", { academy: academy.name })}
            </h2>
            <p
              dir="auto"
              className="mt-4 text-[15px] leading-relaxed text-white/70"
            >
              {academy.description || t("academyPanel.subline")}
            </p>
            <p className="mt-6 text-sm text-white/55">
              {t("academyPanel.separate")}
            </p>
          </div>
        ) : (
          <div className="relative max-w-md">
            <h2 className="text-4xl leading-tight font-semibold tracking-tight text-white">
              {t(panel + ".headline")}{" "}
              <span className={theme.accent}>{t(panel + ".highlight")}</span>
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-white/60">
              {t(panel + ".subline")}
            </p>

            <ul className="mt-8 flex flex-col gap-3.5">
              {(Array.isArray(points) ? points : []).map((point) => (
                <li
                  key={point}
                  className="flex items-start gap-3 text-sm text-white/75"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10">
                    <Check
                      className={"h-3 w-3 " + theme.check}
                      aria-hidden="true"
                    />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="relative text-xs text-white/35">
          {academy ? t("academyPanel.footnote") : t(panel + ".footnote")}
        </p>
      </aside>

      {/* Form pane */}
      <main className="flex w-full items-center justify-center px-5 py-12 sm:px-8 lg:w-1/2">
        {children}
      </main>
    </div>
  );
}
