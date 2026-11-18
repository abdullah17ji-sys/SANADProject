/**
 * Word splitting that survives bidi. Scenes animate words as separate inline-block spans, and an
 * inline-block is an atomic object for the bidi algorithm: in an RTL line each one is placed
 * right-to-left, so "REST API" inside Arabic text would render as "API REST". In RTL text,
 * consecutive words without any RTL letters are kept together as one token so they stay one
 * left-to-right run. Pure.
 */
const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-﻿]/u;

/**
 * @param {string} text
 * @param {boolean} rtl
 * @returns {string[]}
 */
export function splitWordsForMotion(text, rtl) {
  const words = String(text ?? "").split(/\s+/u).filter(Boolean);
  if (!rtl) return words;
  const out = [];
  for (const word of words) {
    const prev = out.at(-1);
    if (prev !== undefined && !RTL_CHAR.test(word) && !RTL_CHAR.test(prev)) {
      out[out.length - 1] = `${prev} ${word}`;
    } else {
      out.push(word);
    }
  }
  return out;
}
