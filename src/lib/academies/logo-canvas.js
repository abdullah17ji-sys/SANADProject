/** Logos are exported as square PNGs of this size (px). */
export const LOGO_OUTPUT_SIZE = 512;
export const LOGO_ZOOM = { min: 0.2, max: 3, step: 0.01 };

/**
 * Where to draw an image of `imageWidth`×`imageHeight` on a square canvas of
 * `size` px. At zoom 1 the whole image fits (contain); `offset` is the pan in
 * output pixels (LOGO_OUTPUT_SIZE), so previews and the export line up.
 */
export function placeLogo({ imageWidth, imageHeight, size, zoom, offset }) {
  const scale = (size / Math.max(imageWidth, imageHeight)) * zoom;
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  const ratio = size / LOGO_OUTPUT_SIZE;
  return {
    x: (size - width) / 2 + offset.x * ratio,
    y: (size - height) / 2 + offset.y * ratio,
    width,
    height,
  };
}

export function clampZoom(zoom, range = LOGO_ZOOM) {
  return Math.min(range.max, Math.max(range.min, zoom));
}

/** Cover banners are exported at a fixed 4:1 size (px). */
export const COVER_OUTPUT = { width: 1600, height: 400 };
/** Zoom 1 already fills the frame, so a cover can't be zoomed out into a gap. */
export const COVER_ZOOM = { min: 1, max: 3, step: 0.01 };

function coverScale(imageWidth, imageHeight, width, height, zoom) {
  return Math.max(width / imageWidth, height / imageHeight) * zoom;
}

/**
 * The pan (in COVER_OUTPUT pixels) limited so the image still covers the whole
 * frame. The editor stores this, so what you drag is exactly what is exported.
 */
export function clampCoverOffset({ imageWidth, imageHeight, zoom, offset }) {
  const { width, height } = COVER_OUTPUT;
  const scale = coverScale(imageWidth, imageHeight, width, height, zoom);
  const maxX = (imageWidth * scale - width) / 2;
  const maxY = (imageHeight * scale - height) / 2;
  const clamp = (v, max) => Math.min(max, Math.max(-max, v)) + 0; // + 0 turns -0 into 0
  return { x: clamp(offset.x, maxX), y: clamp(offset.y, maxY) };
}

/**
 * Where to draw an image on a `width`×`height` cover canvas (same 4:1 ratio
 * as COVER_OUTPUT). At zoom 1 the image fills the frame (cover); the pan never
 * uncovers an edge.
 */
export function placeCover({
  imageWidth,
  imageHeight,
  width,
  height,
  zoom,
  offset,
}) {
  const scale = coverScale(imageWidth, imageHeight, width, height, zoom);
  const w = imageWidth * scale;
  const h = imageHeight * scale;
  const ratio = width / COVER_OUTPUT.width;
  const o = clampCoverOffset({ imageWidth, imageHeight, zoom, offset });
  return {
    x: (width - w) / 2 + o.x * ratio,
    y: (height - h) / 2 + o.y * ratio,
    width: w,
    height: h,
  };
}
