"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, EyeOff, GraduationCap, Wrench } from "lucide-react";
import { Header } from "@/components/home/header";
import { Footer } from "@/components/home/footer";
import { btnPrimary, card, cx } from "@/components/courses/ui";
import { Price } from "@/components/courses/price";

/**
 * The public academy page. The cover image (or, without one, the brand color)
 * and card accents are decoration only, never behind text, so any choice stays readable.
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
  const brand = academy.primaryColor ?? "var(--color-primary)";

  return (
    <div className="flex flex-1 flex-col bg-paper">
      <Header studentLoginHref={loginHref} />
      <main className="flex-1">
        {academy.coverUrl ? (
          // 4:1 like the editor's frame; very wide screens trim a little top/bottom (max-h).
          <div
            className="relative aspect-[4/1] max-h-80 w-full overflow-hidden"
            style={{ background: brand }}
          >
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
        ) : (
          <div
            aria-hidden="true"
            className="h-28 sm:h-36"
            style={{ background: brand }}
          />
        )}

        <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-8">
          {/* relative: the logo overlaps the cover, which is positioned (next/image fill). */}
          <div className="relative -mt-12 flex flex-col items-start gap-4 sm:-mt-14 sm:flex-row sm:items-end">
            {academy.logoUrl ? (
              <Image
                src={academy.logoUrl}
                alt=""
                width={112}
                height={112}
                unoptimized
                className="shadow-soft h-24 w-24 rounded-2xl border border-border bg-paper-raised object-contain p-1 sm:h-28 sm:w-28"
              />
            ) : (
              <span
                aria-hidden="true"
                className="shadow-soft flex h-24 w-24 items-center justify-center rounded-2xl border border-border bg-paper-raised text-3xl font-semibold text-ink sm:h-28 sm:w-28"
              >
                {academy.name.trim().charAt(0).toUpperCase()}
              </span>
            )}
            <h1 className="text-2xl font-semibold tracking-tight break-words text-ink sm:pb-1 sm:text-3xl">
              {academy.name}
            </h1>
          </div>

          {joinHref ? (
            // FR49: sign up from the academy's own link, then come back here.
            <div
              className={cx(
                card,
                "mt-6 flex flex-col gap-4 sm:flex-row sm:items-center",
              )}
            >
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
                style={{ background: brand }}
              >
                <GraduationCap className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold text-ink">
                  {t("joinTitle", { name: academy.name })}
                </p>
                <p className="mt-1 text-ink-soft">{t("joinBody")}</p>
              </div>
              <Link href={joinHref} className={cx(btnPrimary, "shrink-0")}>
                {t("joinCta")}
              </Link>
            </div>
          ) : null}

          {academy.mode === "preview" ? (
            <div
              role="status"
              className={cx(
                card,
                "mt-6 flex items-start gap-3 border-warning/40 bg-warning/10",
              )}
            >
              <EyeOff
                className="mt-0.5 h-5 w-5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div className="text-sm">
                <p className="font-semibold text-ink">{t("previewTitle")}</p>
                <p className="mt-1 text-ink-soft">{t("previewBody")}</p>
                <Link
                  href="/dashboard/academy"
                  className="mt-2 inline-block font-medium text-primary hover:underline"
                >
                  {t("settings")}
                </Link>
              </div>
            </div>
          ) : null}

          {academy.maintenance ? (
            <p
              role="status"
              className={cx(
                card,
                "mt-6 flex items-start gap-3 text-sm text-ink-soft",
              )}
            >
              <Wrench className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              {t("maintenance")}
            </p>
          ) : null}

          {academy.description ? (
            <p className="mt-6 max-w-3xl text-[15px] leading-relaxed break-words whitespace-pre-line text-ink-soft">
              {academy.description}
            </p>
          ) : null}

          <h2 className="mt-10 text-lg font-semibold text-ink">
            {t("courses")}
          </h2>
          {academy.courses.length === 0 ? (
            <div
              className={cx(
                card,
                "mt-4 flex flex-col items-center py-10 text-center",
              )}
            >
              <BookOpen className="h-6 w-6 text-ink-faint" aria-hidden="true" />
              <p className="mt-3 text-sm text-ink-soft">{t("noCourses")}</p>
            </div>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {academy.courses.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`${coursesBase}/${c.id}`}
                    style={{ borderTopColor: brand }}
                    className={cx(
                      card,
                      "flex h-full flex-col border-t-4 transition-colors hover:bg-paper-sunken focus-visible:outline-2 focus-visible:outline-primary",
                    )}
                  >
                    {c.category ? (
                      <p className="truncate text-[12px] font-medium text-ink-muted">
                        {c.category}
                      </p>
                    ) : null}
                    <h3 className="mt-1 text-[15px] leading-snug font-semibold break-words text-ink">
                      {c.title}
                    </h3>
                    {c.description ? (
                      <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-soft">
                        {c.description}
                      </p>
                    ) : null}
                    <p className="mt-auto pt-4 text-[12px] font-semibold text-ink">
                      <Price
                        price={c.price}
                        locale={locale}
                        freeLabel={tc("list.free")}
                      />
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
