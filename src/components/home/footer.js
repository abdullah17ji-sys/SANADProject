"use client";

import Image from "next/image";
import Link from "next/link";
import { Mail, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { SiInstagram, SiX, SiYoutube } from "@icons-pack/react-simple-icons";

/*
 * Footer template
 * ---------------
 * Link groups, newsletter copy and social labels come from `Home.footer` in the
 * message files. Social destinations live in SOCIAL_LINKS; swap the hrefs there.
 */

const SOCIAL_LINKS = [
  { key: "youtube", href: "https://youtube.com", Icon: SiYoutube },
  { key: "instagram", href: "https://instagram.com", Icon: SiInstagram },
  { key: "x", href: "https://x.com", Icon: SiX },
];

function Eyebrow({ children, className = "" }) {
  return (
    <p className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${className}`}>{children}</p>
  );
}

function NewsletterForm({ copy }) {
  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="flex h-12 w-full max-w-[448px] items-center gap-2 rounded-full border border-ink/10 bg-paper-raised p-1.5 shadow-soft"
    >
      <label className="flex min-w-0 flex-1 items-center gap-2 px-3">
        <Mail className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
        <input
          type="email"
          name="email"
          placeholder={copy.placeholder}
          className="w-full min-w-0 bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      <button
        type="submit"
        className="h-9 shrink-0 rounded-full bg-[#141f1b] px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
      >
        {copy.submit}
      </button>
    </form>
  );
}

export function Footer() {
  const t = useTranslations("Home");
  const { locale } = useLocaleSwitcher();
  const groups = t.raw("footer.groups");
  const newsletter = t.raw("footer.newsletter");
  const year = new Date().getFullYear();

  return (
    <footer className="relative isolate overflow-hidden bg-paper-sunken">
      <div className="absolute -top-[72px] end-[-144px] -z-10 h-[260px] w-[260px] rounded-full bg-warm-200/40 blur-[58px]" />
      <div className="absolute start-[-144px] top-[340px] -z-10 h-72 w-72 rounded-full bg-primary-soft/40 blur-[58px]" />

      <div className="mx-auto max-w-6xl px-5 sm:px-9">
        {/* Brand + newsletter */}
        <div className="flex flex-col gap-10 border-b border-ink/10 pb-12 pt-16 lg:flex-row lg:items-end lg:justify-between lg:pt-[72px]">
          <div className="flex flex-col items-start gap-4">
            <Link href="/" className="flex h-11 items-center gap-2.5">
              <Image src="/logo.png" alt="" width={44} height={44} className="h-11 w-11" />
              <span
                className={
                  locale === "ar"
                    ? "font-kufi text-2xl font-medium text-ink"
                    : "text-xl font-semibold tracking-tight text-ink"
                }
              >
                {t("brand")}
              </span>
            </Link>
            <p className="text-sm text-ink-muted">{t("footer.tagline")}</p>
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-warm-200 bg-warm-50 px-3 text-xs text-warm-800">
              <MapPin className="h-3 w-3" strokeWidth={1.75} />
              {t("footer.location")}
            </span>
          </div>

          <div className="flex w-full flex-col gap-3 lg:max-w-[448px]">
            <Eyebrow className="text-warm-700">{newsletter.eyebrow}</Eyebrow>
            <p className="text-sm text-ink-muted">{newsletter.text}</p>
            <NewsletterForm copy={newsletter} />
          </div>
        </div>

        {/* Link groups */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-14 sm:grid-cols-3 sm:gap-x-9">
          {groups.map((group) => (
            <div key={group.title} className="flex flex-col gap-4">
              <Eyebrow className="text-ink-muted">{group.title}</Eyebrow>
              <ul className="flex flex-col gap-4">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-ink-soft transition-colors duration-200 hover:text-primary"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Legal + social */}
        <div className="flex flex-col-reverse items-start gap-6 border-t border-ink/10 pb-8 pt-7 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-ink-muted">{t("footer.copyright", { year })}</p>
          <ul className="flex items-center gap-3.5">
            {SOCIAL_LINKS.map(({ key, href, Icon }) => (
              <li key={key}>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t(`footer.social.${key}`)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-ink/10 bg-paper-raised text-ink-soft transition-colors duration-200 hover:border-primary/40 hover:text-primary"
                >
                  <Icon className="h-3.5 w-3.5" color="currentColor" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
