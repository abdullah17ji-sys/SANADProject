"use client";

import Link from "next/link";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, Loader2, LogOut } from "lucide-react";
import { useState } from "react";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { useAuth } from "@/components/auth/auth-provider";

/**
 * `audience` is presentation only — it picks a greeting. It must never be used
 * to decide what the user is allowed to do.
 */
export function WelcomeCard({ audience, name }) {
  const t = useTranslations("Auth");
  const tHome = useTranslations("Home");
  const { locale } = useLocaleSwitcher();
  const isRtl = locale === "ar";
  const HomeArrow = isRtl ? ArrowLeft : ArrowRight;
  const { signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    // signOut navigates away on completion; stay disabled through it so a
    // second tap cannot fire another request.
    await signOut();
  }

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-md text-center">
 

        <div className="mt-8 rounded-2xl border border-border bg-paper-raised p-8 shadow-soft">
          <Image
            src="/logo.png"
            alt=""
            width={56}
            height={56}
            priority
            className="mx-auto h-14 w-14"
          />

          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-ink">
            {t("welcome." + audience + ".greeting")}
          </h1>

          {name ? (
            <p className="mt-1.5 text-sm font-medium text-primary">{name}</p>
          ) : null}

          <p className="mt-4 text-[15px] leading-relaxed text-ink-soft">
            {t("welcome.building")}
          </p>

          <Link
            href="/"
            className="mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-paper transition-opacity hover:opacity-90"
          >
            {t("welcome.backHome")}
            <HomeArrow className="h-4 w-4" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-border text-sm font-medium text-ink-soft transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
          >
            {signingOut ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="h-4 w-4" aria-hidden="true" />
            )}
            {t("signOut")}
          </button>
        </div>
      </div>
    </main>
  );
}
