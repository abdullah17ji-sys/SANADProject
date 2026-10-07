import { Tiktoken } from "js-tiktoken/lite";
import o200k_base from "js-tiktoken/ranks/o200k_base";

/**
 * Token counting for chunk sizes and context budgets. o200k_base is a modern multilingual
 * BPE; it is not the exact tokenizer of every model behind OpenRouter, but it counts Arabic
 * far more realistically than "words x 1.3" (Arabic costs more tokens per word than English).
 */
let encoder = null;

function enc() {
  encoder ??= new Tiktoken(o200k_base);
  return encoder;
}

/** @param {string} text @returns {number} */
export function countTokens(text) {
  if (!text) return 0;
  return enc().encode(text).length;
}
