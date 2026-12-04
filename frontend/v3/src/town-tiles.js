// Town ground (GUL-2336, GUL-2612): which published set-1 tile goes on each town tile.
// Roads autotile from their neighbours and are drawn as DIRT through swapColours (the A2
// art asks for a dirt ring road, and the shipped road tiles are the only road art we have);
// driveways are dirt; the plaza is stone with its published edge and corner tiles, the pond
// its published water; everything else outside is grass with a few flowers.
// Pure: no Phaser, no I/O.
import { buildTownGrid } from './town.js';

/**
 * Every set-1 ground tile this module can return, for the loader and the publish check.
 * The fence pieces are here too: drawFences() asks for the same town-tile-<name> keys.
 */
export const TOWN_TILE_NAMES = [
  'grass_a', 'grass_b', 'grass_c', 'flowers_grass_a', 'flowers_grass_b', 'dirt',
  'plaza_a', 'plaza_b',
  'plaza_edge_n', 'plaza_edge_s', 'plaza_edge_e', 'plaza_edge_w',
  'plaza_corner_nw', 'plaza_corner_ne', 'plaza_corner_sw', 'plaza_corner_se',
  'pond_water',
  'pond_edge_n', 'pond_edge_s', 'pond_edge_e', 'pond_edge_w',
  'pond_corner_nw', 'pond_corner_ne', 'pond_corner_sw', 'pond_corner_se',
  'fence_h', 'fence_v', 'fence_post', 'fence_gate',
  'road_center',
  'road_edge_n', 'road_edge_s', 'road_edge_e', 'road_edge_w',
  'road_outer_nw', 'road_outer_ne', 'road_outer_sw', 'road_outer_se',
  'road_inner_nw', 'road_inner_ne', 'road_inner_sw', 'road_inner_se',
];

/**
 * The A2 dirt road (GUL-2612): the shipped road tiles are blue-grey stone, so the renderer
 * repaints them at load time instead of re-generating art. An exact RGB match on the two
 * road colours, alpha untouched, and nothing near-miss recoloured.
 */
export const DIRT_SWAP = [
  [[80, 90, 112], [193, 164, 107]],
  [[107, 117, 144], [168, 137, 79]],
];

/**
 * Recolour RGBA `data` in place: every pixel whose RGB exactly equals a `from` colour takes
 * that pair's `to` colour, alpha kept (even fully transparent pixels, so a faded and an
 * opaque road pixel stay consistent). Returns how many pixels changed.
 */
export function swapColours(data, swap = DIRT_SWAP) {
  let changed = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    for (const [from, to] of swap) {
      if (data[i] === from[0] && data[i + 1] === from[1] && data[i + 2] === from[2]) {
        data[i] = to[0];
        data[i + 1] = to[1];
        data[i + 2] = to[2];
        changed += 1;
        break;
      }
    }
  }
  return changed;
}

// buildTownGrid is not free (it fills the whole town), and the ground is asked tile by tile:
// one grid per layout object is enough, since a layout is immutable once created.
const grids = new WeakMap();
const gridFor = (layout) => {
  let grid = grids.get(layout);
  if (!grid) {
    grid = buildTownGrid(layout);
    grids.set(layout, grid);
  }
  return grid;
};

const inRect = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

const roadAt = (layout, x, y) => layout.roads.some((r) => inRect(r, x, y));

/** FNV-1a over (x, y): the same tile always gets the same grass, reload after reload. */
const hash2 = (x, y) => {
  let h = 2166136261;
  h = Math.imul(h ^ x, 16777619);
  h = Math.imul(h ^ y, 16777619);
  h ^= h >>> 13;
  return h >>> 0;
};

/**
 * Road autotiling. The rules are the spec's, named by where the grass is:
 *   - `road_center`: all 8 neighbours are road (an interior tile);
 *   - `road_edge_n`: only the north neighbour is not road (grass north), same for e/s/w;
 *   - `road_outer_nw`: the north and west neighbours are not road (a convex corner);
 *   - `road_inner_nw`: all four cardinals are road but the north-west neighbour is not
 *     (a concave corner, i.e. the notch at one tile of a crossing), same for the diagonals.
 */
function roadName(layout, x, y) {
  const road = (dx, dy) => roadAt(layout, x + dx, y + dy);
  const n = road(0, -1);
  const s = road(0, 1);
  const e = road(1, 0);
  const w = road(-1, 0);
  if (n && s && e && w && road(-1, -1) && road(1, -1) && road(-1, 1) && road(1, 1)) return 'road_center';
  if (!n && e && w && s) return 'road_edge_n';
  if (!s && e && w && n) return 'road_edge_s';
  if (!w && n && s && e) return 'road_edge_w';
  if (!e && n && s && w) return 'road_edge_e';
  if (!n && !w) return 'road_outer_nw';
  if (!n && !e) return 'road_outer_ne';
  if (!s && !w) return 'road_outer_sw';
  if (!s && !e) return 'road_outer_se';
  if (n && s && e && w) {
    if (!road(-1, -1)) return 'road_inner_nw';
    if (!road(1, -1)) return 'road_inner_ne';
    if (!road(-1, 1)) return 'road_inner_sw';
    if (!road(1, 1)) return 'road_inner_se';
  }
  return 'road_center';
}

/** Border tiles of a rect, named by the side they show: null when (x, y) is interior. */
function borderName(prefix, r, x, y) {
  const x1 = r.x + r.w - 1;
  const y1 = r.y + r.h - 1;
  if (x === r.x && y === r.y) return `${prefix}_corner_nw`;
  if (x === x1 && y === r.y) return `${prefix}_corner_ne`;
  if (x === r.x && y === y1) return `${prefix}_corner_sw`;
  if (x === x1 && y === y1) return `${prefix}_corner_se`;
  if (y === r.y) return `${prefix}_edge_n`;
  if (y === y1) return `${prefix}_edge_s`;
  if (x === r.x) return `${prefix}_edge_w`;
  if (x === x1) return `${prefix}_edge_e`;
  return null;
}

/**
 * The published set-1 tile name for town tile (x, y): a `road_*` inside a road rectangle,
 * the pond's water inside the pond, the plaza's stone inside the plaza (edge and corner
 * tiles on its border), `dirt` on a driveway (walkable, not a desk seat), grass (with
 * flowers now and then) everywhere else.
 */
export function groundTileAt(layout, x, y) {
  if (roadAt(layout, x, y)) return roadName(layout, x, y);
  if (inRect(layout.pond, x, y)) return borderName('pond', layout.pond, x, y) ?? 'pond_water';
  if (inRect(layout.plaza, x, y)) {
    const border = borderName('plaza', layout.plaza, x, y);
    if (border) return border;
    return (hash2(x, y) & 3) === 0 ? 'plaza_b' : 'plaza_a';
  }
  const grid = gridFor(layout);
  const seat = layout.desks.some((d) => d.seat.tx === x && d.seat.ty === y);
  if (!grid.blocked[y][x] && !seat) return 'dirt';
  const h = hash2(x, y);
  if (h % 12 === 0) return h & 1 ? 'flowers_grass_b' : 'flowers_grass_a';
  return ['grass_a', 'grass_b', 'grass_c'][h % 3];
}
