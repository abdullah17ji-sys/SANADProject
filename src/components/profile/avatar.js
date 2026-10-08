/* eslint-disable @next/next/no-img-element -- photos come from Storage or Google at any size */

import { cx } from "@/components/courses/ui";
import { initials } from "@/lib/profiles/photo";

/** Round avatar: the photo when there is one, otherwise the initials. */
export function Avatar({ url, name, className }) {
  return url ? (
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      className={cx(
        "shrink-0 rounded-full bg-paper-sunken object-cover ring-1 ring-border",
        className,
      )}
    />
  ) : (
    <span
      aria-hidden="true"
      className={cx(
        "flex shrink-0 items-center justify-center rounded-full bg-warm-50 font-bold text-warm-800 ring-1 ring-warm-200/70",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
