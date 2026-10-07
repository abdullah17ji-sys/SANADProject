"use client";

/* eslint-disable @next/next/no-img-element -- logo/signature come from Storage at any size */

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BadgeCheck, Download, SearchX, ShieldAlert } from "lucide-react";
import {
  btnPrimary,
  btnSecondary,
  cx,
  formatDate,
} from "@/components/courses/ui";

/**
 * The certificate itself. "Download PDF" opens the browser's print dialog
 * ("Save as PDF"): browsers shape Arabic text correctly, PDF libraries don't.
 * Everything except the certificate is hidden when printing.
 */
export function CertificateView({ code, certificate, origin = "" }) {
  const t = useTranslations("CertificateView");
  const locale = useLocale();

  if (!certificate) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col items-center justify-center p-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-ink">
          {t("notFoundTitle")}
        </h1>
        <p className="mt-2 text-sm text-ink-soft">{t("notFoundBody")}</p>
        <p
          dir="ltr"
          className="mt-2 font-mono text-[13px] break-all text-ink-muted"
        >
          {code}
        </p>
        <Link href="/verify" className={cx(btnSecondary, "mt-6")}>
          {t("tryAnother")}
        </Link>
      </main>
    );
  }

  const revoked = certificate.status === "revoked";
  const verifyUrl = `${origin}/certificates/${certificate.code}`;

  return (
    <main className="mx-auto w-full max-w-5xl p-4 sm:p-8 print:max-w-none print:p-0">
      <style>{`@page { size: A4 landscape; margin: 0; }
@media print { html, body { background: #fff !important; } }`}</style>

      <div
        role="status"
        className={cx(
          "mb-5 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm print:hidden",
          revoked ? "bg-danger/10 text-danger" : "bg-success/10 text-success",
        )}
      >
        {revoked ? (
          <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <BadgeCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1 font-medium">
          {revoked ? t("revokedBanner") : t("validBanner")}
        </span>
        {!revoked ? (
          <button
            type="button"
            onClick={() => window.print()}
            className={btnPrimary}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {t("download")}
          </button>
        ) : null}
      </div>

      {/* id="print-root": the app's print rule (globals.css) hides everything else. */}
      <article
        id="print-root"
        aria-label={t("title")}
        className={cx(
          "shadow-soft relative mx-auto flex aspect-[1.414/1] w-full flex-col items-center justify-between overflow-hidden rounded-[2rem] border border-border bg-white p-[5%] text-center text-[#1d2a24]",
          "print:h-[210mm] print:w-[297mm] print:rounded-none print:border-0 print:shadow-none",
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[2.5%] rounded-[1.5rem] border-2 border-[#c9a45c]/70 print:rounded-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3.5%] rounded-[1.2rem] border border-[#c9a45c]/40 print:rounded-none"
        />

        <header className="relative flex flex-col items-center gap-2">
          {certificate.logoUrl ? (
            <img
              src={certificate.logoUrl}
              alt=""
              className="h-14 w-14 rounded-xl object-contain sm:h-16 sm:w-16"
            />
          ) : null}
          <p className="text-sm font-semibold tracking-wide text-[#12543e] sm:text-base">
            {certificate.academyName}
          </p>
        </header>

        <div className="relative flex flex-col items-center">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">
            {t("title")}
          </h1>
          <p className="mt-3 text-sm text-[#5b6b63] sm:mt-5 sm:text-base">
            {t("certifies")}
          </p>
          <p
            dir="auto"
            className="mt-2 border-b-2 border-[#c9a45c]/60 px-6 pb-2 text-2xl font-semibold sm:mt-3 sm:text-4xl"
          >
            {certificate.studentName || "—"}
          </p>
          <p className="mt-3 text-sm text-[#5b6b63] sm:mt-5 sm:text-base">
            {t("completed")}
          </p>
          <p dir="auto" className="mt-1 text-lg font-semibold sm:text-2xl">
            {certificate.courseTitle}
          </p>
        </div>

        <footer className="relative grid w-full grid-cols-3 items-end gap-4 text-[11px] sm:text-sm">
          <div className="flex flex-col items-center">
            <p className="font-semibold">
              {formatDate(certificate.issueDate, locale)}
            </p>
            <p className="mt-1 border-t border-[#1d2a24]/30 pt-1 text-[#5b6b63]">
              {t("issued")}
            </p>
          </div>
          <div className="flex flex-col items-center">
            {revoked ? (
              <span className="rounded-full border-2 border-danger px-3 py-1 text-xs font-bold tracking-widest text-danger uppercase">
                {t("revokedStamp")}
              </span>
            ) : (
              <BadgeCheck
                className="h-10 w-10 text-[#c9a45c]"
                aria-hidden="true"
              />
            )}
          </div>
          <div className="flex flex-col items-center">
            {certificate.signatureUrl ? (
              <img
                src={certificate.signatureUrl}
                alt=""
                className="h-10 max-w-[70%] object-contain sm:h-14"
              />
            ) : null}
            <p dir="auto" className="font-semibold">
              {certificate.instructorName}
            </p>
            <p className="mt-1 border-t border-[#1d2a24]/30 pt-1 text-[#5b6b63]">
              {t("instructor")}
            </p>
          </div>
        </footer>

        <p className="relative mt-3 text-[10px] text-[#5b6b63] sm:text-xs">
          {t("verifyAt")}{" "}
          <span dir="ltr" className="font-mono">
            {verifyUrl}
          </span>
        </p>
      </article>

      {!revoked ? (
        <p className="mt-4 text-center text-[12px] text-ink-muted print:hidden">
          {t("printHint")}
        </p>
      ) : null}
    </main>
  );
}
