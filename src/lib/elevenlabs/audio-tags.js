/**
 * Audio tags for Eleven v3 / v4: short English directions in square brackets that colour the
 * delivery ("[warm] Welcome back.", "[long pause] Now ..."). The voice does not say them.
 * Pure (safe in the browser and the video renderer).
 *
 * Models without tag support (multilingual_v2, flash) would read a tag aloud, so everything that
 * is not sent to a tag-capable model must go through stripAudioTags first.
 */

const TAG_SOURCE = "\\[[A-Za-z](?:[A-Za-z ,'-]{0,38}[A-Za-z])?\\]";

/** A fresh global matcher each call (a shared /g regex keeps state between uses). */
export const audioTagPattern = () => new RegExp(TAG_SOURCE, "g");

/** True when the text holds at least one audio tag. */
export const hasAudioTags = (text) => new RegExp(TAG_SOURCE).test(String(text ?? ""));

/** Removes audio tags and tidies the spacing they leave behind. */
export function stripAudioTags(text) {
  return String(text ?? "")
    .replace(audioTagPattern(), " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.;:!?،؛؟…])/gu, "$1")
    .replace(/^[ \t]+|[ \t]+$/gm, "")
    .trim();
}

/** A tag is the only text in `chars[i..j]`: used to drop tags from character alignments. */
export const isTagText = (s) => new RegExp(`^${TAG_SOURCE}$`).test(s);
