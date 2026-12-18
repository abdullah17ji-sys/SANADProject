import { cx } from "@/components/courses/ui";
import { tileWord } from "@/lib/academies/tile-word";

// The brand's deep fills, rotated per course. White text reads on all three; the
// gold-brown is fixed because the gold-text token turns light in dark mode.
export const COURSE_TILES = [
  "bg-surface-green",
  "bg-green-deep",
  "bg-[#914512]",
];

/**
 * The coloured block with the course's big word (58:2, 57:2). Decorative: the
 * title is real text beside it. `children` sit at the top (a status tag).
 * `wordSize` shrinks the word for narrow tiles so it is not clipped.
 */
export function CourseTileArt({
  course,
  index = 0,
  className,
  wordSize = "text-5xl",
  children,
}) {
  return (
    <div
      data-surface="green"
      className={cx(
        COURSE_TILES[index % COURSE_TILES.length],
        "flex flex-col justify-between gap-3 p-4",
        className,
      )}
    >
      {children ?? <span />}
      <span
        aria-hidden="true"
        dir="auto"
        className={cx(
          "truncate font-display leading-none text-white",
          wordSize,
        )}
      >
        {tileWord(course)}
      </span>
    </div>
  );
}
