import { cx } from "@/components/courses/ui";
import { rootDomain } from "@/lib/academies/url";

/** The root domain academies live under, without a port; sanad.app when unset. */
export function addressDomain() {
  return rootDomain().split(":")[0] || "sanad.app";
}

/**
 * The poster-size "yourname.sanad.app" on the green bands, with the gold rule
 * under "yourname". Always left to right, and lang="en" so the Arabic page's
 * :lang(ar) font and spacing rules leave it in the Latin display face. It wraps
 * at the dot on phones and stays on one line from sm up, where callers size it
 * from its container (cqi) so it always fits.
 */
export function AcademyAddress({ className }) {
  return (
    <span
      dir="ltr"
      lang="en"
      className={cx(
        "inline-flex max-w-full flex-wrap items-end font-display leading-none tracking-[-0.045em] [overflow-wrap:anywhere] sm:flex-nowrap rtl:justify-end",
        className,
      )}
    >
      <span className="border-b-[6px] border-warm pb-1 text-white">
        yourname
      </span>
      <span className="pb-[10px] text-on-green">.{addressDomain()}</span>
    </span>
  );
}
