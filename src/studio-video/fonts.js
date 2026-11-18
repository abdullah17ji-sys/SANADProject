/**
 * Google Fonts used by the video. Loading is a side effect (FontFace + delayRender while
 * rendering); it is a no-op where FontFace does not exist (server-side imports, tests).
 * Only the weights/subsets we use are requested to keep render start-up fast.
 */
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadCairo } from "@remotion/google-fonts/Cairo";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { FONT_NAMES } from "./theme.js";

let loaded = false;

export function ensureFonts() {
  if (loaded) return;
  loaded = true;
  if (typeof FontFace === "undefined") return;
  loadInter("normal", {
    weights: ["400", "500", "600", "700", "800"],
    subsets: ["latin", "latin-ext"],
  });
  loadCairo("normal", {
    weights: ["400", "500", "600", "700", "800"],
    subsets: ["arabic", "latin"],
  });
  loadJetBrainsMono("normal", { weights: ["400", "600"], subsets: ["latin"] });
}

export { FONT_NAMES };
