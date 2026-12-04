// One projection for the town (GUL-2690, I1): 2:1 isometric, tiles in, world px out.
//
// The top corner of tile (tx, ty) is at ((tx - ty) * 16, (tx + ty) * 8), so a tile is a
// 32 x 16 px diamond and every standing object is anchored at the bottom corner of its
// footprint. Pure data: no Phaser, no TILE import, no browser — town-view.js, character.js,
// helpers.js and the browser checks all read their positions from here.
export const ISO_W = 32;
export const ISO_H = 16;

const HALF_W = ISO_W / 2; // 16
const HALF_H = ISO_H / 2; // 8

const widthOf = (r) => r.w ?? r.width;
const heightOf = (r) => r.h ?? r.height;

/** Tile coordinates (fractional allowed) -> world px, the top corner of the tile. */
export const project = (tx, ty) => ({ x: (tx - ty) * HALF_W, y: (tx + ty) * HALF_H });

/** World px -> fractional tile coordinates, the exact inverse of project(). */
export const unproject = (wx, wy) => ({ tx: wy / ISO_H + wx / ISO_W, ty: wy / ISO_H - wx / ISO_W });

/** The centre of tile (tx, ty)'s diamond, in world px. */
export const tileCentre = (tx, ty) => project(tx + 0.5, ty + 0.5);

/** The world-px box a tile rectangle projects to: (w + h) * 16 wide, (w + h) * 8 tall. */
export function isoBox(rect) {
  const w = widthOf(rect);
  const h = heightOf(rect);
  return {
    x: (rect.x - rect.y - h) * HALF_W,
    y: (rect.x + rect.y) * HALF_H,
    w: (w + h) * HALF_W,
    h: (w + h) * HALF_H,
  };
}

/**
 * Where a standing object covering `rect` is anchored: the x of its footprint's centre and
 * the y of its bottom corner (its projected feet). Draw it with origin (0.5, 1) there.
 */
export function footAnchor(rect) {
  const w = widthOf(rect);
  const h = heightOf(rect);
  return {
    x: (rect.x - rect.y + (w - h) / 2) * HALF_W,
    y: (rect.x + rect.y + w + h) * HALF_H,
  };
}

/**
 * Where a house picture is anchored: its left edge at the left edge of the footprint's
 * projected box and its bottom edge on the footprint diamond's bottom corner, 160 px from
 * that left edge for a 10 x 8 house. Draw it with origin (0, 1) there.
 */
export function houseAnchor(rect) {
  const box = isoBox(rect);
  return { x: box.x, y: box.y + box.h, w: box.w, h: box.h };
}

/**
 * The four corners of a house picture's footprint diamond, in the picture's own px
 * (GUL-2703). The picture is (w + h) * 16 square and the diamond sits in its bottom half: the
 * top corner h * 16 from the left edge, the bottom w * 16, the left and right at the middle
 * column. For a 10 x 8 house: top (128, 144), left (0, 208), right (288, 224), bottom (160, 288).
 */
export function houseCorners(rect) {
  const w = widthOf(rect);
  const h = heightOf(rect);
  const H = (w + h) * 16;
  return {
    top: { x: h * 16, y: H - (w + h) * 8 },
    left: { x: 0, y: H - w * 8 },
    right: { x: (w + h) * 16, y: H - h * 8 },
    bottom: { x: w * 16, y: H },
  };
}
