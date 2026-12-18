/**
 * The big word on a course tile (Figma 56:254): the first word of the course's
 * category, or of its title when it has no category. "" when neither has text.
 */
export function tileWord({ category, title } = {}) {
  for (const text of [category, title]) {
    const word = String(text ?? "")
      .trim()
      .split(/\s+/)[0];
    if (word) return word;
  }
  return "";
}
