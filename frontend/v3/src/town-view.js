// Town: the Lodge's town view (GUL-2336). The corridor building (building.js) is still there
// behind ?layout=corridor; this draws the town the layout in town.js describes — ground tiles
// from the published set 1 (town-tiles.js), decor on the grass (town-decor.js), one house per
// plot and one resident walking its seven zones (town-life.js).
//
// Nothing here touches Phaser at module scope: the Node tests import this file with no
// `Phaser` global, so every sprite, texture and rectangle is made inside a method.
import { TILE, COLORS } from './config.js';
import { ISO_W, ISO_H, project, unproject, tileCentre, isoBox, footAnchor, houseAnchor, houseCorners } from './iso.js';
import { HOUSE_KINDS, layoutTown, buildTownGrid, townPath, PLOT_W, PLOT_H } from './town.js';
import { townAgentsFor } from './rooms.js';
import { townZones, isNight, houseLook } from './town-life.js';
import { groundTileAt, TOWN_TILE_NAMES, swapColours } from './town-tiles.js';
import { townDecor, TOWN_PROP_NAMES } from './town-decor.js';
import {
  VARIANTS, interiorVariant, houseGrid, homeTarget, loopsFor, tiledData, isFloorProp,
  windowAlpha, roomTile, insideHouse,
} from './interiors.js';
import { layoutVariant } from './homelife.js';
import { AgentCharacter } from './character.js';
import { ensureCharacterSheet } from './placeholders.js';
import { Helpers } from './helpers.js';

/**
 * The 29 standing furniture pieces of the room maps, alphabetical (GUL-2870, W2). The rugs are
 * not here: `roomTexture` bakes them into the floor. Each one has a generated B2 sprite.
 */
export const FURNITURE_ART_NAMES = [
  'armchair', 'bed', 'book_piles', 'cat_basket', 'cauldron', 'cork_board', 'couch', 'easel',
  'ironing_board', 'knitting_chair', 'lectern', 'logbook_desk', 'monitors', 'old_map', 'piano',
  'plant_a', 'potted_palms', 'scroll_table', 'shelf', 'sketch_table', 'soldering_bench', 'stove',
  'table_2chairs', 'telescope_window', 'tv', 'typewriter_desk', 'window_seat', 'workbench',
  'writing_desk',
];

/** Asset paths the scene's preload() needs; the same names town-view draws with. */
export const TOWN_ART = {
  tiles: TOWN_TILE_NAMES.map((name) => [name, `assets/town/tiles/${name}.png`]),
  props: TOWN_PROP_NAMES.map((name) => [name, `assets/town/props/${name}.png`]),
  houses: HOUSE_KINDS.map((kind) => [kind, `assets/town/houses/${kind}.png`]),
  // the 31 B2 sprites (GUL-2870, W2): the cowork shell and its desk, then the room furniture
  cowork: [
    ['cowork', 'assets/town/cowork/cowork.png'],
    ['cowork_desk', 'assets/town/cowork/cowork_desk.png'],
  ],
  furniture: FURNITURE_ART_NAMES.map((name) => [name, `assets/town/furniture/${name}.png`]),
};
export const townTileKey = (name) => `town-tile-${name}`;
export const townPropKey = (name) => `town-prop-${name}`;
export const townHouseKey = (kind) => `town-house-art-${kind}`;
// the generated sprites, kept apart from furnitureTexture's `town-furniture-<kind>` blocks
export const townCoworkKey = (name) => `town-cowork-art-${name}`;
export const townFurnitureKey = (name) => `town-furniture-art-${name}`;

/**
 * The picture to draw a house with: its kind's sprite when it loaded, else the cottage sprite,
 * else `null` so the caller draws the plain block instead. `has` is `(key) => boolean`.
 */
export function houseArtKey(kind, has) {
  const own = townHouseKey(kind);
  if (has(own)) return own;
  const cottage = townHouseKey('cottage');
  return has(cottage) ? cottage : null;
}

/**
 * The pictures of the cowork: its shell and the desk sprite (GUL-2870, W2). No shell means no
 * desk sprite either, so both art off and a half-loaded set give today's cowork.
 */
export function coworkArtKeys(has) {
  const shell = townCoworkKey('cowork');
  if (!has(shell)) return { shell: null, desk: null };
  const desk = townCoworkKey('cowork_desk');
  return { shell, desk: has(desk) ? desk : null };
}

/**
 * The picture to draw a standing room prop with: its generated sprite when it loaded, else
 * today's room picture, else `null` so the caller draws nothing. `has` is `(key) => boolean`.
 */
export function roomPropKey(name, has) {
  const art = townFurnitureKey(name);
  if (has(art)) return art;
  const old = `interior-prop-${name}`;
  return has(old) ? old : null;
}

/**
 * Where the cowork shell stands: its left edge at the left edge of the cowork rectangle's
 * projected box, its bottom edge on the box's bottom corner, and above everything inside it.
 */
export function coworkPlacement(cowork) {
  const anchor = houseAnchor(cowork);
  return { x: anchor.x, y: anchor.y, depth: project(cowork.x, cowork.y).y - 1 };
}

/**
 * The chair a desk sprite is drawn as (GUL-2884): the published `cowork_desk` picture is a seat
 * seen from behind, so it is mirrored and stands on the seat, not on the desk. `dx`/`dy` are px
 * from the desk tile's foot point — 8 left and 6 down puts its foot on the seat tile's feet line
 * for every desk whose seat is below it.
 */
export const DESK_CHAIR = { flipX: true, dx: -8, dy: 6 };

/**
 * Where the chair of one layout desk is drawn: the desk tile's foot point moved by DESK_CHAIR,
 * with the flip it carries. Draw it with origin (0.5, 1) there, so the agent sits on it.
 */
export function coworkDeskPlacement(desk) {
  const foot = footAnchor({ x: desk.tx, y: desk.ty, w: 1, h: 1 });
  return { x: foot.x + DESK_CHAIR.dx, y: foot.y + DESK_CHAIR.dy, flipX: DESK_CHAIR.flipX };
}

const widthOf = (r) => r.w ?? r.width;
const heightOf = (r) => r.h ?? r.height;

/**
 * The town in world px: the iso box of the tightest rectangle holding every plot, the cowork
 * and every road (GUL-2405, GUL-2690). No margin of its own — the camera adds GRASS_MARGIN.
 */
export function townFrame(layout) {
  const pieces = [
    ...layout.plots.map((p) => ({ x: p.x, y: p.y, w: p.w ?? PLOT_W, h: p.h ?? PLOT_H })),
    layout.cowork,
    ...layout.roads,
  ];
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of pieces) {
    x = Math.min(x, r.x);
    y = Math.min(y, r.y);
    right = Math.max(right, r.x + widthOf(r));
    bottom = Math.max(bottom, r.y + heightOf(r));
  }
  return isoBox({ x, y, w: right - x, h: bottom - y });
}

// sky above the houses: the world reaches this far past the town's iso box so a roof is never
// cut off at the top of the screen (GUL-2690)
export const SKY = 144;

/** Everything the camera may scroll over: the town's iso box plus the grass margin and sky. */
export function townWorld(layout) {
  const b = layout.bounds;
  const box = isoBox({
    x: b.x - GRASS_MARGIN,
    y: b.y - GRASS_MARGIN,
    w: b.w + GRASS_MARGIN * 2,
    h: b.h + GRASS_MARGIN * 2,
  });
  return { x: box.x, y: box.y - SKY, w: box.w, h: box.h + SKY };
}

const covers = (r, tx, ty) =>
  tx >= r.x && tx < r.x + widthOf(r) && ty >= r.y && ty < r.y + heightOf(r);

/**
 * What a click on fractional tile (tx, ty) opens (GUL-2405, GUL-2690): a resident's desk (its
 * desk and seat tiles, no more than 3x3) when the tile is in the cowork, otherwise the plot
 * the tile is inside, otherwise nothing — a road tile is not a target. `rect` is in tiles:
 * `Town.officeAt` calls this with `unproject` of the pointer's world px.
 */
export function townHit(layout, tx, ty) {
  for (const desk of layout.desks ?? []) {
    const x0 = Math.min(desk.tx, desk.seat.tx);
    const y0 = Math.min(desk.ty, desk.seat.ty);
    const rect = {
      x: x0,
      y: y0,
      w: Math.max(desk.tx, desk.seat.tx) + 1 - x0,
      h: Math.max(desk.ty, desk.seat.ty) + 1 - y0,
    };
    if (covers(rect, tx, ty)) return { index: desk.index, rect };
  }
  for (const plot of layout.plots) {
    const rect = { x: plot.x, y: plot.y, w: plot.w ?? PLOT_W, h: plot.h ?? PLOT_H };
    if (covers(rect, tx, ty)) return { index: plot.index, rect };
  }
  return null;
}

// A margin of grass around the town, so the overview never ends on a hard edge. The camera
// clamps to the town frame plus this much on every side (gestures.js townOverview).
export const GRASS_MARGIN = 6;
// GUL-2953: a name label is this many px tall on screen at every zoom. The text is drawn at
// this font size and scaled by 1 / zoom, so the camera zoom cancels out and it stays crisp.
export const NAMEPLATE_SCREEN_PX = 12;

/**
 * Which name labels to show (GUL-2953). `rects` are { x, y, w, h } boxes in one unit, in the
 * order the agents joined the town. A label is shown unless its box overlaps the box of a label
 * already shown; boxes that only touch at an edge do not overlap. Returns one boolean per box.
 */
export function labelsShown(rects) {
  const shown = [];
  return rects.map((r) => {
    const hit = shown.some((s) => r.x < s.x + s.w && s.x < r.x + r.w && r.y < s.y + s.h && s.y < r.y + r.h);
    if (!hit) shown.push(r);
    return !hit;
  });
}
const LOOK_MS = 1500; // house windows and the night shade are re-read this often
const NIGHT_ALPHA = 0.34;
const NIGHT_COLOR = 0x121a33;

// One palette per house kind (`HOUSE_KINDS` in town.js): wall, roof, trim. The town's houses
// have no generated art yet (set 1 is ground and props), so they are drawn once per kind.
const HOUSE_STYLE = {
  manor: ['#6b4b8a', '#3b2b58', '#c9a24f'],
  mystery: ['#2f3f5e', '#1d2740', '#7fd3c9'],
  ops: ['#3c4a5a', '#232c38', '#8fa3b8'],
  workshop: ['#7a5230', '#4a3320', '#e0a04a'],
  watchtower: ['#5d5d6b', '#37373f', '#a8b6c4'],
  library: ['#4a3b63', '#2b2140', '#c7b0e0'],
  writer: ['#6a4a3a', '#42291f', '#e8cf9a'],
  career: ['#3f5d55', '#263b36', '#9fe0c6'],
  atelier: ['#8a4a5d', '#552c38', '#f0c0a0'],
  sandstone: ['#b3955f', '#7d663e', '#f0dfae'],
  cottage: ['#8a6a45', '#5b4329', '#e8c48a'],
};

const AGENT_COLORS = [0x4f7cc9, 0xc94f6d, 0x4fc98a, 0xc9a24f, 0x8a4fc9, 0x4fbfc9];

// The furniture object each ambient loop sits on. A loop is drawn over the prop it belongs
// to, so a bubbling cauldron and a flickering television stay where the room put them.
const LOOP_PROP = {
  steam_pot: 'stove',
  tv_flicker: 'tv',
  paint_dots: 'easel',
  cauldron_bubbles: 'cauldron',
  monitor_glow: 'monitors',
  cat_basket_loop: 'cat_basket',
};

/**
 * Loops that ship a single frame (GUL-2952): the cat sleeps in its basket, so the loop draws
 * frame 0 only and never starts a timer.
 */
export const STILL_LOOPS = new Set(['cat_basket_loop']);

/**
 * The published textures an ambient loop cycles through, in order: the frames `has(key)` says
 * loaded, and only frame 0 for a still loop.
 */
export function loopFrameKeys(name, has) {
  const frames = STILL_LOOPS.has(name) ? ['0'] : ['0', '1', '2'];
  return frames
    .map((frame) => `interior-prop-${name}_${frame}`)
    .filter((key) => has(key));
}

/**
 * The ambient loops drawn as particles instead of picture frames (GUL-3037). `px` is the
 * particle's size, `rise` how far up it climbs before it fades, `fade` its alpha at birth and at
 * death, `scale` its fixed scale and `inset` how many px below the prop picture's top its emitter
 * stands: props/stove.png is 32 x 64 with the chimney mouth 22 px below its top, so the steam
 * starts at the chimney; props/cauldron.png is 32 x 44 with the brew surface 10 px below its top,
 * so the bubbles start on the brew. The chimney mouth is the higher of the two.
 */
export const PARTICLE_LOOPS = {
  steam_pot: {
    px: 2, rise: 24, fade: [1, 0], scale: 1, inset: 22,
    lifespan: 1400, frequency: 220, spread: 1, tint: 0xe8e6dc,
  },
  cauldron_bubbles: {
    px: 2, rise: 10, fade: [1, 0], scale: 1, inset: 10,
    lifespan: 700, frequency: 300, spread: 6, tint: 0xc8f0a0,
  },
};

/** The 2 x 2 px white particle every particle loop emits, tinted per loop. */
export const PARTICLE_LOOP_TEXTURE = 'loop-particle';

/**
 * Where a particle loop's emitter stands, in px: centred on the prop's foot anchor, `inset` px
 * below the prop picture's top (so a taller picture lifts the emitter with it). Null for a loop
 * drawn as picture frames, and without an anchor or the prop picture's height there is no origin.
 */
export function particleOrigin(name, anchor, propHeight) {
  const loop = PARTICLE_LOOPS[name];
  if (!loop || !anchor) return null;
  const height = Number(propHeight);
  if (!Number.isFinite(height) || height <= 0) return null;
  return { x: anchor.x, y: anchor.y - height + loop.inset };
}

const layerNamed = (map, name) => {
  const layers = Array.isArray(map && map.layers) ? map.layers : [];
  return layers.find((layer) => layer && layer.name === name) || null;
};

const objectsOf = (map, name) => {
  const layer = layerNamed(map, name);
  return layer && Array.isArray(layer.objects) ? layer.objects : [];
};

const objectSize = (object, axis) => {
  const n = Number(object[axis]);
  return Number.isInteger(n) && n > 0 ? n : 1;
};

const basename = (path) => String(path || '').split('/').pop().replace(/\.png$/, '');

/** The art key of a Tiled gid in an image-collection tileset, or null. */
function tileKeyFor(map, gid) {
  if (!Number.isInteger(gid) || gid <= 0) return null;
  for (const set of map.tilesets || []) {
    if (gid < set.firstgid) continue;
    const index = gid - set.firstgid;
    const tile = Array.isArray(set.tiles) ? set.tiles[index] : null;
    const name = basename(tile && tile.image ? tile.image : set.image);
    if (name) return `interior-tile-${name}`;
  }
  return null;
}

/** A room tile (inside the interior map) as the absolute town tile it sits on. */
function homeTile(plot, tile) {
  const house = (plot && plot.house) || {};
  const x = Number.isInteger(house.x) ? house.x : 0;
  const y = Number.isInteger(house.y) ? house.y : 0;
  return { tx: x + tile.tx, ty: y + tile.ty };
}

/**
 * Draw one 32 x 32 square tile image as its iso diamond with its top corner at canvas (bx, by)
 * (GUL-2690). Square px (X, Y) -> cannonical iso (X / 2 - Y / 2, X / 4 + Y / 4), so the art keeps
 * its pixels and only the projection changes.
 */
function blitDiamond(ctx, src, bx, by) {
  ctx.setTransform(0.5, 0.25, -0.5, 0.25, bx, by);
  ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, src.width, src.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/**
 * The floor and back wall of one interior, drawn once into a canvas texture under
 * `town-room-<kind>-<variant>`. Each interior map's tileset is an image collection, which
 * Phaser cannot lay down as a tile layer, so the tiles are blitted here instead — as 32 x 16
 * diamonds, with the rugs and other floor props baked in so they lie flat (GUL-2690).
 */
function roomTexture(scene, kind, variant, map) {
  const key = `town-room-${kind}-${variant}`;
  if (scene.textures.exists(key)) return key;
  const box = isoBox({ x: 0, y: 0, w: map.width, h: map.height });
  const tex = scene.textures.createCanvas(key, box.w, box.h);
  const c = tex.context;
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#1b1f2b';
  c.fillRect(0, 0, box.w, box.h);
  const at = (tx, ty) => ({ x: (tx - ty) * 16 - box.x, y: (tx + ty) * 8 - box.y });
  for (const name of ['floor', 'walls']) {
    const layer = layerNamed(map, name);
    if (!layer || !Array.isArray(layer.data)) continue;
    for (let i = 0; i < layer.data.length; i++) {
      const art = tileKeyFor(map, layer.data[i]);
      const tx = i % map.width;
      const ty = Math.floor(i / map.width);
      if (art && scene.textures.exists(art)) {
        const p = at(tx, ty);
        blitDiamond(c, scene.textures.get(art).getSourceImage(), p.x, p.y);
      }
    }
  }
  for (const prop of objectsOf(map, 'furniture')) {
    if (!isFloorProp(prop.name)) continue;
    const art = `interior-prop-${prop.name}`;
    if (!scene.textures.exists(art)) continue;
    const tx = Number(prop.tx);
    const ty = Number(prop.ty);
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) continue;
    const p = at(tx, ty);
    blitDiamond(c, scene.textures.get(art).getSourceImage(), p.x, p.y);
  }
  tex.refresh();
  return key;
}

/** The floor/wall layer a room has already loaded, or null. */
function interiorForKind(scene, kind) {
  const cache = scene.cache && scene.cache.tilemap;
  const entry = cache && typeof cache.get === 'function' ? cache.get(`interior-${kind}`) : null;
  return tiledData(entry);
}

// FNV-1a over a tile name: the placeholder colour of an art file that is not there yet.
const hashName = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

const colourOf = (name) => {
  const h = hashName(name);
  return (0x50 + (h & 0x5f)) << 16 | (0x50 + ((h >>> 8) & 0x5f)) << 8 | (0x50 + ((h >>> 16) & 0x5f));
};

/**
 * The dirt ring road (GUL-2612 AC-6): the shipped road art is blue-grey stone, and the art
 * contract has no dirt road tile, so each road tile is repainted once through swapColours as
 * it is laid down, and cached under `dirt-road-<name>`.
 */
function dirtRoadTexture(scene, name) {
  const key = `dirt-road-${name}`;
  if (scene.textures.exists(key)) return key;
  const src = scene.textures.get(placeholder(scene, townTileKey(name), name)).getSourceImage();
  const tex = scene.textures.createCanvas(key, src.width, src.height);
  const c = tex.context;
  c.imageSmoothingEnabled = false;
  c.drawImage(src, 0, 0);
  const img = c.getImageData(0, 0, src.width, src.height);
  swapColours(img.data);
  c.putImageData(img, 0, 0);
  tex.refresh();
  return key;
}

/** A solid tile-sized texture under the real key, for whatever art has not landed yet. */
function placeholder(scene, key, name) {
  if (scene.textures.exists(key)) return key;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(colourOf(name), 1).fillRect(0, 0, TILE, TILE);
  g.fillStyle(0x000000, 0.12).fillRect(0, TILE - 4, TILE, 4);
  g.generateTexture(key, TILE, TILE);
  g.destroy();
  return key;
}

// Furniture drawn where set 1 has no prop yet: one desk, and the four shared spots.
// Phaser 4's Graphics.fillStyle() takes an integer RGB value, not a CSS string: a string
// fills black. These are numbers on purpose (GUL-2885).
const FURNITURE = {
  desk: [0x7a5230, 0xc9a24f, 0x2a2f3a],
  coffee: [0x8a5a3a, 0xd8b98a, 0xf0c0a0],
  rack: [0x232c38, 0x8fa3b8, 0x4fe0b8],
  bay: [0x3c2a1a, 0xe0a04a, 0xf0dfae],
  books: [0x4a3b63, 0xc7b0e0, 0xe8cf9a],
};

// The lantern-lit plank fence around every lot, drawn flat in the ground. Every plot's
// pieces come from fenceTiles() below, so the ring is one pure list: the art is blitted into
// the ground canvas as tiles, never placed as a standing image over the grass (GUL-2703).
export function fenceTiles(plot) {
  const w = plot.w ?? PLOT_W;
  const h = plot.h ?? PLOT_H;
  const left = plot.x;
  const right = plot.x + w - 1;
  const top = plot.y;
  const bottom = plot.y + h - 1;
  const pieces = [];
  for (let x = left + 1; x < right; x++) {
    pieces.push({ name: 'fence_h', tx: x, ty: top });
    pieces.push({ name: 'fence_h', tx: x, ty: bottom });
  }
  for (let y = top + 1; y < bottom; y++) {
    pieces.push({ name: 'fence_v', tx: left, ty: y });
    pieces.push({ name: 'fence_v', tx: right, ty: y });
  }
  for (const [tx, ty] of [[left, top], [right, top], [left, bottom], [right, bottom]]) {
    pieces.push({ name: 'fence_post', tx, ty });
  }
  const door = plot.door || { tx: left, ty: bottom };
  pieces.push({ name: 'fence_gate', tx: door.tx, ty: door.ty });
  return pieces;
}

function furnitureTexture(scene, kind) {
  const key = `town-furniture-${kind}`;
  if (scene.textures.exists(key)) return key;
  const [base, top, detail] = FURNITURE[kind];
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x000000, 0.22).fillRect(3, TILE - 7, TILE - 6, 5);
  g.fillStyle(base, 1).fillRect(4, 12, TILE - 8, TILE - 18);
  g.fillStyle(top, 1).fillRect(4, 10, TILE - 8, 4);
  g.fillStyle(detail, 1).fillRect(8, 16, TILE - 16, 8);
  g.generateTexture(key, TILE, TILE);
  g.destroy();
  return key;
}

/**
 * A house of `kind`, drawn once per kind (GUL-2690): a plain isometric block standing on its
 * 10 x 8 footprint, 288 px wide — the size the art generator makes (G2), so W1 can replace it.
 * The footprint diamond sits at the bottom of the canvas, its bottom corner 160 px from the
 * left edge; two front walls 96 px high and a flat roof rise from it. Every corner comes from
 * houseCorners() (GUL-2703), so the block is the footprint and not an approximation of it.
 */
const HOUSE_TILES_W = 10;
const HOUSE_TILES_H = 8;
const HOUSE_ART = (HOUSE_TILES_W + HOUSE_TILES_H) * 16; // 288, the projected width
const HOUSE_WALL_PX = 96;

/** A hex colour scaled by `k`, for the wall away from the light. */
const darken = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 0xff) * k);
  const g = Math.round(((n >> 8) & 0xff) * k);
  const b = Math.round((n & 0xff) * k);
  return `rgb(${r}, ${g}, ${b})`;
};

function houseTexture(scene, kind) {
  const key = `town-house-${kind}`;
  if (scene.textures.exists(key)) return key;
  const w = HOUSE_ART;
  const h = HOUSE_ART;
  const [wall, roof, trim] = HOUSE_STYLE[kind] || HOUSE_STYLE.cottage;
  const tex = scene.textures.createCanvas(key, w, h);
  const c = tex.context;
  c.imageSmoothingEnabled = false;
  // the footprint diamond: top (128, 144), right (288, 224), bottom (160, 288), left (0, 208)
  const { top, right, bottom, left } = houseCorners({ x: 0, y: 0, w: HOUSE_TILES_W, h: HOUSE_TILES_H });
  const up = (p) => ({ x: p.x, y: p.y - HOUSE_WALL_PX });

  // the shadow the block throws on its lot
  c.fillStyle = 'rgba(10, 14, 28, 0.28)';
  c.beginPath();
  c.moveTo(top.x + 8, top.y + 4);
  c.lineTo(right.x, right.y + 4);
  c.lineTo(bottom.x, bottom.y + 4);
  c.lineTo(left.x, left.y + 4);
  c.closePath();
  c.fill();

  // the two front walls: the left one lit, the right one a darker solid, so it is a wall
  // rather than a see-through tint over the grass behind it
  c.fillStyle = wall;
  c.beginPath();
  c.moveTo(left.x, left.y);
  c.lineTo(bottom.x, bottom.y);
  c.lineTo(bottom.x, bottom.y - HOUSE_WALL_PX);
  c.lineTo(left.x, left.y - HOUSE_WALL_PX);
  c.closePath();
  c.fill();
  c.fillStyle = darken(wall, 0.62);
  c.beginPath();
  c.moveTo(bottom.x, bottom.y);
  c.lineTo(right.x, right.y);
  c.lineTo(right.x, right.y - HOUSE_WALL_PX);
  c.lineTo(bottom.x, bottom.y - HOUSE_WALL_PX);
  c.closePath();
  c.fill();

  // the flat roof: the footprint diamond lifted one wall height, with a trim under the eave
  c.fillStyle = roof;
  c.beginPath();
  c.moveTo(up(left).x, up(left).y);
  c.lineTo(up(bottom).x, up(bottom).y);
  c.lineTo(up(right).x, up(right).y);
  c.lineTo(up(top).x, up(top).y);
  c.closePath();
  c.fill();
  c.fillStyle = trim;
  c.beginPath();
  c.moveTo(up(left).x, up(left).y);
  c.lineTo(up(bottom).x, up(bottom).y);
  c.lineTo(up(right).x, up(right).y);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(255, 255, 255, 0.14)';
  c.beginPath();
  c.moveTo(up(top).x, up(top).y);
  c.lineTo(up(bottom).x, up(bottom).y);
  c.lineTo(up(bottom).x, up(bottom).y + 6);
  c.lineTo(up(top).x, up(top).y + 6);
  c.closePath();
  c.fill();

  // the window on the left wall, where its light seems to come from; a door on the right wall
  const along = (from, to, t, lift) => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t - lift,
  });
  c.fillStyle = trim;
  c.beginPath();
  c.moveTo(along(left, bottom, 0.24, 30).x, along(left, bottom, 0.24, 30).y);
  c.lineTo(along(left, bottom, 0.56, 30).x, along(left, bottom, 0.56, 30).y);
  c.lineTo(along(left, bottom, 0.56, 78).x, along(left, bottom, 0.56, 78).y);
  c.lineTo(along(left, bottom, 0.24, 78).x, along(left, bottom, 0.24, 78).y);
  c.closePath();
  c.fill();
  c.fillStyle = '#23304a';
  c.beginPath();
  c.moveTo(along(left, bottom, 0.26, 34).x, along(left, bottom, 0.26, 34).y);
  c.lineTo(along(left, bottom, 0.54, 34).x, along(left, bottom, 0.54, 34).y);
  c.lineTo(along(left, bottom, 0.54, 74).x, along(left, bottom, 0.54, 74).y);
  c.lineTo(along(left, bottom, 0.26, 74).x, along(left, bottom, 0.26, 74).y);
  c.closePath();
  c.fill();
  c.fillStyle = trim;
  c.beginPath();
  c.moveTo(along(bottom, right, 0.3, 0).x, along(bottom, right, 0.3, 0).y);
  c.lineTo(along(bottom, right, 0.62, 0).x, along(bottom, right, 0.62, 0).y);
  c.lineTo(along(bottom, right, 0.62, 64).x, along(bottom, right, 0.62, 64).y);
  c.lineTo(along(bottom, right, 0.3, 64).x, along(bottom, right, 0.3, 64).y);
  c.closePath();
  c.fill();
  c.fillStyle = '#2a1f18';
  c.beginPath();
  c.moveTo(along(bottom, right, 0.32, 2).x, along(bottom, right, 0.32, 2).y);
  c.lineTo(along(bottom, right, 0.6, 2).x, along(bottom, right, 0.6, 2).y);
  c.lineTo(along(bottom, right, 0.6, 62).x, along(bottom, right, 0.6, 62).y);
  c.lineTo(along(bottom, right, 0.32, 62).x, along(bottom, right, 0.32, 62).y);
  c.closePath();
  c.fill();

  tex.refresh();
  return key;
}

/**
 * Depth bands inside a room, relative to the bottom edge of its plot. The floor goes in the
 * first band, then the things that lie flat on it (rugs), then anything that stands up
 * (drawn at its own y + 1), then the character. The window light is not in here: it stays on
 * the house front, above the house picture (GUL-2562), never inside the room.
 */
const ROOM_RUG_BAND = 390;
const houseDepthOf = (plot) => footAnchor({ x: plot.x, y: plot.y, w: plot.w ?? PLOT_W, h: plot.h ?? PLOT_H }).y;

/** Where a resident's window light sits on its house, in world px (the left wall, GUL-2690). */
const windowSpot = (plot) => {
  const anchor = houseAnchor(plot.house);
  return { x: anchor.x + 44, y: anchor.y - 124, w: 40, h: 56 };
};

/**
 * The town the page draws by default: `new Town(scene, { season })`, then one `addOffice`
 * per agent, exactly like the Building it replaces.
 */
export class Town {
  constructor(scene, { season = 'winter', margin = GRASS_MARGIN } = {}) {
    this.scene = scene;
    this.season = season;
    this.margin = margin;
    this.offices = new Map(); // agentId -> resident (what main.js, the rig and the roster use)
    this.agents = []; // agent ids, in plot order
    this.layout = layoutTown([]);
    this.grid = buildTownGrid(this.layout);
    this.ground = null;
    this.shell = []; // ground, fences, houses and props, cleared and redrawn on a rebuild
    this.houses = new Map(); // plot index -> house picture, always solid (GUL-2954)
    this.rooms = new Map(); // plot index -> the room images, drawn off the map
    this.openIndex = null; // the plot whose room the house dialog has open, if any
    this.looks = []; // one window overlay per resident
    this.idleSince = new Map();
    this.shade = scene.add.rectangle(0, 0, 1, 1, NIGHT_COLOR, 1).setOrigin(0, 0).setDepth(200000);
    this.draw();
    scene.events.on('update', () => {
      this.updateShade();
      this.updateLabels();
    });
    scene.time.addEvent({ delay: LOOK_MS, loop: true, callback: () => this.updateLooks() });
    this.updateShade();
  }

  // the town's own iso box, the grass margin excluded (GUL-2690)
  get bounds() {
    const b = isoBox(this.layout.bounds);
    return new Phaser.Geom.Rectangle(b.x, b.y, b.w, b.h);
  }

  // the plots, the cowork and the roads, without the grass: what the overview frames
  get frame() {
    const f = townFrame(this.layout);
    return new Phaser.Geom.Rectangle(f.x, f.y, f.w, f.h);
  }

  /** GUL-2584, GUL-2612, GUL-2690: the world-px point the overview centres on — the plaza's
   * centre through the projection. */
  get overviewFocus() {
    const c = this.layout.centre;
    return tileCentre(c.x, c.y);
  }

  /** GUL-2584: one house picture's width in world px — what keeps a house readable on screen. */
  get houseWidth() {
    const plot = this.layout.plots[0];
    return plot ? houseAnchor(plot.house).w : (PLOT_W - 2 + PLOT_H - 2) * 16;
  }

  // everything worth scrolling to: the town plus its grass margin and a roof-height of sky
  get worldBounds() {
    const w = townWorld(this.layout);
    return new Phaser.Geom.Rectangle(w.x, w.y, w.w, w.h);
  }

  get night() {
    return isNight(new Date());
  }

  /** The resident a click at a world point belongs to (GUL-2405): its plot or its desk. */
  officeAt(wx, wy) {
    const t = unproject(wx, wy);
    const hit = townHit(this.layout, t.tx, t.ty);
    return hit ? this.offices.get(this.agents[hit.index]) || null : null;
  }

  addOffice(agentId, { arrive = true } = {}) {
    if (this.offices.has(agentId)) return this.offices.get(agentId);
    const index = this.agents.length;
    this.agents.push(agentId);
    // a plot and a desk never move once they exist and the cowork is fixed, so a redraw is
    // the whole rebuild: the residents already here keep the zones they had. The room is the
    // agent's house kind, so the plot is drawn as the house the registry named.
    this.layout = layoutTown(townAgentsFor(this.agents));
    this.grid = buildTownGrid(this.layout);
    for (const resident of this.offices.values()) resident.rebind(this.layout, this.grid);
    this.draw();
    const resident = this.makeResident(agentId, index, arrive);
    this.offices.set(agentId, resident);
    this.scene.events.emit('building-grew', resident);
    return resident;
  }

  /** One agent as a walking resident: its house, its zones and its character. */
  makeResident(agentId, index, arrive) {
    const scene = this.scene;
    const plot = this.layout.plots[index];
    const layout = this.layout;
    const self = this;

    // A resident walks on the town grid with its own room opened up: houseGrid() leaves the
    // roads and every other house as they are, and makes this room's floor and door walkable.
    const roomGrid = (nextLayout, townGrid) => {
      const nextPlot = nextLayout.plots[index];
      const interior = self.layoutInterior(agentId, nextPlot.kind);
      return interior ? houseGrid(townGrid, nextPlot, interior) : townGrid;
    };
    const roomZones = (nextLayout) => {
      const zones = townZones(nextLayout, index);
      const interior = self.layoutInterior(agentId, nextLayout.plots[index].kind);
      if (interior) {
        const target = homeTarget(agentId, nextLayout.plots[index].kind, Date.now(), interior);
        // homeTarget answers in room tiles; a zone is an absolute town tile
        if (target.tile) zones.rest = homeTile(nextLayout.plots[index], target.tile);
      }
      return zones;
    };

    const homeGrid = roomGrid(layout, this.grid);
    const nav = {
      scene,
      zones: roomZones(layout),
      grid: homeGrid,
      tileToWorld: tileCentre,
      path: (from, to) => townPath(nav.grid, from, to),
      // helpers.js walks its bots in room-local tiles; the town's zones are already absolute
      ox: 0,
      oy: 0,
      originX: 0,
      widthTiles: layout.width,
      blocked: homeGrid.blocked,
    };
    nav.nav = nav;
    const resident = {
      agentId,
      slot: index,
      roomType: plot.kind,
      scene,
      plot,
      zones: nav.zones,
      nav,
      ox: 0,
      oy: 0,
      originX: 0,
      widthTiles: layout.width,
      blocked: homeGrid.blocked,
      tide: { tx: plot.door.tx, ty: plot.door.ty },
      get heightTiles() {
        return this.layout ? this.layout.height : homeGrid.height;
      },
      lightsOn: true,
      layout,
      // lights out while the agent sleeps: the window goes dark and the Zzz goes up
      setLights(on) {
        if (on === this.lightsOn) return;
        this.lightsOn = on;
        if (!on) {
          this.look = 'asleep';
          this.window.setAlpha(windowAlpha('asleep', 1));
          this.window.setFillStyle(0x33507a, 1);
        }
        if (this.character) this.character.zzz.setVisible(!on);
      },
      rebind(nextLayout, nextGrid) {
        this.layout = nextLayout;
        this.grid = roomGrid(nextLayout, nextGrid);
        this.zones = roomZones(nextLayout) || this.zones;
        nav.grid = this.grid;
        nav.zones = this.zones;
        this.blocked = this.grid.blocked;
        nav.blocked = this.grid.blocked;
      },
      loopSprites: new Map(),
    };
    resident.tileToWorld = nav.tileToWorld;
    const plotBox = isoBox({ x: plot.x, y: plot.y, w: PLOT_W, h: PLOT_H });
    resident.bounds = new Phaser.Geom.Rectangle(plotBox.x, plotBox.y, plotBox.w, plotBox.h);
    const sheet = scene.textures.exists('sheet-office-01')
      ? 'sheet-office-01'
      : ensureCharacterSheet(scene, `ph-sheet-${agentId}`, AGENT_COLORS[index % AGENT_COLORS.length]);
    const start = arrive ? resident.zones.entry : resident.zones.work;
    resident.character = new AgentCharacter(nav, { agentId, sheetKey: sheet, start });
    resident.helpers = new Helpers(resident);

    // the window light: a sign on the house front, above the house picture, never in the room
    const spot = windowSpot(plot);
    resident.window = scene.add.rectangle(spot.x, spot.y, spot.w, spot.h, 0xffd27a, 1).setOrigin(0, 0)
      .setDepth(houseDepthOf(plot) + 1).setAlpha(0);
    // the label rides the character (updateLabels), it is not pinned to the door tile
    resident.nameplate = scene.add.text(0, 0, agentId, {
      fontFamily: 'monospace', fontSize: `${NAMEPLATE_SCREEN_PX}px`, color: COLORS.label,
      stroke: COLORS.labelShadow, strokeThickness: 3,
    }).setOrigin(0.5, 0).setDepth(100000);
    resident.look = 'away';
    this.looks.push(resident);
    this.placeLabel(resident);
    this.idleSince.set(agentId, Date.now());
    this.updateLook(resident, Date.now());
    this.syncLoops(resident);
    return resident;
  }

  setLights(agentId, on) {
    const resident = this.offices.get(agentId);
    if (resident) resident.setLights(on);
  }

  /** The interior map of a house kind, loaded by main.js as `interior-<kind>`. */
  interiorFor(kind) {
    return interiorForKind(this.scene, kind);
  }

  /** This agent's stable layout of a house kind, or null until the map is loaded. */
  layoutInterior(agentId, kind) {
    const raw = this.interiorFor(kind);
    return raw ? interiorVariant(raw, layoutVariant(agentId, kind, VARIANTS)) : null;
  }

  /**
   * GUL-2338: what the agent is doing at home right now and where in its own room — the
   * layout variant is stable per agent, homeTarget follows homeActivity, and loopsFor names
   * the ambient loops the room plays. Null until main.js has loaded the interior map.
   */
  homeAt(resident, now) {
    const interior = this.layoutInterior(resident.agentId, resident.roomType);
    if (!interior) return null;
    const target = homeTarget(resident.agentId, resident.roomType, now, interior);
    return { interior, target, loops: loopsFor(interior, target) };
  }

  /** How a house looks from outside, re-read from the character's own state. */
  updateLook(resident, now) {
    const st = (resident.character.walking && resident.character.target) || resident.character.state || {};
    const moving = resident.character.walking || resident.character.seated;
    const last = this.idleSince.get(resident.agentId) ?? now;
    if (moving || st.zone !== 'rest') this.idleSince.set(resident.agentId, now);
    const idleMs = now - (this.idleSince.get(resident.agentId) ?? now);
    const look = houseLook(st, { instant: new Date(now), idleMs });
    const home = this.homeAt(resident, now);
    const loops = home ? home.loops : [];
    resident.home = home;
    resident.loops = loops;
    if (home && home.target.tile) {
      // the rest zone is the tile homeActivity() picked, inside the room rather than the door,
      // in absolute town tiles like every other zone
      resident.zones.rest = homeTile(resident.plot, home.target.tile);
      resident.nav.zones = resident.zones;
    }
    const changed = look !== resident.look;
    resident.look = look;
    // the window light never moves into the room: it keeps its spot on the house front, and
    // only its colour follows the look — blue while the tv flickers, warm otherwise, dark for
    // every look that is not home. Its alpha belongs to the house (windowAlpha).
    const spot = windowSpot(resident.plot);
    resident.window.setPosition(spot.x, spot.y);
    resident.window.setFillStyle(
      look === 'home' && loops.includes('tv_flicker') ? 0x9fd0ff : look === 'home' ? 0xffd27a : 0x33507a,
      1,
    );
    resident.window.setAlpha(windowAlpha(look, 1));
    if (changed) resident.character.zzz.setVisible(look === 'asleep');
    return look;
  }

  /** Keep one resident's name label under its feet, wherever it stands. */
  placeLabel(resident) {
    const sprite = resident.character && resident.character.sprite;
    if (!sprite || !resident.nameplate) return;
    resident.nameplate.setPosition(Math.round(sprite.x), Math.round(sprite.y) + 2);
  }

  /**
   * Every label follows its character and stays 12 screen px: the scale is 1 / camera zoom, so
   * the camera's zoom cancels. Overlapping labels are hidden in join order, every frame.
   */
  updateLabels() {
    const zoom = this.scene.cameras.main.zoom;
    const residents = [...this.offices.values()];
    const boxes = [];
    for (const resident of residents) {
      this.placeLabel(resident);
      if (resident.nameplate) resident.nameplate.setScale(1 / zoom);
      const plate = resident.nameplate;
      if (plate) {
        boxes.push({
          x: plate.x - plate.displayWidth / 2, y: plate.y,
          w: plate.displayWidth, h: plate.displayHeight,
        });
      }
    }
    const shown = labelsShown(boxes);
    residents.forEach((resident, i) => {
      if (resident.nameplate) resident.nameplate.setVisible(shown[i]);
    });
  }

  updateLooks() {
    const now = Date.now();
    for (const resident of this.looks) {
      this.updateLook(resident, now);
      this.syncLoops(resident);
    }
  }

  /**
   * Draw one sprite per ambient loop the resident's current room plays, over the prop the
   * loop belongs to. The loop frames are separate published images, so the sprite swaps its
   * texture on a timer rather than using a spritesheet animation.
   */
  syncLoops(resident) {
    if (!resident || !resident.plot) return;
    const want = new Set(Array.isArray(resident.loops) ? resident.loops : []);
    const sprites = resident.loopSprites || (resident.loopSprites = new Map());
    for (const [name, sprite] of sprites) {
      if (want.has(name)) continue;
      if (sprite.loopTimer) sprite.loopTimer.remove(false);
      sprite.destroy();
      sprites.delete(name);
    }
    const interior = resident.home && resident.home.interior;
    if (!interior) return;
    const scene = this.scene;
    const plot = resident.plot;
    for (const name of want) {
      if (sprites.has(name)) continue;
      const prop = objectsOf(interior, 'furniture').find((o) => o.name === LOOP_PROP[name]);
      if (!prop) continue;
      const tx = Number(prop.tx);
      const ty = Number(prop.ty);
      const w = objectSize(prop, 'w');
      const h = objectSize(prop, 'h');
      if (!Number.isInteger(tx) || !Number.isInteger(ty)) continue;
      const o = roomTile(plot.house.x, plot.house.y);
      const anchor = footAnchor({
        x: o.tx + tx, y: o.ty + ty, w, h,
      });
      // GUL-3037: steam and bubbles rise out of the prop's own still picture, so the
      // emitter is drawn before the frame loops go looking for any pictures to cycle.
      const art = `interior-prop-${prop.name}`;
      const picture = PARTICLE_LOOPS[name] && scene.textures.exists(art)
        ? scene.textures.get(art).getSourceImage() : null;
      const origin = particleOrigin(name, anchor, picture && picture.height);
      let sprite;
      if (origin) {
        sprite = this.particleEmitter(name, origin.x, origin.y, anchor.y + 2);
      } else {
        const frames = loopFrameKeys(name, (key) => scene.textures.exists(key));
        if (!frames.length) continue;
        sprite = scene.add.image(anchor.x, anchor.y, frames[0]).setOrigin(0.5, 1)
          .setDepth(anchor.y + 1);
        if (frames.length > 1) {
          let frame = 0;
          sprite.loopTimer = scene.time.addEvent({
            delay: 260,
            loop: true,
            callback: () => {
              frame = (frame + 1) % frames.length;
              sprite.setTexture(frames[frame]);
            },
          });
        }
      }
      this.shell.push(sprite);
      sprites.set(name, sprite);
      // the loop is a sprite, not part of the room texture: the prop stays under it
      if (w < 1 || h < 1) {
        sprite.alwaysHidden = true;
        sprite.setVisible(false);
      }
    }
  }

  /**
   * One particle emitter (GUL-3037): the loop's particles are born at (x, y) on its prop, rise
   * `rise` px over their life and fade out without ever scaling. The one 2 x 2 px white texture
   * is baked once per scene and tinted per loop, so steam and bubbles are the same tiny square.
   */
  particleEmitter(name, x, y, depth) {
    const loop = PARTICLE_LOOPS[name];
    const scene = this.scene;
    if (!scene.textures.exists(PARTICLE_LOOP_TEXTURE)) {
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1).fillRect(0, 0, loop.px, loop.px);
      g.generateTexture(PARTICLE_LOOP_TEXTURE, loop.px, loop.px);
      g.destroy();
    }
    const climb = (loop.rise * 1000) / loop.lifespan; // px/s: rise px up by the end of its life
    return scene.add.particles(x, y, PARTICLE_LOOP_TEXTURE, {
      lifespan: loop.lifespan,
      frequency: loop.frequency,
      quantity: 1,
      x: { min: -loop.spread, max: loop.spread },
      speedX: { min: -loop.spread, max: loop.spread },
      speedY: -climb,
      alpha: { start: loop.fade[0], end: loop.fade[1] },
      scale: loop.scale,
      tint: loop.tint,
    }).setDepth(depth);
  }

  updateShade() {
    const b = townWorld(this.layout);
    const night = this.night;
    this.shade.setPosition(b.x, b.y).setSize(b.w, b.h);
    this.shade.setAlpha(night ? NIGHT_ALPHA : 0);
    this.updateRoofs();
  }

  /**
   * GUL-2954: every house picture stays solid at every zoom; the only room on screen is the
   * one the house dialog has open (this.openIndex). Every room and its ambient loops are drawn
   * off the map (ROOM_OFFSET), so nothing shows through a house. The window light on the house
   * front belongs to the house and keeps its alpha.
   */
  updateRoofs() {
    if (!this.houses || !this.houses.size) return;
    for (const [index, picture] of this.houses) {
      picture.setAlpha(1);
      const open = index === this.openIndex;
      const room = this.rooms && this.rooms.get(index);
      if (room) for (const img of room) img.setVisible(open);
      const resident = this.residentOnPlot(index);
      if (resident) {
        resident.window.setAlpha(windowAlpha(resident.look, 1));
        // the ambient loop overlays (steam, tv flicker, ...) are interior-prop-* images too:
        // they belong to the room and are visible with it
        if (resident.loopSprites) {
          for (const sprite of resident.loopSprites.values()) {
            if (!sprite.alwaysHidden) sprite.setVisible(open);
          }
        }
      }
    }
  }

  /**
   * GUL-2954: the resident whose house was clicked, or null. The town tile under the pointer is
   * inside a house footprint (insideHouse) or, at worst, inside its plot; a desk is never a house.
   */
  houseAt(wx, wy) {
    const t = unproject(wx, wy);
    const tx = Math.floor(t.tx);
    const ty = Math.floor(t.ty);
    for (const resident of this.offices.values()) {
      const plot = resident.plot;
      if (!plot) continue;
      if (insideHouse(plot, tx, ty)) return resident;
      const x = Number.isInteger(plot.x) ? plot.x : 0;
      const y = Number.isInteger(plot.y) ? plot.y : 0;
      const w = plot.w ?? PLOT_W;
      const h = plot.h ?? PLOT_H;
      if (tx >= x && tx < x + w && ty >= y && ty < y + h) return resident;
    }
    return null;
  }

  /** The resident whose house sits on this plot index, if one has joined yet. */
  residentOnPlot(index) {
    for (const resident of this.offices.values()) {
      if (resident.plot && resident.plot.index === index) return resident;
    }
    return null;
  }

  // ---- painting ----------------------------------------------------------------------

  clear() {
    for (const obj of this.shell) {
      if (obj.loopTimer) obj.loopTimer.remove(false);
      obj.destroy();
    }
    this.shell = [];
    this.houses.clear();
    if (this.rooms) this.rooms.clear();
    for (const resident of this.offices.values()) {
      if (resident.loopSprites) resident.loopSprites.clear();
    }
    for (const key of [this.ground, 'town-edge']) {
      if (key && this.scene.textures.exists(key)) this.scene.textures.remove(key);
    }
    this.ground = null;
  }

  /** Ground, houses, desks, shared spots and decor — everything that follows from the layout. */
  draw() {
    this.clear();
    this.drawGround();
    this.drawCowork();
    this.drawDecor();
    this.drawRooms();
    this.drawHouses();
    for (const resident of this.offices.values()) this.syncLoops(resident);
  }

  /**
   * The room behind every house, drawn off the map at ROOM_OFFSET: its floor and back wall,
   * then each furniture prop anchored at the bottom of its footprint. The images are kept per
   * plot index in `this.rooms`; only the room the dialog has open is visible (GUL-2954).
   */
  drawRooms() {
    const scene = this.scene;
    if (!this.rooms) this.rooms = new Map();
    for (const plot of this.layout.plots) {
      const agentId = this.agents[plot.index];
      const interior = this.layoutInterior(agentId, plot.kind);
      if (!interior) continue;
      const variant = layoutVariant(agentId, plot.kind, VARIANTS);
      const room = roomTexture(scene, plot.kind, variant, interior);
      const images = [];
      const local = isoBox({ x: 0, y: 0, w: interior.width, h: interior.height });
      const o = roomTile(plot.house.x, plot.house.y);
      const corner = project(o.tx, o.ty);
      const floor = scene.add.image(corner.x + local.x, corner.y + local.y, room)
        .setOrigin(0, 0).setDepth(corner.y - 1);
      this.shell.push(floor);
      images.push(floor);
      for (const prop of objectsOf(interior, 'furniture')) {
        const key = roomPropKey(prop.name, (k) => scene.textures.exists(k));
        if (key === null) continue;
        if (isFloorProp(prop.name)) continue; // baked into the floor, so it lies flat
        const tx = Number(prop.tx);
        const ty = Number(prop.ty);
        if (!Number.isInteger(tx) || !Number.isInteger(ty)) continue;
        const anchor = footAnchor({
          x: o.tx + tx, y: o.ty + ty, w: objectSize(prop, 'w'), h: objectSize(prop, 'h'),
        });
        const img = scene.add.image(anchor.x, anchor.y, key).setOrigin(0.5, 1).setDepth(anchor.y + 1);
        this.shell.push(img);
        images.push(img);
      }
      this.rooms.set(plot.index, images);
    }
  }

  drawGround() {
    const scene = this.scene;
    const { width, height } = this.layout;
    const key = 'town-ground';
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const box = isoBox({ x: 0, y: 0, w: width, h: height });
    const tex = scene.textures.createCanvas(key, box.w, box.h);
    const c = tex.context;
    c.imageSmoothingEnabled = false;
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        const name = groundTileAt(this.layout, tx, ty);
        const art = name.startsWith('road_') ? dirtRoadTexture(scene, name) : townTileKey(name);
        const src = scene.textures.get(placeholder(scene, art, name)).getSourceImage();
        const p = project(tx, ty);
        blitDiamond(c, src, p.x - box.x, p.y - box.y);
      }
    }
    for (const plot of this.layout.plots) {
      for (const piece of fenceTiles(plot)) {
        const src = scene.textures.get(placeholder(scene, townTileKey(piece.name), piece.name)).getSourceImage();
        const p = project(piece.tx, piece.ty);
        blitDiamond(c, src, p.x - box.x, p.y - box.y);
      }
    }
    tex.refresh();
    this.ground = key;
    const img = scene.add.image(box.x, box.y, key).setOrigin(0, 0).setDepth(-5000);
    this.shell.push(img);
    // grass over the whole world (margin and sky included), so the overview never ends on the
    // map's last tile and no corner of the window shows the page background (GUL-2690)
    const grass = ['grass_a', 'grass_b', 'grass_c']
      .map((name) => scene.textures.get(placeholder(scene, townTileKey(name), name)).getSourceImage());
    const world = townWorld(this.layout);
    const edge = scene.textures.createCanvas('town-edge', Math.ceil(world.w), Math.ceil(world.h));
    const e = edge.context;
    e.imageSmoothingEnabled = false;
    const corners = [
      unproject(world.x, world.y), unproject(world.x + world.w, world.y),
      unproject(world.x, world.y + world.h), unproject(world.x + world.w, world.y + world.h),
    ];
    const pad = 3;
    const tx0 = Math.floor(Math.min(...corners.map((p) => p.tx))) - pad;
    const tx1 = Math.ceil(Math.max(...corners.map((p) => p.tx))) + pad;
    const ty0 = Math.floor(Math.min(...corners.map((p) => p.ty))) - pad;
    const ty1 = Math.ceil(Math.max(...corners.map((p) => p.ty))) + pad;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const p = project(tx, ty);
        const cxp = p.x - world.x;
        const cyp = p.y - world.y;
        if (cxp > world.w || cyp > world.h || cxp + ISO_W < 0 || cyp + ISO_H < 0) continue;
        const src = grass[hashName(`${tx},${ty}`) % grass.length];
        blitDiamond(e, src, cxp, cyp);
      }
    }
    edge.refresh();
    this.shell.unshift(scene.add.image(world.x, world.y, 'town-edge').setOrigin(0, 0).setDepth(-5001));
  }

  drawHouses() {
    const scene = this.scene;
    const has = (key) => scene.textures.exists(key);
    for (const plot of this.layout.plots) {
      const anchor = houseAnchor(plot.house);
      const art = houseArtKey(plot.kind, has);
      const key = art === null ? houseTexture(scene, plot.kind) : art;
      const img = scene.add.image(anchor.x, anchor.y, key)
        .setOrigin(0, 1)
        .setDepth(houseDepthOf(plot));
      this.shell.push(img);
      this.houses.set(plot.index, img);
    }
    this.updateRoofs();
  }

  // the cowork: the generated shell, the chair of every layout desk, and the four shared spots
  // town-life.js names. Without the shell it is today's cowork: desk blocks only (GUL-2870,
  // GUL-2884).
  drawCowork() {
    const scene = this.scene;
    const art = coworkArtKeys((key) => scene.textures.exists(key));
    if (art.shell !== null) {
      const placement = coworkPlacement(this.layout.cowork);
      const img = scene.add.image(placement.x, placement.y, art.shell)
        .setOrigin(0, 1).setDepth(placement.depth);
      this.shell.push(img);
    }
    for (const d of this.layout.desks) {
      if (art.desk === null) {
        const a = footAnchor({ x: d.tx, y: d.ty, w: 1, h: 1 });
        const block = furnitureTexture(scene, 'desk');
        const img = scene.add.image(a.x, a.y, block).setOrigin(0.5, 1).setDepth(a.y);
        this.shell.push(img);
        continue;
      }
      const at = coworkDeskPlacement(d);
      const img = scene.add.image(at.x, at.y, art.desk).setOrigin(0.5, 1).setDepth(at.y);
      if (at.flipX) img.setFlipX(at.flipX);
      this.shell.push(img);
    }
    const spots = [
      ['coffee', { tx: 8, ty: 1 }, 2],
      ['rack', { tx: 12, ty: 1 }, 2],
      ['bay', { tx: 8, ty: 7 }, 2],
      ['books', { tx: 12, ty: 7 }, 2],
    ];
    for (const [kind, at, size] of spots) {
      const key = furnitureTexture(scene, kind);
      const a = footAnchor({
        x: this.layout.cowork.x + at.tx,
        y: this.layout.cowork.y + at.ty,
        w: size,
        h: size,
      });
      const img = scene.add.image(a.x, a.y, key).setOrigin(0.5, 1).setDepth(a.y - 1);
      this.shell.push(img);
    }
  }

  drawDecor() {
    const scene = this.scene;
    for (const item of townDecor(this.layout)) {
      const key = placeholder(scene, townPropKey(item.name), item.name);
      const a = footAnchor({ x: item.tx, y: item.ty, w: 1, h: 1 });
      const img = scene.add.image(a.x, a.y, key).setOrigin(0.5, 1).setDepth(a.y);
      this.shell.push(img);
    }
  }

  destroy() {
    this.clear();
    for (const resident of this.looks) {
      resident.window.destroy();
      resident.nameplate.destroy();
    }
    this.looks = [];
    this.shade.destroy();
  }
}
