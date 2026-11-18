/**
 * Layout math for scenes (pure): diagram node placement and edge routing, and "cue" frames that
 * decide when each list item appears (synced to the narration when word timings allow).
 */

// --- Reveal cues ----------------------------------------------------------------------------

/** `count` frames evenly spread over [start, end] (first item at `start`). */
export function evenCues(count, start, end) {
  if (count <= 0) return [];
  if (count === 1) return [Math.round(start)];
  const span = Math.max(0, end - start);
  return Array.from({ length: count }, (_, i) =>
    Math.round(start + (span * i) / (count - 1)),
  );
}

const normalizeToken = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[ً-ٰٟـ]/gu, "") // Arabic diacritics + tatweel
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ة/gu, "ه")
    .replace(/ى/gu, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, "");

const STOP = new Set(
  "the a an and or of to in on for with is are be this that from by as at it its your you we our في من على الى إلى عن مع هذا هذه ذلك التي الذي هو هي ثم او أو و".split(
    " ",
  ),
);

function keyTokens(text) {
  return String(text ?? "")
    .split(/\s+/u)
    .map(normalizeToken)
    .map((t) => (t.length > 3 && t.startsWith("ال") ? t.slice(2) : t))
    .filter((t) => t.length >= 3 && !STOP.has(t));
}

/**
 * When should each item appear? Tries to find each item's key words in the narration (in order)
 * and falls back to an even spread between `start` and `end`. Cues are strictly increasing,
 * at least `minGap` frames apart, and stay before `end` whenever the span allows it.
 *
 * @param {string[]} items       text of each item
 * @param {{text,startMs}[]} words narration word timings (ms from narration start)
 * @param {{ fps:number, audioFrom:number, start:number, end:number, minGap?:number }} opts
 */
export function cueFrames(
  items,
  words,
  { fps, audioFrom = 0, start, end, minGap = 8 },
) {
  const fallback = evenCues(items.length, start, end);
  const usable = Array.isArray(words) && words.length > 0;
  const spoken = (usable ? words : []).map((w) => ({
    token: normalizeToken(w.text).replace(/^ال(?=.{2,})/u, ""),
    startMs: Number(w.startMs) || 0,
  }));
  const cues = [];
  let searchFrom = 0;
  items.forEach((item, i) => {
    if (!usable) {
      cues.push(fallback[i]);
      return;
    }
    const keys = keyTokens(item).slice(0, 4);
    let hit = -1;
    for (let j = searchFrom; j < spoken.length && hit < 0; j += 1) {
      const token = spoken[j].token;
      if (
        token &&
        keys.some(
          (k) =>
            token === k || (k.length >= 5 && token.startsWith(k.slice(0, 5))),
        )
      )
        hit = j;
    }
    if (hit >= 0) {
      searchFrom = hit + 1;
      // Appear slightly before the word is spoken.
      cues.push(Math.round(audioFrom + (spoken[hit].startMs / 1000) * fps) - 6);
    } else {
      cues.push(fallback[i]);
    }
  });

  // Enforce strictly increasing cues (>= minGap apart), kept inside [start, end] when possible.
  const gap = Math.max(1, minGap);
  const out = [];
  cues.forEach((cue, i) => {
    const min = i === 0 ? start : out[i - 1] + gap;
    const latest = Math.max(min, end - gap * (cues.length - 1 - i));
    out.push(Math.min(Math.max(cue, min), latest));
  });
  return out;
}

// --- Diagram --------------------------------------------------------------------------------

/** Nodes in flow order: topological (Kahn, stable on input order), cycles appended in input order. */
export function orderDiagramNodes(nodes, edges) {
  const ids = nodes.map((n) => n.id);
  const indeg = new Map(ids.map((id) => [id, 0]));
  const out = new Map(ids.map((id) => [id, []]));
  for (const e of edges) {
    if (!indeg.has(e.from) || !indeg.has(e.to) || e.from === e.to) continue;
    indeg.set(e.to, indeg.get(e.to) + 1);
    out.get(e.from).push(e.to);
  }
  const order = [];
  const done = new Set();
  let progressed = true;
  while (order.length < ids.length && progressed) {
    progressed = false;
    for (const id of ids) {
      if (done.has(id) || indeg.get(id) > 0) continue;
      order.push(id);
      done.add(id);
      for (const to of out.get(id)) indeg.set(to, indeg.get(to) - 1);
      progressed = true;
      break;
    }
  }
  for (const id of ids) if (!done.has(id)) order.push(id);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return order.map((id) => byId.get(id));
}

/** Point where the ray from the center of a (w x h) box toward (dx, dy) leaves the box. */
export function boxExit(cx, cy, w, h, dx, dy, pad = 0) {
  const hw = w / 2 + pad;
  const hh = h / 2 + pad;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const t = Math.min(
    dx === 0 ? Infinity : hw / Math.abs(dx),
    dy === 0 ? Infinity : hh / Math.abs(dy),
  );
  return { x: cx + dx * t, y: cy + dy * t };
}

function round(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Place diagram nodes and route edges inside a (width x height) canvas.
 * Horizontal: one row (<= 4 nodes) or a two-row "snake". Vertical: one column (<= 4) or two
 * columns. Radial: the most connected node in the middle, the others on an ellipse.
 * RTL mirrors the x axis so the flow reads from the right.
 */
export function layoutDiagram(
  diagram,
  { width = 1600, height = 600, rtl = false } = {},
) {
  const seen = new Set();
  const nodes = (diagram?.nodes ?? []).filter(
    (n) => n && n.id && !seen.has(n.id) && seen.add(n.id),
  );
  const edges = (diagram?.edges ?? []).filter(
    (e) => e && seen.has(e.from) && seen.has(e.to) && e.from !== e.to,
  );
  const layout = ["horizontal", "vertical", "radial"].includes(diagram?.layout)
    ? diagram.layout
    : "horizontal";
  const n = nodes.length;
  if (n === 0)
    return { nodes: [], edges: [], layout, nodeWidth: 0, nodeHeight: 0 };

  let ordered =
    layout === "radial" ? nodes.slice() : orderDiagramNodes(nodes, edges);
  const positions = [];
  let nodeWidth;
  let nodeHeight;

  if (layout === "radial" && n >= 3) {
    const degree = new Map(nodes.map((nd) => [nd.id, 0]));
    for (const e of edges) {
      degree.set(e.from, degree.get(e.from) + 1);
      degree.set(e.to, degree.get(e.to) + 1);
    }
    let hub = nodes[0];
    for (const nd of nodes)
      if (degree.get(nd.id) > degree.get(hub.id)) hub = nd;
    ordered = [hub, ...nodes.filter((nd) => nd.id !== hub.id)];
    const ring = n - 1;
    nodeWidth = Math.min(300, width * 0.2);
    nodeHeight = Math.min(104, height * 0.19);
    const rx = width / 2 - nodeWidth / 2 - 10;
    const ry = height / 2 - nodeHeight / 2 - 6;
    positions.push({ x: width / 2, y: height / 2 });
    for (let i = 0; i < ring; i += 1) {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / ring;
      positions.push({
        x: width / 2 + rx * Math.cos(angle),
        y: height / 2 + ry * Math.sin(angle),
      });
    }
  } else if (layout === "vertical") {
    const cols = n <= 4 ? 1 : 2;
    const rows = Math.ceil(n / cols);
    nodeHeight = Math.min(110, (height - (rows - 1) * 40) / rows);
    nodeWidth = Math.min(cols === 1 ? 560 : 480, width / cols - 120);
    const colX = cols === 1 ? [width / 2] : [width * 0.3, width * 0.7];
    const gapY = rows > 1 ? (height - nodeHeight) / (rows - 1) : 0;
    ordered.forEach((_, i) => {
      const col = Math.floor(i / rows);
      // Snake: the second column flows back up so consecutive nodes stay neighbours.
      const row = col === 1 ? rows - 1 - (i % rows) : i % rows;
      positions.push({
        x: colX[col],
        y: rows > 1 ? nodeHeight / 2 + row * gapY : height / 2,
      });
    });
  } else {
    const rows = n <= 4 || layout === "radial" ? 1 : 2;
    const perRow = Math.ceil(n / rows);
    const slot = width / perRow;
    nodeWidth = Math.min(340, slot - (perRow > 1 ? 72 : 0));
    nodeHeight =
      rows === 1 ? Math.min(150, height * 0.3) : Math.min(124, height * 0.24);
    const rowY = rows === 1 ? [height / 2] : [height * 0.24, height * 0.76];
    ordered.forEach((_, i) => {
      const row = Math.floor(i / perRow);
      let col = i % perRow;
      // Snake: the second row starts under the last node of the first row and flows back.
      if (row === 1) col = perRow - 1 - col;
      positions.push({ x: slot / 2 + col * slot, y: rowY[row] });
    });
  }

  const placed = ordered.map((node, i) => {
    const p = positions[i];
    const x = rtl ? width - p.x : p.x;
    return {
      id: node.id,
      label: node.label,
      x: round(x),
      y: round(p.y),
      w: round(nodeWidth),
      h: round(nodeHeight),
      order: i,
    };
  });
  const byId = new Map(placed.map((p) => [p.id, p]));
  const pairs = new Set(edges.map((e) => `${e.from}->${e.to}`));

  const routed = edges.map((e) => {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const start = boxExit(a.x, a.y, a.w, a.h, dx / len, dy / len, 10);
    const end = boxExit(b.x, b.y, b.w, b.h, -dx / len, -dy / len, 14);
    const bidirectional = pairs.has(`${e.to}->${e.from}`);
    let path;
    let mid;
    let endAngle;
    if (bidirectional) {
      // Bend both directions apart so the two arrows do not overlap.
      const nx = -dy / len;
      const ny = dx / len;
      const bend = 46;
      const cx = (start.x + end.x) / 2 + nx * bend;
      const cy = (start.y + end.y) / 2 + ny * bend;
      path = `M ${round(start.x)} ${round(start.y)} Q ${round(cx)} ${round(cy)} ${round(end.x)} ${round(end.y)}`;
      mid = {
        x: round(0.25 * start.x + 0.5 * cx + 0.25 * end.x),
        y: round(0.25 * start.y + 0.5 * cy + 0.25 * end.y),
      };
      endAngle = Math.atan2(end.y - cy, end.x - cx);
    } else {
      path = `M ${round(start.x)} ${round(start.y)} L ${round(end.x)} ${round(end.y)}`;
      mid = {
        x: round((start.x + end.x) / 2),
        y: round((start.y + end.y) / 2),
      };
      endAngle = Math.atan2(dy, dx);
    }
    // Label placement: above the gap for horizontal edges (gaps are narrow), beside the line
    // otherwise, so it never sits on top of a node.
    const horizontal = Math.abs(end.y - start.y) < 1;
    const gapWidth = Math.abs(end.x - start.x);
    let labelAt;
    let labelMaxWidth;
    if (bidirectional) {
      labelAt = mid;
      labelMaxWidth = 240;
    } else if (horizontal) {
      labelAt = { x: mid.x, y: round(mid.y - Math.min(a.h, b.h) / 2 - 30) };
      labelMaxWidth = round(
        Math.max(160, Math.min(320, gapWidth + Math.min(a.w, b.w) * 0.8)),
      );
    } else {
      const nx = -dy / len;
      const ny = dx / len;
      const side = nx < 0 || (nx === 0 && ny < 0) ? -1 : 1;
      labelAt = {
        x: round(mid.x + side * nx * 30),
        y: round(mid.y + side * ny * 30),
      };
      labelMaxWidth = 240;
    }
    return {
      from: e.from,
      to: e.to,
      label: String(e.label ?? ""),
      labelAt,
      labelMaxWidth,
      path,
      start: { x: round(start.x), y: round(start.y) },
      end: { x: round(end.x), y: round(end.y) },
      mid,
      angle: endAngle,
      order: Math.max(a.order, b.order),
    };
  });

  return {
    nodes: placed,
    edges: routed,
    layout,
    nodeWidth: round(nodeWidth),
    nodeHeight: round(nodeHeight),
  };
}

// --- Timeline -------------------------------------------------------------------------------

/**
 * Positions of `count` timeline steps along a horizontal line of `width` px (physical x, mirrored
 * in RTL so step 1 is on the start side). Labels alternate above/below the line when crowded.
 * @returns {{ steps: { x:number, distance:number, above:boolean }[], labelWidth:number, alternate:boolean }}
 */
export function timelineLayout(count, width, { rtl = false } = {}) {
  if (count <= 0) return { steps: [], labelWidth: 0, alternate: false };
  const slot = width / count;
  const alternate = count > 4;
  const labelWidth = alternate
    ? Math.min(2 * slot - 40, 440)
    : Math.min(slot - 40, 460);
  const steps = Array.from({ length: count }, (_, i) => {
    const distance = slot * (i + 0.5);
    return {
      x: rtl ? width - distance : distance,
      distance,
      above: alternate && i % 2 === 0,
    };
  });
  return { steps, labelWidth, alternate };
}
