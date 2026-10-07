import { chunkBlocks } from "@/lib/ai/rag/chunk";
import { toSearchText } from "@/lib/ai/rag/normalize";

/** Slide label for the contextual header: "Slide 3" or "Slides 3-4". */
function slideLabel(chunk) {
  if (chunk.pageStart == null) return "";
  return chunk.pageEnd > chunk.pageStart
    ? `Slides ${chunk.pageStart}-${chunk.pageEnd}`
    : `Slide ${chunk.pageStart}`;
}

/**
 * @param {{ number: number, title: string, text: string }[]} pages
 * @param {{ courseTitle: string, materialTitle: string, chunking?: object }} meta
 */
export function prepareChunks(pages, { courseTitle, materialTitle, chunking }) {
  const blocks = pages.map((page) => ({
    text: page.text,
    pageStart: page.number,
    pageEnd: page.number,
    headingPath: page.title ? [page.title] : [],
  }));

  return chunkBlocks(blocks, chunking).map((chunk) => {
    const header = [
      `Course: ${courseTitle}`,
      `Material: ${materialTitle}`,
      slideLabel(chunk),
      chunk.headingPath.length
        ? `Section: ${chunk.headingPath.join(" > ")}`
        : "",
    ]
      .filter(Boolean)
      .join(" | ");

    return {
      ...chunk,
      embeddingText: `${header}\n\n${chunk.content}`,
      searchText: toSearchText(
        `${chunk.headingPath.join(" ")} ${chunk.content}`,
      ),
    };
  });
}
