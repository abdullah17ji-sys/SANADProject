"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, ExternalLink } from "lucide-react";
import { AcademyForm } from "@/components/academy/academy-form";
import { useAcademyLinks } from "@/components/academy/site-root-provider";
import { SettingsShell } from "@/components/settings/settings-shell";
import { SectionHead } from "@/components/ui/section-head";
import { Tag } from "@/components/ui/tag";

/**
 * Branding (logo, cover, colour). It renders inside the settings shell, so the
 * settings side nav is the one place that lists the academy pages (review M1).
 */
export function AcademyView({ academy, stats, siteHost }) {
  const t = useTranslations("Academy");

  if (!academy) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
        <h1 className="font-display text-4xl leading-tight text-ink">
          {t("createTitle")}
        </h1>
        <p className="mt-2 text-base text-ink-soft">{t("createSubtitle")}</p>
        <div className="mt-6">
          <AcademyForm academy={null} siteOrigin={siteHost} />
        </div>
      </div>
    );
  }

  return (
    <SettingsShell instructor>
      <div className="space-y-8">
        <Preview t={t} academy={academy} stats={stats} />
        <section className="space-y-4">
          <SectionHead
            title={t("page.detailsTitle")}
            meta={t("page.detailsBody")}
          />
          <AcademyForm academy={academy} siteOrigin={siteHost} />
        </section>
      </div>
    </SettingsShell>
  );
}

/** How the academy looks to students: cover, logo, name, link and counts. */
function Preview({ t, academy, stats }) {
  const { academyUrl, academyLabel } = useAcademyLinks();
  return (
    <section
      aria-labelledby="academy-preview-name"
      className="overflow-hidden rounded-3xl border border-border bg-paper-raised"
    >
      <div className="relative h-36 w-full overflow-hidden bg-surface-green sm:h-44">
        {academy.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={academy.coverUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : null}
      </div>

      <div className="relative -mt-10 flex flex-col gap-6 px-6 pb-6 sm:px-8 sm:pb-8 md:flex-row md:items-end md:gap-8">
        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-paper-raised bg-paper-raised font-display text-2xl text-ink sm:h-24 sm:w-24">
          {academy.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={academy.logoUrl}
              alt={academy.name}
              className="h-full w-full object-cover"
            />
          ) : (
            academy.name.charAt(0).toUpperCase()
          )}
        </div>

        <div className="min-w-0 flex-1">
          <Tag tone={academy.visible ? "green" : "gold"}>
            {academy.visible ? t("page.public") : t("page.private")}
          </Tag>
          <h2
            id="academy-preview-name"
            dir="auto"
            className="mt-2 font-display text-2xl leading-tight break-words text-ink sm:text-3xl"
          >
            {academy.name}
          </h2>
          {academy.tagline ? (
            <p
              dir="auto"
              className="mt-1 text-base font-semibold break-words text-gold-text"
            >
              {academy.tagline}
            </p>
          ) : null}
          <p className="mt-2 text-sm text-ink-muted">
            {stats.courses} {t("page.courses")} - {stats.published}{" "}
            {t("page.published")} - {stats.students} {t("page.students")}
          </p>
        </div>
      </div>

      {academy.slug ? (
        <div className="flex flex-wrap items-end gap-3 border-t border-border px-6 py-4 sm:px-8">
          <CopyField t={t} slug={academy.slug} label={academyLabel} />
          <a
            href={academyUrl(academy.slug)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
          >
            {t("page.visit")}
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      ) : null}
    </section>
  );
}

function CopyField({ t, slug, label }) {
  const { academyUrl } = useAcademyLinks();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(
        new URL(academyUrl(slug), window.location.origin).href,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is still visible and selectable.
    }
  }

  return (
    <div className="min-w-0 flex-1">
      <p className="mb-1 text-sm font-bold text-ink-muted">
        {t("page.publicLink")}
      </p>
      <div
        className="flex min-h-11 items-center gap-2 rounded-lg border border-border-strong bg-paper-sunken py-1 ps-3 pe-1"
        dir="ltr"
      >
        <span className="min-w-0 flex-1 truncate font-mono text-sm text-ink-soft">
          {label(slug)}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={t("page.copy")}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-paper-raised hover:text-ink"
        >
          {copied ? (
            <Check className="h-4 w-4 text-success" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
