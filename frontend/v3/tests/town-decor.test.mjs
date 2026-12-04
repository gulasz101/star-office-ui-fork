// AC-5 of GUL-2336, narrowed by GUL-2612 AC-7: what stands on the grass. Props are set-1
// names on solid tiles inside the town, never on a walkable tile or inside a house, one per
// tile, one fountain on the plaza that no number of agents takes away, and lamps on the ring
// road's inner corners and beside the gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

import { layoutTown, buildTownGrid } from '../src/town.js';
import { townDecor } from '../src/town-decor.js';

const AGENTS = Array.from({ length: 40 }, (_, i) => ({ name: `agent-${i}`, room: null }));
const PROP_DIR = new URL('../assets/town/props/', import.meta.url);
const COUNTS = [1, 2, 8, 9, 20];

let published = null;
const propNames = () => {
  if (published) return published;
  let files;
  try {
    files = readdirSync(PROP_DIR);
  } catch (err) {
    assert.fail(`frontend/v3/assets/town/props is not published (AC-7): ${err.code || err.message}`);
  }
  published = new Set(files.filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));
  return published;
};

const inRect = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

const towns = new Map();
const town = (n) => {
  if (!towns.has(n)) {
    const layout = layoutTown(AGENTS.slice(0, n));
    towns.set(n, { layout, grid: buildTownGrid(layout), decor: townDecor(layout) });
  }
  return towns.get(n);
};

test('AC-5: decor is published set-1 props on solid tiles inside the town, one per tile', () => {
  const names = propNames();
  for (const n of COUNTS) {
    const { layout, grid, decor } = town(n);
    assert.ok(Array.isArray(decor), `n=${n}: townDecor returns a list`);
    const seen = new Set();
    for (const item of decor) {
      const at = `n=${n} ${item && item.name} at (${item && item.tx},${item && item.ty})`;
      assert.equal(typeof item.name, 'string', `${at}: has a name`);
      assert.ok(names.has(item.name), `${at}: ${item.name} is not published as assets/town/props/${item.name}.png`);
      assert.ok(Number.isInteger(item.tx) && Number.isInteger(item.ty), `${at}: has integer tile coordinates`);
      assert.ok(
        item.tx >= 0 && item.ty >= 0 && item.tx < layout.width && item.ty < layout.height,
        `${at}: lies inside the town (${layout.width}x${layout.height})`,
      );
      assert.equal(grid.blocked[item.ty][item.tx], true, `${at}: stands on a tile that is not walkable`);
      for (const plot of layout.plots) {
        assert.equal(inRect(plot.house, item.tx, item.ty), false, `${at}: is outside house footprint of plot ${plot.index}`);
      }
      const key = `${item.tx},${item.ty}`;
      assert.equal(seen.has(key), false, `${at}: tile ${key} carries two props`);
      seen.add(key);
    }
  }
});

test('AC-5: the plaza keeps its one fountain whatever the agent count, and a notice board stands by the gate', () => {
  for (const n of COUNTS) {
    assert.doesNotThrow(() => townDecor(layoutTown(AGENTS.slice(0, n))), `n=${n}: townDecor does not throw`);
  }
  for (const n of COUNTS) {
    const { layout, decor } = town(n);
    const fountains = decor.filter((d) => d.name === 'fountain');
    assert.equal(fountains.length, 1, `n=${n}: exactly one fountain`);
    assert.equal(fountains[0].tx, layout.fountain.tx, `n=${n}: the fountain is on the plaza's fountain tile`);
    assert.equal(fountains[0].ty, layout.fountain.ty, `n=${n}: the fountain is on the plaza's fountain tile`);
    assert.ok(inRect(layout.plaza, fountains[0].tx, fountains[0].ty), `n=${n}: the fountain stands on the plaza`);
  }
  // The board by the gate is the one prop the town reused from the old plaza corner.
  const two = town(2).decor;
  assert.equal(two.filter((d) => d.name === 'notice_board').length, 1, 'n=2: exactly one notice board');
});

test('AC-5: lamps stand on the ring road inner corners and beside the gate, never on it', () => {
  for (const n of COUNTS) {
    const { layout, decor } = town(n);
    const lamps = decor.filter((d) => d.name.startsWith('lamp'));
    assert.ok(lamps.length >= 6, `n=${n}: only ${lamps.length} lamps`);
    const lawn = layout.lawn;
    for (const [cx, cy] of [
      [lawn.x, lawn.y], [lawn.x + lawn.w - 1, lawn.y],
      [lawn.x, lawn.y + lawn.h - 1], [lawn.x + lawn.w - 1, lawn.y + lawn.h - 1],
    ]) {
      assert.ok(
        lamps.some((l) => Math.abs(l.tx - cx) <= 1 && Math.abs(l.ty - cy) <= 1),
        `n=${n}: no lamp at the ring road's inner corner ${cx},${cy}`,
      );
    }
    // Two more flank the gate road as it leaves the plaza.
    const gate = layout.roads.reduce((a, b) => (b.h > a.h ? b : a));
    assert.ok(
      lamps.filter((l) => l.ty >= layout.plaza.y + layout.plaza.h && l.ty <= gate.y + gate.h).length >= 2,
      `n=${n}: fewer than 2 lamps beside the gate road`,
    );
    for (const lamp of lamps) {
      assert.ok(!layout.roads.some((r) => inRect(r, lamp.tx, lamp.ty)), `n=${n}: lamp at ${lamp.tx},${lamp.ty} is on a road`);
      assert.equal(inRect(layout.plaza, lamp.tx, lamp.ty), false, `n=${n}: lamp at ${lamp.tx},${lamp.ty} is on the plaza`);
    }
  }
});

test('AC-5: the same layout draws the same town, and plot 0 keeps 1 to 3 bushes or flower beds', () => {
  for (const n of COUNTS) {
    const layout = layoutTown(AGENTS.slice(0, n));
    assert.deepEqual(townDecor(layout), townDecor(layout), `n=${n}: townDecor is deterministic`);
  }
  const { layout, decor } = town(20);
  const plot = layout.plots[0];
  const yard = decor.filter(
    (d) => (d.name.startsWith('bush_') || d.name.startsWith('flower_bed_')) && inRect(plot, d.tx, d.ty),
  );
  assert.ok(yard.length >= 1 && yard.length <= 3, `plot 0's yard has 1 to 3 bushes or flower beds, got ${yard.length}`);
});
