"use client";

import { useLocale, useTranslations } from "next-intl";
import { Sparkles, Upload, Users } from "lucide-react";
import { cx } from "@/components/courses/ui";

const STEPS = [
  { n: 1, Icon: Upload },
  { n: 2, Icon: Sparkles },
  { n: 3, Icon: Users },
];

/** "For you, the teacher": three numbered steps over a 3px ink rule (Figma 55:178). */
export function StepsSection() {
  const t = useTranslations("Home.steps");
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-GB");

  return (
    <section
      aria-labelledby="landing-steps"
      className="mx-auto w-full max-w-[1256px] px-5 py-20 sm:px-9 lg:py-28"
    >
      <p className="text-base font-semibold text-primary">{t("eyebrow")}</p>
      <h2
        id="landing-steps"
        className="mt-6 max-w-[820px] font-display text-[clamp(2.25rem,4.2vw,3.5rem)] leading-[1.05] text-ink"
      >
        {t("title")}
      </h2>
      <ol className="mt-10 grid border-t-[3px] border-ink md:grid-cols-3">
        {STEPS.map(({ n, Icon }, i) => (
          <li
            key={n}
            className={cx(
              "flex flex-col gap-3.5 border-border pt-7 pb-8 md:pb-0",
              i > 0 && "border-t md:border-s md:border-t-0 md:ps-8",
              i < STEPS.length - 1 && "md:pe-8",
            )}
          >
            <div className="flex items-end justify-between">
              <span
                aria-hidden="true"
                className="text-[4.5rem] leading-none font-light text-ink"
              >
                {nf.format(n)}
              </span>
              <Icon className="h-7 w-7 text-primary" aria-hidden="true" />
            </div>
            <h3 className="text-2xl leading-tight font-bold text-ink">
              {t(`s${n}Title`)}
            </h3>
            <p className="text-base leading-[1.55] text-ink-soft">
              {t(`s${n}Body`)}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
