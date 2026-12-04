// Town props (GUL-2612 A2/A3): one fountain on the plaza, a lamp on each inner corner of the
// ring road and two at the gate, tree clumps in every empty lot and beside the pond, and one
// to three bushes or flower beds per yard. Pure: the same layout always gives the same props,
// no Phaser, no I/O.
import { buildTownGrid } from './town.js';

/** Every published set-1 prop this module can return, for the loader and the publish check. */
export const TOWN_PROP_NAMES = [
  'tree_a', 'tree_b', 'tree_c',
  'bush_a', 'bush_b', 'flower_bed_a', 'flower_bed_b',
  'fountain', 'lamp_lit', 'lamp_unlit', 'bench', 'well', 'notice_board',
];

const inRect = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

// three to five trees, always within a 3x3 block: a clump, never a lone tree
const CLUMP = [
  [2, 2], [3, 2], [2, 3], [4, 3], [3, 4],
];
const CLUMP_NAMES = ['tree_a', 'tree_b', 'tree_a', 'tree_c', 'tree_b'];
const YARD_NAMES = ['bush_a', 'bush_b', 'flower_bed_a', 'flower_bed_b'];

/**
 * The town's props: what the houses, the plaza, the roads and the pond leave free.
 *
 * Placement order is the priority: the fountain owns its plaza tile, the lamps own the lawn
 * corners and the gate approach, the pond fringe and every empty lot then get their clump,
 * and the yards get their bushes last, so a yard is never short of a spot.
 */
export function townDecor(layout) {
  const grid = buildTownGrid(layout);
  const houses = layout.plots.map((p) => p.house);
  const used = new Set();
  const items = [];

  const inside = (x, y) =>
    x >= layout.bounds.x && y >= layout.bounds.y &&
    x < layout.bounds.x + layout.bounds.w && y < layout.bounds.y + layout.bounds.h;
  const onRoad = (x, y) => layout.roads.some((r) => inRect(r, x, y));
  const free = (x, y) =>
    inside(x, y) && grid.blocked[y][x] === true && !used.has(`${x},${y}`) &&
    !onRoad(x, y) && !inRect(layout.pond, x, y) && !houses.some((h) => inRect(h, x, y));

  const put = (name, x, y, { onPlaza = false } = {}) => {
    if (!free(x, y)) return false;
    if (!onPlaza && inRect(layout.plaza, x, y)) return false;
    used.add(`${x},${y}`);
    items.push({ name, tx: x, ty: y });
    return true;
  };

  // One fountain, in the plaza's open part.
  put('fountain', layout.fountain.tx, layout.fountain.ty, { onPlaza: true });

  // Lamps: the lawn's four corners (the ring road's inner corners), and two flanking the gate.
  const lawn = layout.lawn;
  for (const [x, y] of [
    [lawn.x, lawn.y], [lawn.x + lawn.w - 1, lawn.y],
    [lawn.x, lawn.y + lawn.h - 1], [lawn.x + lawn.w - 1, lawn.y + lawn.h - 1],
  ]) put('lamp_lit', x, y);
  const gateX = layout.centre.x;
  const gateY = layout.plaza.y + layout.plaza.h + 2;
  put('lamp_unlit', gateX - 3, gateY);
  put('lamp_unlit', gateX + 2, gateY);
  put('notice_board', gateX - 5, gateY);

  // The pond's fringe: a clump on the dry side, so the water does not sit alone in the grass.
  const pond = layout.pond;
  const fringe = [
    [pond.x - 3, pond.y - 2], [pond.x - 2, pond.y - 2], [pond.x - 3, pond.y - 1],
    [pond.x + pond.w + 1, pond.y + pond.h], [pond.x + pond.w + 2, pond.y + pond.h],
    [pond.x + pond.w + 1, pond.y + pond.h - 1],
  ];
  fringe.forEach(([x, y], i) => put(CLUMP_NAMES[i % CLUMP_NAMES.length], x, y));

  // Every empty lot holds a clump of its own.
  for (const slot of layout.slots) {
    if (slot.taken) continue;
    CLUMP.forEach(([dx, dy], i) => put(CLUMP_NAMES[i], slot.x + dx, slot.y + dy));
  }

  // One to three bushes or flower beds per yard, on the plot's own grass ring.
  for (const plot of layout.plots) {
    const ring = [];
    for (let y = plot.y; y < plot.y + plot.h; y++) {
      for (let x = plot.x; x < plot.x + plot.w; x++) {
        if (!inRect(plot.house, x, y)) ring.push([x, y]);
      }
    }
    const off = ring.length ? plot.index % ring.length : 0;
    const want = 1 + (plot.index % 3);
    let placed = 0;
    for (let k = 0; k < ring.length && placed < want; k++) {
      const [x, y] = ring[(off + k) % ring.length];
      if (put(YARD_NAMES[(plot.index + placed) % YARD_NAMES.length], x, y)) placed += 1;
    }
  }

  return items;
}
