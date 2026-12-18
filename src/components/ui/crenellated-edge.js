import { useId } from "react";
import { cx } from "@/components/courses/ui";

// One 36px tooth from the Figma vector (60:130 / 57:310): a 14px solid band, then
// two 7px steps down to a 12px merlon, 28px deep in all.
const TOOTH = {
  horizontal: {
    width: 36,
    height: 28,
    d: "M0 0V14H6V21H12V28H24V21H30V14H36V0Z",
  },
  vertical: {
    width: 28,
    height: 36,
    d: "M0 0H14V6H21V12H28V24H21V30H14V36H0Z",
  },
};

/**
 * The Najdi stepped edge under the student bar (horizontal, teeth pointing down)
 * and beside the instructor sidebar (vertical, teeth pointing to the inline end).
 * Decorative only. Colour comes from `currentColor` (text-surface-green by
 * default; `style.color` overrides it, e.g. an academy's bar colour). Mirrored
 * in RTL so the vertical teeth face the content.
 */
export function CrenellatedEdge({
  orientation = "horizontal",
  className,
  style,
}) {
  const tooth = TOOTH[orientation] ?? TOOTH.horizontal;
  const vertical = tooth === TOOTH.vertical;
  // useId returns characters such as «» or :, which url(#...) does not accept.
  const id = `cren-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;

  // The edge overlaps its band by 1px (-mt-px / -ms-px): at fractional offsets
  // the two would anti-alias into a light hairline. The 14px solid strip covers it.
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={vertical ? tooth.width : "100%"}
      height={vertical ? "100%" : tooth.height}
      style={style}
      className={cx(
        "pointer-events-none block shrink-0 text-surface-green rtl:-scale-x-100",
        vertical ? "-ms-px" : "-mt-px",
        className,
      )}
    >
      <defs>
        <pattern
          id={id}
          width={tooth.width}
          height={tooth.height}
          patternUnits="userSpaceOnUse"
        >
          <path d={tooth.d} fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
