// Interiors (GUL-2338): the room behind every Lodge house door. The maps under
// frontend/v3/maps/interiors/ are Tiled JSON (10x8 tiles of 32 px), the art is published by
// scripts/v3/publish_interior_art.py, and everything here is pure: no Phaser, no DOM, no I/O,
// so the renderer and the Node tests derive the same layout in any process time zone.
//
//   SHARED_PROPS        the props every home holds (every map names all of them)
//   HOBBY_PROPS         { [kind]: [prop, ...] } — the own props of each kind
//   INTERIOR_ZOOM       2 — the integer zoom an interior is drawn at
//   interiorVariant(x, v) 0 = x, 1 = mirrored in x, 2 = 1 with the rug recoloured
//   isFloorProp(name)  true for rugs: they lie flat on the floor, under everything else
//   interiorGrid(interior) walkability over a map, same shape as buildTownGrid
//   entryTile(side)     the clear tile just inside the south/north/east/west door
//   homeTarget(...)     homeActivity(...) plus the tile of its spot in an interior
//   ROOM_OFFSET         every room is drawn this many tiles off the map (GUL-2954)
//   roomTile(tx, ty)    the off-map tile a town tile's room content is drawn at
//   insideHouse(plot, tx, ty)  true when a town tile is inside that plot's house footprint
//   dialogZoom(box, room)  the whole-number zoom at which a room fits the dialog box
//   ROOM_BACKDROP        '#9fb3b8' — the slate the dialog camera paints round a room (GUL-2984)
//   DIALOG_PAD           16 — the slate margin round the room, in screen px
//   roomBounds(rects)   the union of a room's bounds rects, in world px
//   dialogSpace(viewport)  the most screen space the dialog's room box may take
//   dialogFrame(space, bounds)  zoom and CSS size of the room box for a room's bounds
//   backdropHole(viewport, rect)  CSS clip-path cutting the room box out of the backdrop
//   loopsFor(interior, activity) the ambient loops a room plays

import { HOME_KINDS, homeActivity } from './homelife.js';

export const MAP_W = 10;
export const MAP_H = 8;
export const TILE_PX = 32;
export const INTERIOR_ZOOM = 2;
export const VARIANTS = 3;

// GUL-2954: every room is drawn this many tiles down-right of its house, far off the map,
// so no room is ever drawn on the town; the house dialog's own camera looks at it there.
export const ROOM_OFFSET = 4096;

/** The off-map tile where a town tile's room content is drawn. */
export function roomTile(tx, ty) {
  return { tx: tx + ROOM_OFFSET, ty: ty + ROOM_OFFSET };
}

/** True when town tile (tx, ty) is inside the house footprint (MAP_W x MAP_H) of `plot`. */
export function insideHouse(plot, tx, ty) {
  const h = plot && plot.house;
  if (!h) return false;
  return tx >= h.x && tx < h.x + MAP_W && ty >= h.y && ty < h.y + MAP_H;
}

/**
 * The dialog camera's zoom: the largest whole number from 1 to INTERIOR_ZOOM at which a room
 * picture of `room` { w, h } px fits in the box { w, h } screen px; 1 when even that does not fit.
 */
export function dialogZoom(box, room) {
  for (let z = INTERIOR_ZOOM; z > 1; z--) {
    if (room.w * z <= box.w && room.h * z <= box.h) return z;
  }
  return 1;
}

// GUL-2984: the dialog no longer swims a room in dark fill. The camera paints this slate round
// the room, the room box is the room's own bounds at the dialog zoom plus DIALOG_PAD on every
// side, and the camera viewport is that box's inside.
export const ROOM_BACKDROP = '#9fb3b8';
export const DIALOG_PAD = 16; // CSS px between the room and the frame, each side

/** Union of Phaser bounds ({x, y, width, height}) as {x, y, w, h}; null for no rects. */
export function roomBounds(rects) {
  const list = Array.isArray(rects) ? rects : [];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of list) {
    if (!rect || typeof rect !== 'object') continue;
    const w = Number(rect.width);
    const h = Number(rect.height);
    const x = Number(rect.x);
    const y = Number(rect.y);
    if (!(w > 0) || !(h > 0) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
  }
  if (!(right > left) || !(bottom > top)) return null;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The most screen space the room box may take in a viewport {w, h}. */
export function dialogSpace(viewport) {
  return {
    w: Math.min(640, Math.floor(viewport.w * 0.92)),
    h: Math.min(440, Math.floor(viewport.h * 0.55)),
  };
}

/** Zoom and CSS size of the room box for a room's bounds {w, h} inside space {w, h}. */
export function dialogFrame(space, bounds) {
  const zoom = dialogZoom({ w: space.w - 2 * DIALOG_PAD, h: space.h - 2 * DIALOG_PAD }, bounds);
  return {
    zoom,
    w: Math.ceil(bounds.w * zoom) + 2 * DIALOG_PAD,
    h: Math.ceil(bounds.h * zoom) + 2 * DIALOG_PAD,
  };
}

/**
 * CSS clip-path cutting `rect` ({left, top, width, height}) out of `viewport` ({w, h}), or
 * 'none' when there is no rect. Outer ring clockwise, hole anticlockwise, left/top floored and
 * right/bottom ceiled so the hole stays open under either fill rule.
 */
export function backdropHole(viewport, rect) {
  if (!rect || typeof rect !== 'object' || !viewport || typeof viewport !== 'object') return 'none';
  const vw = Number(viewport.w);
  const vh = Number(viewport.h);
  const left = Number(rect.left);
  const top = Number(rect.top);
  const width = Number(rect.width);
  const height = Number(rect.height);
  if (
    !(vw > 0) || !(vh > 0) || !Number.isFinite(vw) || !Number.isFinite(vh) ||
    !(width > 0) || !(height > 0) || !Number.isFinite(left) || !Number.isFinite(top) ||
    !Number.isFinite(width) || !Number.isFinite(height)
  ) {
    return 'none';
  }
  const l = Math.floor(left);
  const t = Math.floor(top);
  const r = Math.ceil(left + width);
  const b = Math.ceil(top + height);
  return `polygon(evenodd, 0px 0px, ${vw}px 0px, ${vw}px ${vh}px, 0px ${vh}px, 0px 0px, ${l}px ${t}px, ${l}px ${b}px, ${r}px ${b}px, ${r}px ${t}px, ${l}px ${t}px)`;
}

export const SHARED_PROPS = [
  'bed',
  'shelf',
  'tv',
  'plant_a',
  'cat_basket',
  'couch',
  'armchair',
  'stove',
  'table_2chairs',
];

export const HOBBY_PROPS = {
  manor: ['piano', 'writing_desk'],
  mystery: ['cauldron', 'old_map'],
  ops: ['monitors', 'soldering_bench'],
  workshop: ['workbench'],
  watchtower: ['logbook_desk', 'telescope_window'],
  library: ['book_piles', 'window_seat'],
  writer: ['typewriter_desk', 'cork_board'],
  career: ['ironing_board', 'lectern'],
  atelier: ['easel', 'sketch_table'],
  sandstone: ['potted_palms', 'scroll_table'],
  cottage: ['knitting_chair'],
};

// GUL-2540: the green rug art reads as a patch of grass at any zoom, so it is never used:
// variant 2 recolours the blue rug red, the red one blue, and the unused green one red.
const RUG_NEXT = { rug_blue: 'rug_red', rug_red: 'rug_blue', rug_green: 'rug_red' };

/**
 * Whether a prop lies flat on the floor (a rug) instead of standing on it. A floor prop is
 * drawn under every other prop and under the character, so it never sorts against them.
 */
export function isFloorProp(name) {
  return /^rug_/.test(String(name ?? ''));
}

// The clear tile in front of each compass door: the first room tile behind the door. The
// maps keep these open in every variant because the room is mirrored but the doors are not.
export const ENTRIES = {
  south: { tx: 5, ty: 7 },
  north: { tx: 5, ty: 1 },
  east: { tx: 9, ty: 4 },
  west: { tx: 0, ty: 4 },
};

const clone = (value) => JSON.parse(JSON.stringify(value));

const layerNamed = (interior, name) => {
  const layers = Array.isArray(interior && interior.layers) ? interior.layers : [];
  return layers.find((layer) => layer && layer.name === name) || null;
};

const objectsNamed = (interior, name) => {
  const layer = layerNamed(interior, name);
  return layer && Array.isArray(layer.objects) ? layer.objects : [];
};

const nameOf = (value) => String((value && (value.name ?? value.id ?? value.loop)) ?? '');

const propWidth = (object) => (Number.isInteger(object.w) && object.w > 0 ? object.w : 1);
const propHeight = (object) => (Number.isInteger(object.h) && object.h > 0 ? object.h : 1);

/**
 * One layout variant of an interior map:
 *   0 — the map itself (the same object, not a copy);
 *   1 — mirrored in x: furniture tx -> MAP_W - tx - w, spots tx -> MAP_W - 1 - tx;
 *   2 — variant 1 with the rug recoloured (blue -> red, see RUG_NEXT).
 * Pure and repeatable: the same (map, variant) always gives a deep-equal answer.
 */
export function interiorVariant(interior, variant = 0) {
  if (!variant) return interior;
  const out = clone(interior);
  const furniture = layerNamed(out, 'furniture');
  if (furniture && Array.isArray(furniture.objects)) {
    for (const object of furniture.objects) {
      if (!Number.isInteger(object.tx)) continue;
      object.tx = MAP_W - object.tx - propWidth(object);
      if (Number.isFinite(object.x)) object.x = object.tx * TILE_PX;
    }
  }
  const spots = layerNamed(out, 'spots');
  if (spots && Array.isArray(spots.objects)) {
    for (const object of spots.objects) {
      if (!Number.isInteger(object.tx)) continue;
      object.tx = MAP_W - 1 - object.tx;
      if (Number.isFinite(object.x)) object.x = object.tx * TILE_PX;
    }
  }
  if (variant >= 2) {
    for (const object of objectsNamed(out, 'furniture')) {
      if (RUG_NEXT[object.name]) object.name = RUG_NEXT[object.name];
    }
  }
  return out;
}

/**
 * Walkability over an interior: the wall row and the furniture footprints are blocked, rugs
 * are walkable. The shape matches buildTownGrid so townPath() can walk a room unchanged.
 */
export function interiorGrid(interior) {
  const width = Number.isInteger(interior && interior.width) ? interior.width : MAP_W;
  const height = Number.isInteger(interior && interior.height) ? interior.height : MAP_H;
  const blocked = Array.from({ length: height }, () => new Array(width).fill(false));
  if (height > 0) blocked[0].fill(true); // the north wall
  for (const object of objectsNamed(interior, 'furniture')) {
    const name = nameOf(object);
    if (isFloorProp(name)) continue;
    const tx = Number(object.tx);
    const ty = Number(object.ty);
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) continue;
    const w = propWidth(object);
    const h = propHeight(object);
    for (let y = ty; y < ty + h; y++) {
      for (let x = tx; x < tx + w; x++) {
        if (y >= 0 && y < height && x >= 0 && x < width) blocked[y][x] = true;
      }
    }
  }
  return { width, height, blocked };
}

/**
 * The map behind a Phaser tilemap cache entry ({ format, data }) or a bare Tiled map.
 * Anything else (null, undefined, {}) is not a map and gives null.
 */
export function tiledData(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (entry.data && typeof entry.data === 'object') return entry.data;
  if (Array.isArray(entry.layers)) return entry;
  return null;
}

const normalisePath = (path) => String(path ?? '').replace(/^\/+/, '').replace(/\/{2,}/g, '/');

const entryName = (entry) => {
  if (typeof entry.name === 'string' && entry.name) return entry.name.replace(/\.png$/, '');
  const file = String(entry.file ?? '').split('/').pop() || '';
  return file.replace(/\.png$/, '');
};

const isTileEntry = (entry) => {
  const folder = String(entry.folder ?? '');
  const file = String(entry.file ?? '');
  if (folder === 'tiles' || file.includes('/tiles/')) return true;
  if (folder === 'props' || file.includes('/props/')) return false;
  return /^(floor|wall)_/.test(entryName(entry));
};

/**
 * Every published interior file as [key, path] pairs, from the parsed
 * assets/town/interior/index.json: interior-tile-<name> / interior-prop-<name>, the path
 * relative to frontend/v3/ and with the index's doubled slashes normalised away.
 */
export function interiorArt(index) {
  const list = Array.isArray(index) ? index : Array.isArray(index && index.files) ? index.files : [];
  const out = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const name = entryName(entry);
    if (!name) continue;
    const tile = isTileEntry(entry);
    const fallback = `${tile ? 'tiles' : 'props'}/${name}.png`;
    out.push([`interior-${tile ? 'tile' : 'prop'}-${name}`, normalisePath(entry.file ?? fallback)]);
  }
  return out;
}

/**
 * A copy of the town grid with one plot's house rect replaced by the walkability of its
 * interior (offset by house.x, house.y). The town grid itself is never changed. A north
 * door also opens the wall cell it steps through, (5,0), so the agent can come in.
 */
export function houseGrid(grid, plot, interior) {
  const width = Number.isInteger(grid && grid.width) ? grid.width : 0;
  const height = Number.isInteger(grid && grid.height) ? grid.height : 0;
  const blocked = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => Boolean(grid.blocked && grid.blocked[y] && grid.blocked[y][x])),
  );
  const house = (plot && plot.house) || {};
  const hx = Number.isInteger(house.x) ? house.x : 0;
  const hy = Number.isInteger(house.y) ? house.y : 0;
  const ig = interiorGrid(interior);
  for (let y = 0; y < ig.height; y++) {
    for (let x = 0; x < ig.width; x++) {
      const wx = hx + x;
      const wy = hy + y;
      if (wx < 0 || wy < 0 || wx >= width || wy >= height) continue;
      blocked[wy][wx] = Boolean(ig.blocked[y][x]);
    }
  }
  const door = (plot && plot.door) || {};
  // The caller may ask about any compass door, not just the plot's own one, so make the
  // door tile itself walkable as well as the room behind it.
  if (Number.isInteger(door.tx) && Number.isInteger(door.ty) && door.tx >= 0 && door.ty >= 0 && door.tx < width && door.ty < height) {
    blocked[door.ty][door.tx] = false;
  }
  if (door.dy < 0) {
    // north door: the wall cell just inside it is the doorway
    const wx = hx + (MAP_W >> 1);
    const wy = hy;
    if (wx >= 0 && wy >= 0 && wx < width && wy < height) blocked[wy][wx] = false;
  }
  return { width, height, blocked };
}

/** The clear tile just inside one of the room's four doors; the doors never mirror. */
export function entryTile(side) {
  const at = ENTRIES[side] || ENTRIES.south;
  return { tx: at.tx, ty: at.ty };
}

/**
 * The home target at an instant: the activity homeActivity() picks, plus the tile of its
 * spot in this interior. The interior must hold every spot activitiesFor(kind) uses.
 */
export function homeTarget(name, kind, instant, interior) {
  const activity = homeActivity(name, kind, instant);
  const spot = objectsNamed(interior, 'spots').find((object) => nameOf(object) === activity.spot);
  return {
    id: activity.id,
    pose: activity.pose,
    spot: activity.spot,
    prop: activity.prop,
    tile: spot ? { tx: Number(spot.tx), ty: Number(spot.ty) } : null,
  };
}

/**
 * The alpha of a resident's window light (GUL-2562). The light is a sign on the house front,
 * so it belongs to the house: a closed house keeps it — warm when the agent is home, nearly
 * out while it sleeps, dim for any other look. `houseAlpha` 0 (a house that is not drawn)
 * has no front wall to glow on; the town always passes 1 (GUL-2954: houses never fade).
 */
export function windowAlpha(look, houseAlpha) {
  if (!(Number(houseAlpha) > 0)) return 0;
  if (look === 'home') return 0.85;
  if (look === 'asleep') return 0.06;
  return 0.2;
}

/**
 * The ambient loops a room plays for an activity: the activity's own loop (steam while
 * cooking, flicker while watching tv, paint while painting) and one loop per ambient prop
 * the interior actually holds. The loop frames are published as <loop>_0..2.png.
 */
export function loopsFor(interior, activity) {
  const id = nameOf(activity);
  const holds = new Set(objectsNamed(interior, 'furniture').map(nameOf));
  const loops = [];
  if (id === 'cook') loops.push('steam_pot');
  if (id === 'tv') loops.push('tv_flicker');
  if (id === 'paint') loops.push('paint_dots');
  if (holds.has('cauldron')) loops.push('cauldron_bubbles');
  if (holds.has('monitors')) loops.push('monitor_glow');
  if (holds.has('cat_basket')) loops.push('cat_basket_loop');
  return loops;
}

export { HOME_KINDS };
