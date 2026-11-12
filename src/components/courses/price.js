"use client";

import { formatPrice } from "@/components/courses/ui";

const RIYAL_ICON_STYLE = {
  display: "inline-block",
  backgroundColor: "currentColor",
  WebkitMaskImage: "url(/riyal.svg)",
  maskImage: "url(/riyal.svg)",
  WebkitMaskRepeat: "no-repeat",
  maskRepeat: "no-repeat",
  WebkitMaskSize: "contain",
  maskSize: "contain",
};

export function Price({ price, locale, freeLabel }) {
  if (!price) return freeLabel;
  return (
    <span className="inline-flex items-center gap-1">
      <span
        aria-hidden="true"
        className="h-[0.85em] w-[0.85em] shrink-0"
        style={RIYAL_ICON_STYLE}
      />
      {formatPrice(price, locale)}
    </span>
  );
}
