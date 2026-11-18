/** Small formatting helpers for the Voice tab (browser-safe). */

/** 83500 -> "1:24" (Arabic digits in Arabic). */
export function formatDuration(ms, locale) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en", { minimumIntegerDigits: 2, useGrouping: false });
  const n1 = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en", { useGrouping: false });
  return h ? `${n1.format(h)}:${nf.format(m)}:${nf.format(s)}` : `${n1.format(m)}:${nf.format(s)}`;
}

export function formatNumber(value, locale, digits = 2) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(value) || 0);
}

export const VOICE_DEFAULTS = {
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0,
  speed: 1,
};
