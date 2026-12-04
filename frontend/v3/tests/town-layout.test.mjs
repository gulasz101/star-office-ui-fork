// GUL-2612 A2+A3: the Lodge town's layout — a stone plaza with the cowork at its top and a
// fountain in its open part, a lawn, ONE dirt ring road, houses in a band outside it (doors
// facing the road), a gate road south, tree clumps on every empty lot, and a pond.
// Everything here follows from the pure layout modules; no Phaser, no display, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import {
  PLAZA_W, PLAZA_H, LAWN_X, LAWN_Y, ROAD_W, YARD, BACK, GATE, ANCHOR_RINGS,
  PLOT_W, PLOT_H, ringOf, ringCapacity, layoutTown, buildTownGrid, townPath,
} from '../src/town.js';
import { groundTileAt, TOWN_TILE_NAMES, DIRT_SWAP, swapColours } from '../src/town-tiles.js';
import { townDecor, TOWN_PROP_NAMES } from '../src/town-decor.js';

// Agents are agent-0, agent-1, ...: the jitter is seeded from the name only, so the same n
// always gives the same town, on this machine and in CI.
const agents = (n) => Array.from({ length: n }, (_, i) => ({ name: `agent-${i}` }));

const cache = new Map();
const townFor = (n) => {
  if (!cache.has(n)) cache.set(n, layoutTown(agents(n)));
  return cache.get(n);
};

const rect = (r) => ({ x: r.x, y: r.y, w: r.w, h: r.h });
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inRect = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
const centreOf = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const inBounds = (r, b) => r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h;

const roadAt = (t, x, y) => t.roads.some((r) => inRect(r, x, y));

// Ring 1's inner lawn rect (plaza grown by the lawn), from the spec's sizes (kept as
// literals: this is the one test that pins the numbers the rest of the town derives from).
const I1 = { x: 52, y: 46, w: 80, h: 38 };

test('TOWN AC-1: ring 1 is a plaza, a lawn, one 2-wide ring road, a gate road and 18 plots', () => {
  assert.equal(PLAZA_W, 54, 'PLAZA_W');
  assert.equal(PLAZA_H, 26, 'PLAZA_H');
  assert.equal(LAWN_X, 13, 'LAWN_X');
  assert.equal(LAWN_Y, 6, 'LAWN_Y');
  assert.equal(ROAD_W, 2, 'ROAD_W');
  assert.equal(YARD, 2, 'YARD');
  assert.equal(BACK, 2, 'BACK');
  assert.equal(GATE, 3, 'GATE');
  assert.equal(ANCHOR_RINGS, 3, 'ANCHOR_RINGS');

  assert.equal(ringCapacity(1), 18, 'ringCapacity(1)');
  assert.equal(ringCapacity(2), 28, 'ringCapacity(2)');
  assert.equal(ringCapacity(3), 38, 'ringCapacity(3)');
  for (const i of [0, 1, 17]) assert.equal(ringOf(i), 1, `ringOf(${i})`);
  for (const i of [18, 19, 45]) assert.equal(ringOf(i), 2, `ringOf(${i})`);
  for (const i of [46, 47, 83]) assert.equal(ringOf(i), 3, `ringOf(${i})`);

  const wantRoads = [
    { x: 50, y: 44, w: 84, h: 2 }, // top side of R_1
    { x: 50, y: 84, w: 84, h: 2 }, // bottom side
    { x: 50, y: 46, w: 2, h: 38 }, // left side, between the two
    { x: 132, y: 46, w: 2, h: 38 }, // right side
    { x: 91, y: 78, w: 2, h: 20 }, // the gate road, plaza bottom to town bottom
  ].map((r) => `${r.x},${r.y},${r.w},${r.h}`).sort();

  for (const n of [1, 6, 18]) {
    const t = townFor(n);
    assert.equal(t.rings, 1, `n=${n}: ring 1 only`);
    assert.deepEqual(rect(t.plaza), { x: 65, y: 52, w: 54, h: 26 }, `n=${n}: plaza`);
    assert.deepEqual(rect(t.cowork), { x: 85, y: 52, w: 14, h: 12 }, `n=${n}: cowork at the plaza top`);
    assert.deepEqual(rect(t.bounds), { x: 36, y: 32, w: 112, h: 66 }, `n=${n}: bounds`);
    assert.deepEqual(t.centre, { x: 92, y: 65 }, `n=${n}: centre`);
    assert.deepEqual({ tx: t.fountain.tx, ty: t.fountain.ty }, { tx: 91, ty: 71 }, `n=${n}: fountain`);
    assert.deepEqual(rect(t.pond), { x: 39, y: 90, w: 6, h: 4 }, `n=${n}: pond`);

    assert.equal(t.roads.length, 5, `n=${n}: one ring road (4 sides) and the gate road`);
    assert.deepEqual(
      t.roads.map((r) => rect(r)).map((r) => `${r.x},${r.y},${r.w},${r.h}`).sort(),
      wantRoads,
      `n=${n}: road rectangles`,
    );

    assert.equal(t.slots.length, 18, `n=${n}: 18 ring-1 slots`);
    for (const [side, want] of [['n', 6], ['s', 6], ['w', 3], ['e', 3]]) {
      assert.equal(t.slots.filter((s) => s.side === side).length, want, `n=${n}: ${want} slots on side ${side}`);
    }
    assert.equal(t.slots.filter((s) => s.taken === true).length, n, `n=${n}: one taken slot per agent`);
    for (const s of t.slots) {
      assert.equal(s.w, PLOT_W, `n=${n}: slot width`);
      assert.equal(s.h, PLOT_H, `n=${n}: slot height`);
      assert.equal(s.ring, 1, `n=${n}: slot ring`);
    }
    assert.equal(t.plots.length, n, `n=${n}: one plot per agent`);
  }
});

test('TOWN AC-2: the town grows by rings and never moves a plot, the plaza, fountain or pond', () => {
  const full = townFor(84);
  const plaza = rect(full.plaza);
  const cowork = rect(full.cowork);
  const pond = rect(full.pond);
  const fountain = { tx: full.fountain.tx, ty: full.fountain.ty };

  for (let n = 1; n <= 84; n++) {
    const t = townFor(n);
    assert.equal(t.plots.length, n, `n=${n}: one plot per agent`);
    for (let i = 0; i < n; i++) {
      const p = t.plots[i];
      const f = full.plots[i];
      assert.equal(p.x, f.x, `n=${n}: plot ${i} moved in x`);
      assert.equal(p.y, f.y, `n=${n}: plot ${i} moved in y`);
      assert.equal(p.ring, f.ring, `n=${n}: plot ${i} changed ring`);
      assert.equal(p.side, f.side, `n=${n}: plot ${i} changed side`);
    }
    assert.deepEqual(rect(t.plaza), plaza, `n=${n}: the plaza moved`);
    assert.deepEqual(rect(t.cowork), cowork, `n=${n}: the cowork moved`);
    assert.deepEqual(rect(t.pond), pond, `n=${n}: the pond moved`);
    assert.deepEqual({ tx: t.fountain.tx, ty: t.fountain.ty }, fountain, `n=${n}: the fountain moved`);

    // AC-2 bounds rule: 6 tiles of grass margin on every side, and the concept's ratio.
    assert.ok(t.bounds.w + 12 >= 120, `n=${n}: bounds ${t.bounds.w} + margin is under 120 tiles wide`);
    assert.ok(t.bounds.h + 12 >= 68, `n=${n}: bounds ${t.bounds.h} + margin is under 68 tiles tall`);
    const ratio = t.bounds.w / t.bounds.h;
    assert.ok(ratio >= 1.4 && ratio <= 1.8, `n=${n}: bounds ratio ${ratio.toFixed(3)} is outside 1.4..1.8`);

    const b = t.bounds;
    for (const [what, r] of [
      ...t.plots.map((p, i) => [`plot ${i}`, rect(p)]),
      ...t.roads.map((r, i) => [`road ${i}`, rect(r)]),
      ['the plaza', rect(t.plaza)],
      ['the pond', rect(t.pond)],
    ]) {
      assert.ok(inBounds(r, b), `n=${n}: ${what} leaves bounds ${b.x},${b.y},${b.w},${b.h}`);
    }
  }

  assert.equal(townFor(19).rings, 2, '19 agents open ring 2');
  assert.deepEqual(rect(townFor(19).bounds), { x: 18, y: 16, w: 148, h: 98 }, 'ring-2 bounds');
});

test('TOWN AC-3: plots keep off the plaza, lawn, roads and pond, and doors face the ring road', () => {
  for (const n of [1, 6, 18, 19, 46, 84]) {
    const t = townFor(n);
    const lawn = {
      x: t.plaza.x - LAWN_X, y: t.plaza.y - LAWN_Y,
      w: t.plaza.w + 2 * LAWN_X, h: t.plaza.h + 2 * LAWN_Y,
    };
    const plots = t.plots.map((p) => rect(p));

    for (let i = 0; i < plots.length; i++) {
      for (let j = i + 1; j < plots.length; j++) {
        assert.ok(!overlaps(plots[i], plots[j]), `n=${n}: plots ${i} and ${j} overlap`);
      }
      assert.ok(!overlaps(plots[i], rect(t.plaza)), `n=${n}: plot ${i} overlaps the plaza`);
      assert.ok(!overlaps(plots[i], lawn), `n=${n}: plot ${i} overlaps the inner lawn`);
      assert.ok(!overlaps(plots[i], rect(t.pond)), `n=${n}: plot ${i} overlaps the pond`);
      t.roads.forEach((r, k) => {
        assert.ok(!overlaps(plots[i], rect(r)), `n=${n}: plot ${i} overlaps road ${k}`);
      });
    }

    // The door sits on the wall that faces the ring road, and the driveway follows it.
    for (const p of t.plots) {
      const d = p.door;
      if (p.side === 'n') {
        assert.equal(d.ty, p.y + p.h - 1, `n=${n}: plot ${p.index} door is not on its south wall`);
        assert.ok(d.tx >= p.x && d.tx <= p.x + p.w - 1, `n=${n}: plot ${p.index} door is off its south wall`);
        assert.ok(d.dy > 0, `n=${n}: plot ${p.index} door does not face south`);
      } else if (p.side === 's') {
        assert.equal(d.ty, p.y, `n=${n}: plot ${p.index} door is not on its north wall`);
        assert.ok(d.tx >= p.x && d.tx <= p.x + p.w - 1, `n=${n}: plot ${p.index} door is off its north wall`);
        assert.ok(d.dy < 0, `n=${n}: plot ${p.index} door does not face north`);
      } else if (p.side === 'w') {
        assert.equal(d.tx, p.x + p.w - 1, `n=${n}: plot ${p.index} door is not on its east wall`);
        assert.ok(d.ty >= p.y && d.ty <= p.y + p.h - 1, `n=${n}: plot ${p.index} door is off its east wall`);
        assert.ok(d.dx > 0, `n=${n}: plot ${p.index} door does not face east`);
      } else if (p.side === 'e') {
        assert.equal(d.tx, p.x, `n=${n}: plot ${p.index} door is not on its west wall`);
        assert.ok(d.ty >= p.y && d.ty <= p.y + p.h - 1, `n=${n}: plot ${p.index} door is off its west wall`);
        assert.ok(d.dx < 0, `n=${n}: plot ${p.index} door does not face west`);
      } else {
        assert.fail(`n=${n}: plot ${p.index} has side ${p.side}`);
      }
    }
  }

  assert.deepEqual(townFor(6).plots.map((p) => p.side), ['n', 's', 'n', 's', 'w', 'e'], 'n=6 sides in order');

  // Consecutive plots are point mirrors through the plaza centre (jitter included).
  for (const n of [2, 4, 6, 18, 19, 46, 84]) {
    const t = townFor(n);
    for (let j = 0; 2 * j + 1 < t.plots.length; j++) {
      const a = centreOf(t.plots[2 * j]);
      const b = centreOf(t.plots[2 * j + 1]);
      const mx = 2 * t.centre.x - a.x;
      const my = 2 * t.centre.y - a.y;
      assert.ok(
        Math.abs(b.x - mx) <= 2 && Math.abs(b.y - my) <= 2,
        `n=${n}: plots ${2 * j} and ${2 * j + 1} are not mirrors through the centre (${b.x},${b.y} vs ${mx},${my})`,
      );
    }
  }

  for (const n of [2, 4, 8, 16, 24]) {
    const t = townFor(n);
    const cs = t.plots.map(centreOf);
    assert.ok(Math.abs(mean(cs.map((c) => c.x)) - t.centre.x) <= 1, `n=${n}: the town is not balanced in x`);
    assert.ok(Math.abs(mean(cs.map((c) => c.y)) - t.centre.y) <= 1, `n=${n}: the town is not balanced in y`);
  }
});

test('TOWN AC-4: every door and desk seat is reachable, the fountain and the pond block', () => {
  for (const n of [1, 6, 18, 46, 84]) {
    const t = townFor(n);
    const grid = buildTownGrid(t);
    const entrance = t.cowork.entrance;
    assert.ok(
      entrance && Number.isInteger(entrance.tx) && Number.isInteger(entrance.ty),
      `n=${n}: the cowork has an entrance tile`,
    );
    const start = [entrance.tx, entrance.ty];
    assert.equal(grid.blocked[entrance.ty][entrance.tx], false, `n=${n}: the cowork entrance is walkable`);

    for (const p of t.plots) {
      assert.ok(
        townPath(grid, start, [p.door.tx, p.door.ty]),
        `n=${n}: no path from the cowork entrance to the door of plot ${p.index}`,
      );
    }
    for (const d of t.desks) {
      assert.ok(
        townPath(grid, start, [d.seat.tx, d.seat.ty]),
        `n=${n}: no path from the cowork entrance to desk seat ${d.index}`,
      );
    }

    assert.equal(
      grid.blocked[t.fountain.ty][t.fountain.tx], true,
      `n=${n}: the fountain tile ${t.fountain.tx},${t.fountain.ty} must be blocked`,
    );
    for (let y = t.pond.y; y < t.pond.y + t.pond.h; y++) {
      for (let x = t.pond.x; x < t.pond.x + t.pond.w; x++) {
        assert.equal(grid.blocked[y][x], true, `n=${n}: pond tile ${x},${y} must be blocked`);
      }
    }
    for (const r of t.roads) {
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          assert.equal(grid.blocked[y][x], false, `n=${n}: road tile ${x},${y} must be walkable`);
        }
      }
    }
  }
});

test('TOWN AC-5: the plaza and the pond use their published tiles and every name has a file', () => {
  const pondName = (p, x, y) => {
    const x1 = p.x + p.w - 1;
    const y1 = p.y + p.h - 1;
    if (x === p.x && y === p.y) return 'pond_corner_nw';
    if (x === x1 && y === p.y) return 'pond_corner_ne';
    if (x === p.x && y === y1) return 'pond_corner_sw';
    if (x === x1 && y === y1) return 'pond_corner_se';
    if (y === p.y) return 'pond_edge_n';
    if (y === y1) return 'pond_edge_s';
    if (x === p.x) return 'pond_edge_w';
    if (x === x1) return 'pond_edge_e';
    return 'pond_water';
  };
  const plazaName = (p, x, y) => {
    const x1 = p.x + p.w - 1;
    const y1 = p.y + p.h - 1;
    if (x === p.x && y === p.y) return 'plaza_corner_nw';
    if (x === x1 && y === p.y) return 'plaza_corner_ne';
    if (x === p.x && y === y1) return 'plaza_corner_sw';
    if (x === x1 && y === y1) return 'plaza_corner_se';
    if (y === p.y) return 'plaza_edge_n';
    if (y === y1) return 'plaza_edge_s';
    if (x === p.x) return 'plaza_edge_w';
    return 'plaza_edge_e';
  };
  const onBorder = (r, x, y) => x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1;

  for (const n of [6, 19]) {
    const t = townFor(n);
    const b = t.bounds;
    let pondTiles = 0;
    let plazaBorderTiles = 0;
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        const name = groundTileAt(t, x, y);
        assert.equal(typeof name, 'string', `n=${n}: no tile name at ${x},${y}`);
        assert.ok(TOWN_TILE_NAMES.includes(name), `n=${n}: ${name} at ${x},${y} is not in TOWN_TILE_NAMES`);

        if (roadAt(t, x, y)) {
          assert.ok(name.startsWith('road_'), `n=${n}: road tile ${x},${y} got ${name}`);
        } else if (inRect(t.pond, x, y)) {
          pondTiles += 1;
          assert.equal(name, pondName(t.pond, x, y), `n=${n}: pond tile ${x},${y}`);
        } else if (inRect(t.plaza, x, y) && !inRect(t.cowork, x, y) && onBorder(t.plaza, x, y)) {
          plazaBorderTiles += 1;
          assert.equal(name, plazaName(t.plaza, x, y), `n=${n}: plaza border tile ${x},${y}`);
        }
      }
    }
    assert.equal(pondTiles, t.pond.w * t.pond.h, `n=${n}: every pond tile is painted`);
    assert.ok(plazaBorderTiles > 0, `n=${n}: the plaza has border tiles outside the cowork`);
  }

  // Every tile name the renderer can ask for is a published set-1 file.
  for (const name of TOWN_TILE_NAMES) {
    const file = new URL(`../assets/town/tiles/${name}.png`, import.meta.url);
    assert.ok(existsSync(file), `TOWN_TILE_NAMES holds ${name}, but ${name}.png is not published`);
  }
});

test('TOWN AC-6: roads are dirt through swapColours, an exact RGB swap that keeps alpha', () => {
  assert.deepEqual(DIRT_SWAP, [
    [[80, 90, 112], [193, 164, 107]],
    [[107, 117, 144], [168, 137, 79]],
  ], 'DIRT_SWAP: the old road colours become the two dirt colours');

  const data = new Uint8ClampedArray([
    80, 90, 112, 255, // road: swapped
    107, 117, 144, 128, // road highlight, half transparent: swapped, alpha kept
    163, 190, 140, 255, // grass: untouched
    81, 90, 112, 255, // near the road colour: untouched, the match is exact
    80, 90, 112, 0, // road colour, transparent pixel: swapped, still transparent
  ]);
  const changed = swapColours(data);
  assert.equal(changed, 3, 'swapColours returns the number of pixels it changed');
  assert.deepEqual(Array.from(data), [
    193, 164, 107, 255,
    168, 137, 79, 128,
    163, 190, 140, 255,
    81, 90, 112, 255,
    193, 164, 107, 0,
  ], 'swapColours rewrites exactly the two road colours');

  const view = readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');
  assert.match(view, /swapColours/, 'town-view.js must import swapColours');
  assert.match(view, /swapColours\s*\(/, 'town-view.js must call swapColours on the road tiles');
  assert.match(view, /from\s+'\.\/town-tiles\.js'/, 'town-view.js imports from ./town-tiles.js');
});

test('TOWN AC-7: a fountain on the plaza, lamps, tree clumps, a pond fringe, bushes per yard', () => {
  const isTree = (item) => item.name.startsWith('tree');
  const isYard = (item) => ['bush_a', 'bush_b', 'flower_bed_a', 'flower_bed_b'].includes(item.name);
  const isLamp = (item) => item.name.startsWith('lamp');
  // Chebyshev distance from a rect: 0 inside.
  const distTo = (r, x, y) => Math.max(r.x - x, x - (r.x + r.w - 1), r.y - y, y - (r.y + r.h - 1), 0);

  for (const n of [6, 19]) {
    const t = townFor(n);
    const grid = buildTownGrid(t);
    const items = townDecor(t);
    const houses = t.plots.map((p) => p.house);
    const at = new Set();

    // One fountain, on the fountain tile of the plaza.
    const fountains = items.filter((i) => i.name === 'fountain');
    assert.equal(fountains.length, 1, `n=${n}: exactly one fountain`);
    assert.equal(fountains[0].tx, t.fountain.tx, `n=${n}: the fountain's x`);
    assert.equal(fountains[0].ty, t.fountain.ty, `n=${n}: the fountain's y`);

    // Lamps: one on the lawn diagonally inside each inner corner of R_1, and two at the gate.
    const lamps = items.filter(isLamp);
    assert.ok(lamps.length >= 6, `n=${n}: only ${lamps.length} lamps, expected at least 6`);
    for (const [cx, cy] of [
      [I1.x, I1.y], [I1.x + I1.w - 1, I1.y],
      [I1.x, I1.y + I1.h - 1], [I1.x + I1.w - 1, I1.y + I1.h - 1],
    ]) {
      assert.ok(
        lamps.some((l) => Math.abs(l.tx - cx) <= 1 && Math.abs(l.ty - cy) <= 1),
        `n=${n}: no lamp within 1 tile of the ring road's inner corner ${cx},${cy}`,
      );
    }

    // Trees come in clumps: no tree stands alone.
    const trees = items.filter(isTree);
    assert.ok(trees.length > 0, `n=${n}: the town has no trees`);
    for (const tree of trees) {
      assert.ok(
        trees.some((o) => o !== tree && Math.max(Math.abs(o.tx - tree.tx), Math.abs(o.ty - tree.ty)) <= 2),
        `n=${n}: the tree at ${tree.tx},${tree.ty} stands alone`,
      );
    }

    // Every untaken lot, and the pond side of ring 1, holds a clump.
    for (const slot of t.slots.filter((s) => s.taken === false)) {
      const inside = trees.filter((tree) => inRect(rect(slot), tree.tx, tree.ty));
      assert.ok(
        inside.length >= 3,
        `n=${n}: the empty ring-${slot.ring} ${slot.side} lot at ${slot.x},${slot.y} holds ${inside.length} trees`,
      );
    }
    assert.ok(
      trees.filter((tree) => distTo(rect(t.pond), tree.tx, tree.ty) <= 3).length >= 2,
      `n=${n}: fewer than 2 trees within 3 tiles of the pond`,
    );

    // One to three bushes or flower beds per yard.
    for (const p of t.plots) {
      const yard = items.filter((i) => isYard(i) && inRect(rect(p), i.tx, i.ty));
      assert.ok(
        yard.length >= 1 && yard.length <= 3,
        `n=${n}: plot ${p.index} holds ${yard.length} bushes/flower beds, expected 1 to 3`,
      );
    }

    // Everything is published art, on a blocked tile, inside the town, one prop per tile.
    for (const item of items) {
      const where = `${item.name} at ${item.tx},${item.ty} (n=${n})`;
      assert.ok(TOWN_PROP_NAMES.includes(item.name), `${where}: not in TOWN_PROP_NAMES`);
      assert.ok(inBounds({ x: item.tx, y: item.ty, w: 1, h: 1 }, t.bounds), `${where}: outside bounds`);
      assert.equal(grid.blocked[item.ty][item.tx], true, `${where}: stands on a walkable tile`);
      assert.ok(!houses.some((h) => inRect(h, item.tx, item.ty)), `${where}: inside a house`);
      assert.ok(!roadAt(t, item.tx, item.ty), `${where}: on a road`);
      assert.ok(!inRect(t.pond, item.tx, item.ty), `${where}: in the pond`);
      if (item.name !== 'fountain') assert.ok(!inRect(t.plaza, item.tx, item.ty), `${where}: on the plaza`);
      const key = `${item.tx},${item.ty}`;
      assert.ok(!at.has(key), `${where}: two props share a tile`);
      at.add(key);
    }

    // The decor is deterministic: the same layout draws the same town.
    assert.deepEqual(townDecor(t), items, `n=${n}: townDecor is not deterministic`);
  }
});

test('TOWN AC-8: bounds, worldBounds and overviewFocus follow layout.bounds, and A1 picks 0.5', async () => {
  class Rectangle {
    constructor(x, y, width, height) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
    }
  }
  globalThis.Phaser = { Geom: { Rectangle } };
  try {
    const { Town, GRASS_MARGIN, SKY } = await import('../src/town-view.js');
    const { townFraming } = await import('../src/gestures.js');

    const layout = layoutTown(agents(6));
    const town = { layout, margin: GRASS_MARGIN };
    const getter = (name) => {
      const desc = Object.getOwnPropertyDescriptor(Town.prototype, name);
      assert.ok(desc && typeof desc.get === 'function', `Town.prototype.${name} is a getter`);
      return desc.get.call(town);
    };

    // GUL-2690: the town's rects in world px are their iso boxes, not tiles * TILE
    const { isoBox, tileCentre } = await import('../src/iso.js');
    const b = layout.bounds;
    const isoB = isoBox({ x: b.x, y: b.y, w: b.w, h: b.h });
    const spaced = isoBox({
      x: b.x - GRASS_MARGIN, y: b.y - GRASS_MARGIN,
      w: b.w + GRASS_MARGIN * 2, h: b.h + GRASS_MARGIN * 2,
    });
    const bounds = getter('bounds');
    assert.deepEqual(
      [bounds.x, bounds.y, bounds.width, bounds.height], [isoB.x, isoB.y, isoB.w, isoB.h],
      'Town.bounds is the iso box of layout.bounds',
    );
    const world = getter('worldBounds');
    assert.deepEqual(
      [world.x, world.y, world.width, world.height],
      [spaced.x, spaced.y - SKY, spaced.w, spaced.h + SKY],
      'worldBounds is the iso box of layout.bounds plus GRASS_MARGIN, with SKY px above it',
    );
    const focus = getter('overviewFocus');
    assert.deepEqual(focus, tileCentre(layout.centre.x, layout.centre.y), 'overviewFocus is the plaza centre through the projection');
    const houseW = getter('houseWidth');
    assert.equal(houseW, 288, 'houseWidth is the 288px iso picture of the 10x8 house');

    const framing = (w, h) => townFraming({ view: { width: w, height: h }, world, focus, houseW });
    assert.equal(framing(1920, 1080).zoom, 1, 'zoom at 1920x1080');
    assert.equal(framing(1280, 800).zoom, 0.5, 'zoom at 1280x800');
    assert.equal(framing(3840, 2160).zoom, 2, 'zoom at 3840x2160');
    const laptop = framing(1280, 800);
    assert.ok(
      Math.abs(laptop.x - focus.x) <= 0.5 && Math.abs(laptop.y - focus.y) <= 0.5,
      `the laptop overview is centred on the plaza, not ${laptop.x},${laptop.y}`,
    );
  } finally {
    delete globalThis.Phaser;
  }
});
