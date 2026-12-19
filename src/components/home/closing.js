"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { AcademyAddress } from "@/components/home/academy-address";

/** The green closing band (Figma 55:209): the address again and the same CTA. */
export function ClosingSection() {
  const t = useTranslations("Home");

  return (
    <section
      aria-labelledby="landing-closing"
      data-surface="green"
      className="bg-surface-green"
    >
      <div className="mx-auto flex max-w-[1256px] flex-col items-start gap-7 px-5 py-20 sm:px-9 lg:py-[104px]">
        <h2
          id="landing-closing"
          className="font-body text-xl leading-normal font-normal text-on-green"
        >
          {t("closing.title")}
        </h2>
        <p className="@container w-full">
          <AcademyAddress className="text-[2.5rem] sm:text-[min(5.5rem,9.2cqi)] rtl:justify-end" />
        </p>
        <div className="flex w-full flex-col items-start gap-6 lg:flex-row lg:items-center">
          <p className="flex-1 text-lg text-on-green">{t("closing.note")}</p>
          <Button
            href="/join/instructor"
            surface="green"
            className="shrink-0 sm:min-h-15 sm:px-8 sm:text-lg"
          >
            {t("hero.cta")}
          </Button>
        </div>
      </div>
    </section>
  );
}
