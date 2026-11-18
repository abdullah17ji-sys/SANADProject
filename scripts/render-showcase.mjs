/**
 * Renders the silent AI Studio showcase video ("StudioShowcase" in src/studio-video/Root.js).
 *
 *   npm run studio:showcase            -> out/showcase/studio-showcase-en.mp4 and -ar.mp4
 *   npm run studio:showcase -- ar      -> Arabic only
 */
import path from "node:path";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const languages = process.argv.slice(2).filter((a) => a === "ar" || a === "en");
const outDir = path.join(rootDir, "out", "showcase");
await mkdir(outDir, { recursive: true });

console.log("Bundling…");
const serveUrl = await bundle({ entryPoint: path.join(rootDir, "src/studio-video/index.js"), onProgress: () => {} });

for (const language of languages.length ? languages : ["en", "ar"]) {
  const inputProps = { language };
  const composition = await selectComposition({ serveUrl, id: "StudioShowcase", inputProps });
  const outputLocation = path.join(outDir, `studio-showcase-${language}.mp4`);
  let last = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    muted: true,
    crf: 18,
    inputProps,
    outputLocation,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 10) * 10;
      if (pct !== last) {
        last = pct;
        console.log(`[${language}] ${pct}%`);
      }
    },
  });
  console.log(`Done: ${outputLocation}`);
}
