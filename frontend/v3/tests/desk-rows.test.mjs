// GUL-2986 red stage (B2b): desks across the hall. This file IS the contract for the green
// stage — the numbers and rulings below come from the work order's acceptance criteria:
//
//   ../src/town.js      : layoutTown(n).desks — 50 fixed tiles, 10 desk columns either side of
//                         the aisle at column 6 of the cowork and desk rows 1, 3, 5, 7 and 9,
//                         each with its seat on the tile below; a desk never moves as the town
//                         grows, so desk i of a small town is desk i of a fifty-desk town
//   ../src/town.js      : buildTownGrid(layout) — every desk tile blocked, every seat walkable,
//                         no desk or seat on a shared spot, and townPath() from every plot door
//                         to every seat and every shared spot of a fifty-agent town
//   ../src/town-life.js : SHARED_SPOTS — the four shared places, each a list of relative
//                         tiles, all standing in cowork columns 12 and 13
//   ../src/town-view.js : drawCowork() — the coffee, rack, bay and books spots are placed on
//                         the FIRST tile of their SHARED_SPOTS list, not on a tile of its own
//
// A fifty-agent town is built here instead of committed as fixture files, and nothing outside
// the repo is read, so the checks answer the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';

import { layoutTown, buildTownGrid, townPath } from '../src/town.js';
import * as townLife from '../src/town-life.js';
import * as townView from '../src/town-view.js';
import { footAnchor } from '../src/iso.js';

const { Town } = townView;
// AC-3 names SHARED_SPOTS but not the module that owns it: town-life.js holds it today.
const SHARED_SPOTS = townLife.SHARED_SPOTS ?? townView.SHARED_SPOTS;

// The hall's desk grid, as tiles relative to layout.cowork's top-left corner: the aisle is
// column 6, the desk columns sit 1..5 and 7..11 either side of it, and a seat stands on the
// tile below each desk, so the desk rows are 1, 3, 5, 7 and 9.
const AISLE_COLUMN = 6;
const DESK_COLUMNS = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11];
const DESK_ROWS = [1, 3, 5, 7, 9];
const DESK_COUNT = DESK_COLUMNS.length * DESK_ROWS.length; // 50

const SPOT_NAMES = ['wait', 'ops', 'build', 'read'];
// the furniture texture drawCowork() paints each shared spot with, and its SHARED_SPOTS list
const SPOT_FURNITURE = [['coffee', 'wait'], ['rack', 'ops'], ['bay', 'build'], ['books', 'read']];

const town = (n) =>
  layoutTown(Array.from({ length: n }, (_, i) => ({ name: `agent-${i}`, room: null })));

// a tile as the hall reads it: relative to the cowork's top-left corner
const inHall = (cowork, tile) => ({ tx: tile.tx - cowork.x, ty: tile.ty - cowork.y });

const deskTile = (cowork, desk) => inHall(cowork, desk);
const seatTile = (cowork, desk) => inHall(cowork, desk.seat);

const spotTable = () => {
  assert.ok(SHARED_SPOTS && typeof SHARED_SPOTS === 'object',
    'town-life.js exports SHARED_SPOTS');
  assert.deepEqual(Object.keys(SHARED_SPOTS).sort(), [...SPOT_NAMES].sort(),
    'SHARED_SPOTS is the four shared places: wait, ops, build and read');
  for (const name of SPOT_NAMES) {
    const list = SHARED_SPOTS[name];
    assert.ok(Array.isArray(list) && list.length > 0,
      `SHARED_SPOTS.${name} is a non-empty list of tiles`);
    for (const tile of list) {
      assert.ok(tile && Number.isInteger(tile.tx) && Number.isInteger(tile.ty),
        `SHARED_SPOTS.${name} holds { tx, ty } tiles (${JSON.stringify(tile)})`);
    }
  }
  return SHARED_SPOTS;
};

// every shared spot of a layout, in absolute town tiles, tagged with the place it belongs to
const spotTiles = (layout) => {
  const out = [];
  for (const [name, list] of Object.entries(spotTable())) {
    for (const rel of list) {
      out.push({ name, tx: layout.cowork.x + rel.tx, ty: layout.cowork.y + rel.ty });
    }
  }
  return out;
};

// ---------------------------------------------------------------------------------------
// a Phaser stand-in: just the textures and images drawCowork() asks for
// ---------------------------------------------------------------------------------------

function makeGraphics() {
  const g = { visible: true };
  for (const name of [
    'clear', 'setPosition', 'setDepth', 'setVisible', 'setAlpha', 'fillStyle', 'lineStyle',
    'fillRect', 'lineBetween', 'fillTriangle', 'fillRoundedRect', 'strokeRoundedRect',
  ]) g[name] = () => g;
  g.generateTexture = () => g;
  g.destroy = () => {};
  return g;
}

function makeImage(x, y, key, added) {
  const img = {
    x, y, key, origin: null, depth: 0, alpha: 1, flipX: false,
    setOrigin(ox, oy) { img.origin = [ox, oy]; return img; },
    setDepth(d) { img.depth = d; return img; },
    setFlipX(f) { img.flipX = f; return img; },
    setAlpha(a) { img.alpha = a; return img; },
    setVisible() { return img; },
  };
  added.push(img);
  return img;
}

/**
 * Run drawCowork() on a bare Town `this` with every texture missing, so the cowork falls back
 * to furnitureTexture() and we see exactly the images it places: one plain block per desk and
 * one per shared spot. Returns the placed images in the order drawCowork() adds them.
 */
function drawCowork(layout) {
  assert.equal(typeof Town.prototype.drawCowork, 'function',
    'Town.prototype.drawCowork is a method');
  const added = [];
  const scene = {
    textures: { exists: () => false, get: () => ({ add() {} }) },
    make: { graphics: () => makeGraphics() },
    add: { image: (x, y, key) => makeImage(x, y, key, added) },
  };
  const ctx = { scene, layout, shell: [] };
  Town.prototype.drawCowork.call(ctx);
  return added;
}

// ---------------------------------------------------------------------------------------------
// AC-1 — fifty fixed desk tiles, seat below each, aisle at column 6, and no desk ever moves
// ---------------------------------------------------------------------------------------------
test('ROWS AC-1: fifty desks take the hall\'s fixed tiles, a seat below each, and never move', () => {
  const layout = town(DESK_COUNT);
  assert.equal(layout.desks.length, DESK_COUNT,
    `a town of ${DESK_COUNT} agents has one desk each, got ${layout.desks.length}`);

  assert.ok(Number.isInteger(layout.cowork.x) && Number.isInteger(layout.cowork.y),
    'the hall is measured from the cowork rectangle\'s top-left corner');

  const taken = new Map(); // "tx,ty" -> desk index
  for (const desk of layout.desks) {
    const at = deskTile(layout.cowork, desk);
    const seat = seatTile(layout.cowork, desk);
    const where = `desk ${desk.index} at hall tile (${at.tx}, ${at.ty})`;

    assert.ok(DESK_COLUMNS.includes(at.tx),
      `${where} is not on a desk column — the aisle is column ${AISLE_COLUMN}, desks stand in columns ${DESK_COLUMNS.join(', ')}`);
    assert.ok(DESK_ROWS.includes(at.ty),
      `${where} is not on a desk row — desks stand on rows ${DESK_ROWS.join(', ')}`);
    assert.deepEqual({ tx: seat.tx, ty: seat.ty }, { tx: at.tx, ty: at.ty + 1 },
      `${where} has no seat on the tile below it (seat at ${seat.tx}, ${seat.ty})`);
    assert.ok(seat.ty >= 0 && seat.ty < layout.cowork.h && seat.tx >= 0 && seat.tx < layout.cowork.w,
      `${where} has its seat outside the ${layout.cowork.w} x ${layout.cowork.h} hall (${seat.tx}, ${seat.ty})`);

    const key = `${at.tx},${at.ty}`;
    assert.ok(!taken.has(key), `${where} shares its tile with desk ${taken.get(key)}`);
    taken.set(key, desk.index);
  }

  // the fifty fixed tiles: every desk column on every desk row, nothing else
  const fixed = [];
  for (const ty of DESK_ROWS) for (const tx of DESK_COLUMNS) fixed.push(`${tx},${ty}`);
  assert.equal(taken.size, DESK_COUNT, `the ${DESK_COUNT} desks stand on ${taken.size} distinct tiles`);
  assert.deepEqual([...taken.keys()].sort(), fixed.sort(),
    'the desks take the fifty fixed tiles: every desk column of rows 1, 3, 5, 7 and 9');

  // a desk never moves as the town grows: desk i of a smaller town is desk i of the full hall
  const grown = layout.desks.map((d) => `${d.tx},${d.ty}|${d.seat.tx},${d.seat.ty}`);
  for (const n of [1, 2, 3, 5, 10, 13, 24, 40, 49, DESK_COUNT]) {
    const smaller = town(n);
    assert.equal(smaller.desks.length, n, `a town of ${n} agents has ${n} desks, got ${smaller.desks.length}`);
    for (let i = 0; i < n; i++) {
      const desk = smaller.desks[i];
      assert.equal(`${desk.tx},${desk.ty}|${desk.seat.tx},${desk.seat.ty}`, grown[i],
        `desk ${i} moved when the town grew from ${n} to ${DESK_COUNT} agents`);
    }
  }
});

// ---------------------------------------------------------------------------------------------
// AC-2 — a full hall walks: desks blocked, seats open, spots clear, paths everywhere
// ---------------------------------------------------------------------------------------------
test('ROWS AC-2: every desk blocks, every seat walks, no spot is taken, every door reaches every seat and spot', () => {
  const layout = town(DESK_COUNT);
  const grid = buildTownGrid(layout);
  const blockedAt = (tile) => {
    const row = grid.blocked[tile.ty];
    return !row || row[tile.tx] !== false;
  };

  for (const desk of layout.desks) {
    assert.equal(blockedAt(desk), true,
      `desk ${desk.index} at (${desk.tx}, ${desk.ty}) does not block its tile`);
    assert.equal(blockedAt(desk.seat), false,
      `the seat of desk ${desk.index} at (${desk.seat.tx}, ${desk.seat.ty}) is not walkable`);
  }

  const spots = spotTiles(layout);
  const deskKeys = new Set(layout.desks.map((d) => `${d.tx},${d.ty}`));
  const seatKeys = new Set(layout.desks.map((d) => `${d.seat.tx},${d.seat.ty}`));
  for (const spot of spots) {
    const key = `${spot.tx},${spot.ty}`;
    assert.ok(!deskKeys.has(key), `the ${spot.name} spot at (${spot.tx}, ${spot.ty}) stands on a desk`);
    assert.ok(!seatKeys.has(key), `the ${spot.name} spot at (${spot.tx}, ${spot.ty}) stands on a seat`);
    assert.equal(blockedAt(spot), false,
      `the ${spot.name} spot at (${spot.tx}, ${spot.ty}) is not walkable`);
  }

  // townPath from every plot door to every seat and every shared spot
  const targets = [
    ...layout.desks.map((d) => ({ what: `the seat of desk ${d.index}`, tx: d.seat.tx, ty: d.seat.ty })),
    ...spots.map((s) => ({ what: `the ${s.name} spot`, tx: s.tx, ty: s.ty })),
  ];
  for (const plot of layout.plots) {
    const from = [plot.door.tx, plot.door.ty];
    for (const target of targets) {
      const path = townPath(grid, from, [target.tx, target.ty]);
      assert.ok(Array.isArray(path) && path.length > 0,
        `townPath finds no way from the door of plot ${plot.index} at (${from[0]}, ${from[1]}) to ${target.what} at (${target.tx}, ${target.ty})`);
    }
  }
});

// ---------------------------------------------------------------------------------------------
// AC-3 — the shared spots stand in columns 12 and 13, drawn on the first tile of their list
// ---------------------------------------------------------------------------------------------
test('ROWS AC-3: the shared spots stand in columns 12 and 13 and drawCowork draws each on its first tile', () => {
  const spots = spotTable();
  for (const [name, list] of Object.entries(spots)) {
    for (const tile of list) {
      assert.ok(tile.tx === 12 || tile.tx === 13,
        `the ${name} spot at (${tile.tx}, ${tile.ty}) is not in columns 12 or 13 of the hall`);
    }
  }

  const layout = town(DESK_COUNT);
  const added = drawCowork(layout);
  for (const [kind, name] of SPOT_FURNITURE) {
    const first = spots[name][0];
    const images = added.filter((img) => img.key === `town-furniture-${kind}`);
    assert.equal(images.length, 1,
      `drawCowork draws one ${kind} spot for SHARED_SPOTS.${name}, got ${images.length}`);

    // the spot's foot point for the footprint it is drawn on; the footprint's size is not
    // pinned here, only the tile it stands on
    const anchors = [];
    for (const w of [1, 2, 3]) {
      for (const h of [1, 2, 3]) {
        anchors.push(footAnchor({
          x: layout.cowork.x + first.tx,
          y: layout.cowork.y + first.ty,
          w,
          h,
        }));
      }
    }
    const img = images[0];
    assert.ok(anchors.some((a) => a.x === img.x && a.y === img.y),
      `the ${kind} spot is drawn at (${img.x}, ${img.y}), not on the first tile (${first.tx}, ${first.ty}) of SHARED_SPOTS.${name}`);
  }
});

// ---------------------------------------------------------------------------------------------
// AC-4 — thirteen agents spread over rows 1, 3, 5 and 7, on both sides of the aisle
// ---------------------------------------------------------------------------------------------
test('ROWS AC-4: thirteen agents sit in rows 1, 3, 5 and 7 on both sides of the aisle', () => {
  const layout = town(13);
  assert.equal(layout.desks.length, 13, `a town of 13 agents has 13 desks, got ${layout.desks.length}`);

  const rows = new Set();
  const byRow = new Map();
  for (const desk of layout.desks) {
    const at = deskTile(layout.cowork, desk);
    rows.add(at.ty);
    if (!byRow.has(at.ty)) byRow.set(at.ty, []);
    byRow.get(at.ty).push(at.tx);
  }

  assert.deepEqual([...rows].sort((a, b) => a - b), [1, 3, 5, 7],
    `thirteen agents sit in hall rows 1, 3, 5 and 7, got rows ${[...rows].sort((a, b) => a - b).join(', ')}`);
  for (const row of [1, 3, 5, 7]) {
    const columns = byRow.get(row) ?? [];
    assert.ok(columns.some((tx) => tx < AISLE_COLUMN),
      `row ${row} has no desk left of the aisle at column ${AISLE_COLUMN} (columns ${columns.join(', ')})`);
    assert.ok(columns.some((tx) => tx > AISLE_COLUMN),
      `row ${row} has no desk right of the aisle at column ${AISLE_COLUMN} (columns ${columns.join(', ')})`);
  }
});
