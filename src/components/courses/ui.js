/**
 * Small shared class strings + formatters for the Courses UI, so every screen
 * uses the same button/input/card look as the rest of the dashboard.
 */

export const cx = (...parts) => parts.filter(Boolean).join(" ");

export const card = "card";

export const btnPrimary = "btn-primary";

export const btnSecondary = "btn-secondary";

export const btnDanger = "btn-danger";

export const btnIcon = "btn-icon";

export const input = "input";

export const label = "field-label";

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
