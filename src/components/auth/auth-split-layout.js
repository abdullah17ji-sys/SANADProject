"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { LanguageMenu } from "@/components/home/header";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";
import { portalBarColor } from "@/lib/design/portal-color";

// The form tells the panel which step it is on, so the headline can follow it.
const AuthStepContext = createContext(null);

/** Called by the sign-in form: reports "contact" or "code" to the panel. */
export function useReportAuthStep(step) {
  const setStep = useContext(AuthStepContext);
  useEffect(() => {
    setStep?.(step);
  }, [setStep, step]);
}

const PANELS = ["default", "student", "instructor"];

/**
 * Two-pane auth shell (Figma 56:2, 56:133): a green panel with a stepped edge at
 * its inline end and the form beside it. The panel sits at the inline start, so
 * it is on the right in Arabic (56:67). Phones get a short green band instead.
 *
 * `variant` only changes the copy. It is decoration reflecting which door the
 * visitor came through, never a permission: see academy-repository.js for what
 * actually decides instructor access.
 *
 * `academy` ({ name, description, logoUrl, primaryColor }) turns the panel into
 * that academy's: on an academy's own site students sign in to the academy. Its
 * colour tints the panel only when bar text stays readable on it.
 */
export function AuthSplitLayout({
  children,
  variant = "default",
  academy = null,
}) {
  const t = useTranslations("Auth");
  const tHome = useTranslations("Home");
  const { locale, setLocale } = useLocaleSwitcher();
  const [step, setStep] = useState("contact");

  const key = PANELS.includes(variant) ? variant : "default";
  const accent = academy ? portalBarColor(academy.primaryColor) : null;
  const surface = accent ? "" : "bg-surface-green";
  const tint = accent ? { backgroundColor: accent } : undefined;
  const edgeTint = accent ? { color: accent } : undefined;

  const headline = academy
    ? t("academyPanel.headline", { academy: academy.name || tHome("brand") })
    : step === "code"
      ? t("panels.codeHeadline")
      : t(`panels.${key}.headline`);
  const subline = academy
    ? academy.description || t("academyPanel.subline")
    : t(`panels.${key}.subline`);

  return (
    <AuthStepContext.Provider value={setStep}>
      <div className="flex min-h-screen w-full flex-col lg:flex-row">
        {/* Phones and tablets: a short band with the brand, then the edge. */}
        <div data-surface="green" className="lg:hidden">
          <div style={tint} className={`${surface} px-5 pt-5 pb-3`}>
            <Brand academy={academy} />
          </div>
          <CrenellatedEdge style={edgeTint} />
        </div>

        <aside
          data-surface="green"
          className="sticky top-0 hidden h-dvh w-[44%] max-w-2xl shrink-0 lg:flex"
        >
          <div
            style={tint}
            className={`${surface} flex flex-1 flex-col justify-between p-12 text-on-green`}
          >
            <Brand academy={academy} />
            <div className="max-w-md">
              <p
                dir="auto"
                className="font-display text-5xl leading-[1.05] text-white xl:text-6xl"
              >
                {headline}
              </p>
              <p dir="auto" className="mt-5 text-lg leading-relaxed">
                {subline}
              </p>
            </div>
          </div>
          <CrenellatedEdge orientation="vertical" style={edgeTint} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col px-5 py-6 sm:px-10 lg:py-8">
          <div className="flex justify-end">
            <LanguageMenu locale={locale} setLocale={setLocale} />
          </div>
          <main className="flex flex-1 items-center justify-center py-10">
            {children}
          </main>
          <p className="text-center text-sm text-ink-muted lg:text-start">
            {t("legal")}
          </p>
        </div>
      </div>
    </AuthStepContext.Provider>
  );
}

function Brand({ academy }) {
  const tHome = useTranslations("Home");
  if (!academy) {
    return (
      <Link href="/" className="flex w-fit items-center gap-2.5 rounded-full">
        <Image
          src="/logo.png"
          alt=""
          width={32}
          height={32}
          className="h-8 w-8 brightness-0 invert"
        />
        <span className="font-display text-xl text-white">
          {tHome("brand")}
        </span>
      </Link>
    );
  }
  const name = academy.name ?? "";
  return (
    <Link href="/" className="flex w-fit items-center gap-3 rounded-full">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-lg font-bold text-surface-green">
        {academy.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={academy.logoUrl}
            alt=""
            className="h-full w-full object-contain p-1"
          />
        ) : (
          <span aria-hidden="true">{Array.from(name)[0] ?? ""}</span>
        )}
      </span>
      <span dir="auto" className="font-display text-xl text-white">
        {name || tHome("brand")}
      </span>
    </Link>
  );
}
