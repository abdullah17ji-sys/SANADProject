/**
 * Static words burned into the video ("Key takeaways", "vs"...). They live in the Studio.motion
 * message files so translators edit one place; the composition runs outside next-intl (renderer),
 * so it reads the JSON directly by props.language.
 */
import en from "../lib/i18n/messages/studio/en/motion.json";
import ar from "../lib/i18n/messages/studio/ar/motion.json";

const VIDEO = { en: en.video ?? {}, ar: ar.video ?? {} };

export function videoLabels(language) {
  const base = VIDEO.en;
  const local = VIDEO[language] ?? {};
  return { ...base, ...local };
}
