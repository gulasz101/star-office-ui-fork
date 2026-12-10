// The Lodge town (GUL-2612 A2+A3), pure: a stone plaza with the cowork on its top edge and
// a fountain in its open part, a lawn, ONE 2-wide dirt ring road around it, a band of houses
// outside the road with their doors facing it, a gate road south through the band, a pond in
// the ring's south-west corner, and A* over the resulting tile grid.
// No Phaser, no I/O: everything follows from layoutTown/buildTownGrid input.
//
// Geometry, in tiles, around CENTRE (the plaza's and the town's own centre):
//   - the plaza is PLAZA_W x PLAZA_H; the cowork fills its top 14x12, the fountain stands in
//     the open part below it; the lawn ring (LAWN_X by LAWN_Y) surrounds the plaza
//   - ring 1's road is one 2-wide lane hugging that lawn: four sides, no crossings, plus the
//     gate road, which runs from the plaza's bottom edge to the town's bottom edge
//   - the band outside a road is one plot deep: YARD tiles between a plot and the road it
//     faces, BACK tiles behind it before the next ring's lane
//   - ring r's band sits r-1 steps further out (RING_STEP_X by RING_STEP_Y per ring) and
//     ring r has its own 2-wide lane just inside it, so every door is a YARD from a road
//   - a plot's slot is decided by its index alone, and slots come in point-mirror pairs
//     through CENTRE: a partial ring still looks balanced, and plot i never moves
//   - the gate corridor (GATE tiles, the road plus a shoulder) stays clear of the plots of
//     every south band, so the gate road runs from the plaza to the town's edge unbroken

export const HOUSE_KINDS = [
  'manor', 'mystery', 'ops', 'workshop', 'watchtower',
  'library', 'writer', 'career', 'atelier', 'sandstone', 'cottage',
];

export const PLOT_W = 12;
export const PLOT_H = 10;
export const ROAD_W = 2;
// grass between a plot and the road it faces, and behind it before the next ring
export const YARD = 2;
export const BACK = 2;

// the plaza, the lawn around it, and the gate corridor through the south bands
export const PLAZA_W = 54;
export const PLAZA_H = 26;
export const LAWN_X = 13;
export const LAWN_Y = 6;
export const GATE = 3;

// the widest town this layout is anchored for: rings 1..3, 84 agents
export const ANCHOR_RINGS = 3;

const CENTRE = { x: 92, y: 65 };
const HOUSE_INSET = 1;
const DRIVEWAY_STEPS = 4;
const COWORK_W = 14;
const COWORK_H = 12;
// how much further out every ring's band sits: a plot, its yard, its lane, and its back yard
const RING_STEP_X = PLOT_W + YARD + ROAD_W + BACK; // 18
const RING_STEP_Y = PLOT_H + YARD + ROAD_W + BACK; // 16

const ROOM_TO_HOUSE = {
  garage: 'workshop',
  serverroom: 'ops',
  factory: 'cottage',
  tokenden: 'cottage',
};

const FALLBACK_HOUSE = 'cottage';

/** The 11 house kinds of the spec; anything else becomes a cottage. */
export const houseKindFor = (room) => {
  if (typeof room === 'string' && HOUSE_KINDS.includes(room)) return room;
  if (typeof room === 'string' && Object.hasOwn(ROOM_TO_HOUSE, room)) return ROOM_TO_HOUSE[room];
  return FALLBACK_HOUSE;
};

/** Ring 1 holds 18 plots, ring 2 ten more, ring 3 ten more again (28, 38, ...). */
export const ringCapacity = (r) => 8 + 10 * r;

// first index of ring r: 0, 18, 46, 84, ...
const ringStart = (r) => (r - 1) * (8 + 5 * r);

/** The ring a plot index belongs to: 0..17 ring 1, 18..45 ring 2, 46..83 ring 3, ... */
export const ringOf = (i) => {
  let r = 1;
  while (i >= ringStart(r + 1)) r += 1;
  return r;
};

// north/south slots per side of the gate, and west/east slots per side, of ring r
const ringHalf = (r) => Math.max(r + 2, 2 * r);
const ringSide = (r) => ringCapacity(r) / 2 - 2 * ringHalf(r);

// the gate road is centred on the town's own centre column, and the south bands keep the
// whole corridor (road plus shoulder) clear, so the plots stay point mirrors of each other
const GATE_X = CENTRE.x - 1;
const GATE_END = GATE_X + GATE;
const INNER_WEST = 2 * CENTRE.x - GATE_END - PLOT_W;

const boundW = (ring) =>
  PLAZA_W + 2 * LAWN_X + 2 * PLOT_W + 2 * YARD + 2 * ROAD_W + 2 * RING_STEP_X * (ring - 1);
const boundH = (ring) =>
  PLAZA_H + 2 * LAWN_Y + 2 * PLOT_H + 2 * YARD + 2 * ROAD_W + 2 * RING_STEP_Y * (ring - 1);

/**
 * One ring's band, everything in absolute tiles: its bounds, the four plot edges, and the
 * 2-wide lane just inside it. Ring 1's lane hugs the lawn, so its numbers are the ones the
 * spec pins (left 50, right 132, top 44, bottom 84).
 */
const ringShape = (ring) => {
  const W = boundW(ring);
  const H = boundH(ring);
  const x0 = CENTRE.x - W / 2;
  const y0 = CENTRE.y - H / 2;
  return {
    W,
    H,
    x0,
    y0,
    nY: y0,
    sY: y0 + H - PLOT_H,
    wX: x0,
    eX: x0 + W - PLOT_W,
    laneL: x0 + PLOT_W + YARD,
    laneR: x0 + W - PLOT_W - YARD - ROAD_W,
    laneT: y0 + PLOT_H + YARD,
    laneB: y0 + H - PLOT_H - YARD - ROAD_W,
  };
};

// the four sides of one ring's lane, as one closed ring of road
const ringRoads = (s) => {
  const w = s.laneR + ROAD_W - s.laneL;
  const h = s.laneB - s.laneT - ROAD_W;
  return [
    { x: s.laneL, y: s.laneT, w, h: ROAD_W },
    { x: s.laneL, y: s.laneB, w, h: ROAD_W },
    { x: s.laneL, y: s.laneT + ROAD_W, w: ROAD_W, h },
    { x: s.laneR, y: s.laneT + ROAD_W, w: ROAD_W, h },
  ];
};

/**
 * Ring r's slots in the order the plots take them: point-mirror pairs, alternating between
 * the north/south pair and the west/east pair so the four bands fill up together.
 */
const ringSlots = (ring) => {
  const s = ringShape(ring);
  const half = ringHalf(ring);
  const side = ringSide(ring);
  const ns = [];
  for (let k = 0; k < half; k++) {
    ns.push([
      { side: 'n', x: INNER_WEST - PLOT_W * k, y: s.nY },
      { side: 's', x: GATE_END + PLOT_W * k, y: s.sY },
    ]);
    ns.push([
      { side: 'n', x: GATE_END + PLOT_W * k, y: s.nY },
      { side: 's', x: INNER_WEST - PLOT_W * k, y: s.sY },
    ]);
  }
  const we = [];
  for (let k = 0; k < side; k++) {
    const y = CENTRE.y - 5 * side + 10 * k;
    we.push([
      { side: 'w', x: s.wX, y },
      { side: 'e', x: s.eX, y: 2 * CENTRE.y - y - PLOT_H },
    ]);
  }
  const pairs = [];
  let wi = 0;
  ns.forEach((pair, i) => {
    pairs.push(pair);
    if (i % 2 === 1 && wi < we.length) pairs.push(we[wi++]);
  });
  while (wi < we.length) pairs.push(we[wi++]);
  return pairs.flat();
};

// Where a plot's door is: always on the wall facing the town centre, and therefore the road.
const doorFor = (x, y, side) => {
  if (side === 'n') return { tx: x + (PLOT_W >> 1), ty: y + PLOT_H - 1, dx: 0, dy: 1 };
  if (side === 's') return { tx: x + (PLOT_W >> 1), ty: y, dx: 0, dy: -1 };
  if (side === 'w') return { tx: x + PLOT_W - 1, ty: y + (PLOT_H >> 1), dx: 1, dy: 0 };
  return { tx: x, ty: y + (PLOT_H >> 1), dx: -1, dy: 0 };
};

const plazaRect = () => ({
  x: CENTRE.x - PLAZA_W / 2,
  y: CENTRE.y - PLAZA_H / 2,
  w: PLAZA_W,
  h: PLAZA_H,
});

// the cowork fills the plaza's top edge, centred on the town's centre column
const coworkRect = (plaza) => ({
  x: CENTRE.x - COWORK_W / 2,
  y: plaza.y,
  w: COWORK_W,
  h: COWORK_H,
});

// The cowork's desks (GUL-2986): rows 1, 3, 5, 7 and 9, each seat on the tile below its desk.
// Column 6 is the aisle, column 0 and row 11 are walkways, columns 12..13 hold the shared
// spots (town-life.js). Desks fill the four front rows first, taking a column on each side of
// the aisle in turn and working inward (1 and 11, then 2 and 10, ...), so thirteen agents
// already sit in four rows on both sides; row 9 closes the hall at fifty desks. Desk 50 and
// later reuse the list (GUL-2371).
const DESK_ROWS = [1, 3, 5, 7];
const HALL_COLUMNS = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11];
const DESK_TILES = [];
// the four front rows: one column on each side of the aisle per band, inward from the walls
for (let band = 0; band < HALL_COLUMNS.length / 2; band++) {
  for (const gy of DESK_ROWS) DESK_TILES.push([1 + band, gy], [11 - band, gy]);
}
// row 9 closes the hall
for (const gx of HALL_COLUMNS) DESK_TILES.push([gx, 9]);

const deskFor = (i, cowork) => {
  const [gx, gy] = DESK_TILES[i % DESK_TILES.length];
  return {
    index: i,
    tx: cowork.x + gx,
    ty: cowork.y + gy,
    seat: { tx: cowork.x + gx, ty: cowork.y + gy + 1 },
  };
};

// >84 agents (past ANCHOR_RINGS) put the outermost band's left/top edge past 0: shift the
// whole town so the tile grid still starts at 0. Inside the anchor this is the identity.
const originFor = (rings) => {
  const s = ringShape(rings);
  return { x: Math.max(0, -s.x0), y: Math.max(0, -s.y0) };
};

const moved = (layout, o) => {
  if (!o.x && !o.y) return layout;
  const r2 = (r) => ({ ...r, x: r.x + o.x, y: r.y + o.y });
  const p2 = (p) => ({ ...p, tx: p.tx + o.x, ty: p.ty + o.y });
  return {
    ...layout,
    centre: { x: layout.centre.x + o.x, y: layout.centre.y + o.y },
    fountain: p2(layout.fountain),
    bounds: r2(layout.bounds),
    plaza: r2(layout.plaza),
    lawn: r2(layout.lawn),
    pond: r2(layout.pond),
    cowork: { ...r2(layout.cowork), entrance: p2(layout.cowork.entrance) },
    roads: layout.roads.map(r2),
    slots: layout.slots.map((s) => ({ ...s, x: s.x + o.x, y: s.y + o.y })),
    plots: layout.plots.map((p) => ({
      ...p,
      x: p.x + o.x,
      y: p.y + o.y,
      house: r2(p.house),
      door: p2(p.door),
    })),
    desks: layout.desks.map((d) => ({ ...d, tx: d.tx + o.x, ty: d.ty + o.y, seat: p2(d.seat) })),
  };
};

/** Plots on rings, the plaza, the lawn, the roads, the fountain, the pond: all pure data. */
export function layoutTown(agents) {
  const list = Array.isArray(agents) ? agents : [];
  const n = list.length;
  const rings = n > 0 ? ringOf(n - 1) : 1;

  const slots = [];
  for (let ring = 1; ring <= rings; ring++) {
    for (const slot of ringSlots(ring)) slots.push({ ...slot, ring, w: PLOT_W, h: PLOT_H });
  }

  const plots = [];
  for (let i = 0; i < n && i < slots.length; i++) {
    const slot = slots[i];
    const agent = list[i] ?? {};
    const house = {
      x: slot.x + HOUSE_INSET,
      y: slot.y + HOUSE_INSET,
      w: PLOT_W - 2 * HOUSE_INSET,
      h: PLOT_H - 2 * HOUSE_INSET,
    };
    plots.push({
      index: i,
      ring: slot.ring,
      side: slot.side,
      x: slot.x,
      y: slot.y,
      w: PLOT_W,
      h: PLOT_H,
      kind: houseKindFor(agent.room),
      house,
      door: doorFor(slot.x, slot.y, slot.side),
    });
  }
  const taken = new Set(plots.map((p) => `${p.x},${p.y}`));
  for (const slot of slots) slot.taken = taken.has(`${slot.x},${slot.y}`);

  const plaza = plazaRect();
  const cowork = coworkRect(plaza);
  cowork.entrance = { tx: cowork.x + 11, ty: cowork.y + cowork.h - 1 };

  const outer = ringShape(rings);
  const bounds = { x: outer.x0, y: outer.y0, w: outer.W, h: outer.H };
  const lawn = {
    x: plaza.x - LAWN_X,
    y: plaza.y - LAWN_Y,
    w: PLAZA_W + 2 * LAWN_X,
    h: PLAZA_H + 2 * LAWN_Y,
  };
  const fountain = { tx: CENTRE.x - 1, ty: plaza.y + PLAZA_H - 7 };
  // the pond sits in ring 1's south-west corner and never moves as the town grows
  const inner = ringShape(1);
  const pond = { x: inner.x0 + 3, y: inner.y0 + inner.H - 8, w: 6, h: 4 };

  const roads = [];
  for (let ring = 1; ring <= rings; ring++) roads.push(...ringRoads(ringShape(ring)));
  // the gate road: from the plaza's bottom edge down to the town's bottom edge, through the
  // clear corridor of every south band, crossing every lane on its way
  roads.push({
    x: GATE_X,
    y: plaza.y + PLAZA_H,
    w: ROAD_W,
    h: bounds.y + bounds.h - (plaza.y + PLAZA_H),
  });

  const desks = [];
  for (let i = 0; i < n; i++) desks.push(deskFor(i, cowork));

  return moved({
    rings,
    centre: { ...CENTRE },
    bounds,
    plaza,
    cowork,
    lawn,
    pond,
    fountain,
    roads,
    slots,
    plots,
    desks,
    width: bounds.x + bounds.w,
    height: bounds.y + bounds.h,
  }, originFor(rings));
}

/**
 * Walkability over a town layout: roads, plaza, driveways and desk seats open; desks, the
 * fountain and the pond blocked.
 */
export function buildTownGrid(layout) {
  const { width, height } = layout;
  const blocked = Array.from({ length: height }, () => new Array(width).fill(true));
  const open = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    blocked[y][x] = false;
    return true;
  };
  const fill = (r) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) open(x, y);
  };

  for (const road of layout.roads) fill(road);
  fill(layout.plaza);

  for (const plot of layout.plots) {
    const { tx, ty, dx, dy } = plot.door;
    open(tx, ty);
    for (let s = 0, x = tx + dx, y = ty + dy; s < DRIVEWAY_STEPS; s++, x += dx, y += dy) {
      if (x < 0 || y < 0 || x >= width || y >= height) break;
      if (!blocked[y][x]) break; // reached a road
      open(x, y);
    }
  }

  for (const desk of layout.desks) {
    open(desk.seat.tx, desk.seat.ty);
    if (desk.ty >= 0 && desk.ty < height && desk.tx >= 0 && desk.tx < width) {
      blocked[desk.ty][desk.tx] = true;
    }
  }

  // the fountain stands in the plaza's walking space and the pond is water: both block
  const { tx, ty } = layout.fountain;
  if (ty >= 0 && ty < height && tx >= 0 && tx < width) blocked[ty][tx] = true;
  for (let y = layout.pond.y; y < layout.pond.y + layout.pond.h; y++) {
    for (let x = layout.pond.x; x < layout.pond.x + layout.pond.w; x++) {
      if (x >= 0 && y >= 0 && x < width && y < height) blocked[y][x] = true;
    }
  }

  return { width, height, blocked };
}

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// ties broken towards the larger g, so paths run straight instead of zigzagging
const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] > b[1]);

class MinHeap {
  constructor() {
    this.a = [];
  }

  get size() {
    return this.a.length;
  }

  push(v) {
    const a = this.a;
    a.push(v);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }

  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && less(a[l], a[m])) m = l;
        if (r < a.length && less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

/** A* (4-way, Manhattan) over a town grid; [[x, y], ...] or null. */
export function townPath(grid, from, to) {
  const { width: W, height: H, blocked } = grid;
  const [sx, sy] = from;
  const [gx, gy] = to;
  const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !blocked[y][x];
  if (!free(sx, sy) || !free(gx, gy)) return null;

  const key = (x, y) => y * W + x;
  const h = (x, y) => Math.abs(x - gx) + Math.abs(y - gy);
  const heap = new MinHeap();
  const best = new Map([[key(sx, sy), 0]]);
  const came = new Map();
  const done = new Set();
  heap.push([h(sx, sy), 0, sx, sy]);

  while (heap.size) {
    const [, cost, x, y] = heap.pop();
    const k = key(x, y);
    if (done.has(k)) continue;
    done.add(k);
    if (x === gx && y === gy) {
      const out = [[x, y]];
      let c = k;
      while (came.has(c)) {
        c = came.get(c);
        out.unshift([c % W, Math.floor(c / W)]);
      }
      return out;
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!free(nx, ny)) continue;
      const nk = key(nx, ny);
      const ng = cost + 1;
      if (ng < (best.get(nk) ?? Infinity)) {
        best.set(nk, ng);
        came.set(nk, k);
        heap.push([ng + h(nx, ny), ng, nx, ny]);
      }
    }
  }
  return null;
}
