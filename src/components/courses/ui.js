/**
 * Small shared class strings + formatters for the Courses UI, so every screen
 * uses the same button/input/card look as the rest of the dashboard.
 */

export const cx = (...parts) => parts.filter(Boolean).join(" ");

export const card =
  "rounded-2xl border border-border bg-paper-raised p-5 shadow-soft sm:p-6";

export const btnPrimary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

export const btnSecondary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-paper-raised px-4 text-sm font-medium text-ink transition-colors hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-50";

export const btnDanger =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-danger px-4 text-sm font-semibold text-danger-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

export const btnIcon =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";

export const input =
  "w-full rounded-xl border border-border bg-paper px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-primary/60 aria-[invalid=true]:border-danger disabled:opacity-60";

export const label = "mb-1.5 block text-[13px] font-medium text-ink";

export function formatPrice(price, locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-SA", {
    maximumFractionDigits: 2,
  }).format(price);
}

export function formatBytes(bytes, locale) {
  if (bytes == null) return "";
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const n = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en", {
    maximumFractionDigits: v < 10 && i > 0 ? 1 : 0,
  }).format(v);
  return `${n} ${units[i]}`;
}

/**
 * Gregorian everywhere (decided 2026-10-08). The calendar is set explicitly:
 * "ar-SA" alone means Hijri in browsers but Gregorian in Node, so the server
 * and the browser printed different dates (a hydration warning). Arabic gets
 * "٧ أكتوبر ٢٠٢٦", English "7 Oct 2026".
 */
export function formatDate(iso, locale) {
  try {
    if (locale === "ar") {
      return new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Riyadh",
      }).format(new Date(iso));
    }
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeZone: "Asia/Riyadh",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}
