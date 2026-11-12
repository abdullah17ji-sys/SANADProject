const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;

/**
 * Splits text into paragraph and list blocks. A list is a run of consecutive "-" / "1." lines,
 * so "Key differences:" followed by bullets becomes a paragraph and then a list.
 * @returns {{ type: "p", text: string } | { type: "list", ordered: boolean, items: string[] }}[]}
 */
export function toBlocks(text) {
  const blocks = [];
  for (const chunk of String(text ?? "")
    .replace(/^#+\s*/gm, "")
    .split(/\n{2,}/)) {
    let para = [];
    let list = null;
    const flushPara = () => {
      if (para.length) blocks.push({ type: "p", text: para.join("\n") });
      para = [];
    };
    const flushList = () => {
      if (list) blocks.push(list);
      list = null;
    };
    for (const line of chunk.split("\n")) {
      if (!line.trim()) continue;
      if (BULLET.test(line)) {
        flushPara();
        list ??= { type: "list", ordered: /^\s*\d/.test(line), items: [] };
        list.items.push(line.replace(BULLET, "").trim());
      } else {
        flushList();
        para.push(line.trim());
      }
    }
    flushPara();
    flushList();
  }
  return blocks;
}
