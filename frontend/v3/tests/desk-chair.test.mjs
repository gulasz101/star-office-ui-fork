// GUL-2884 red stage: an agent sits on the cowork chair, so the chair must be under it. This
// file IS the contract for the green stage — the names and rulings below come from the work
// order's spec document and its acceptance criteria:
//
//   ../src/town-view.js : DESK_CHAIR = { flipX: true, dx: -8, dy: 6 } — the chair a desk sprite
//                         is drawn with: mirrored, 8 px left and 6 px down of the desk tile's
//                         foot point
//                         coworkDeskPlacement(...) — where that desk sprite is drawn: the desk
//                         tile's foot point moved by DESK_CHAIR, flipX carried with it
//                         drawCowork() — draws the cowork_desk sprite per desk through
//                         coworkDeskPlacement, calls setFlipX on it, keeps the plain
//                         furnitureTexture(scene, 'desk') block on the desk tile when the art is
//                         off, and keeps the four shared spots (coffee, rack, bay, books) where
//                         they are
//   openspec/           : the change gul-2884-agent-sits-on-the-cowork-chair archived, its delta
//                         in openspec/specs/town-art/spec.md (AC-3, scripts/openspec_check.py)
//
// Pure data plus a fake Phaser scene: no browser, no assets, no network, and paths come from
// this file's own URL, so the checks answer the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { layoutTown } from '../src/town.js';
import { footAnchor, tileCentre, ISO_H } from '../src/iso.js';

const SOURCE = readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');

// the four shared spots drawCowork() places, next to the shells and the desks: kind, corner in
// the cowork, footprint size (town-view.js's own list since GUL-2870)
const SPOTS = [
  ['coffee', 8, 1, 2],
  ['rack', 12, 1, 2],
  ['bay', 8, 7, 2],
  ['books', 12, 7, 2],
];

// A town of `n` agents: one desk each, all inside the cowork, so the layout the checks walk is
// built here instead of committed as fixture files.
const town = (n) => layoutTown(Array.from({ length: n }, (_, i) => ({ name: `agent-${i}`, room: null })));

// the character's feet line on a tile (character.js: tileToWorld + ISO_H / 2 - 2)
const feetY = (tx, ty) => tileCentre(tx, ty).y + ISO_H / 2 - 2;

// The body of the class method `  <name>() { ... }`, up to the closing `  }` line.
function methodBody(text, name) {
  const start = text.indexOf(`\n  ${name}() {`);
  assert.ok(start >= 0, `town-view.js defines the ${name}() method`);
  const end = text.indexOf('\n  }\n', start);
  assert.ok(end >= 0, `the ${name}() method ends with a closing brace at method indentation`);
  return text.slice(start + 1, end + 4);
}

/**
 * The chair placement for one desk. The spec names coworkDeskPlacement() but not its argument
 * list; accept a desk, a (layout, desk) pair or a (layout, index) pair, and insist on a real
 * { x, y } back.
 */
function deskPlacement(mod, layout, desk) {
  assert.equal(typeof mod.coworkDeskPlacement, 'function',
    'town-view.js exports coworkDeskPlacement(...)');
  for (const args of [[desk], [layout, desk], [layout, desk.index]]) {
    let out;
    try {
      out = mod.coworkDeskPlacement(...args);
    } catch {
      continue; // wrong arity: try the next shape
    }
    if (out && Number.isFinite(out.x) && Number.isFinite(out.y)) return out;
  }
  assert.fail(`coworkDeskPlacement(${JSON.stringify(desk)}) did not return a placement { x, y }`);
}

// ---------------------------------------------------------------------------------------
// a Phaser stand-in: the images and textures drawCowork() asks for
// ---------------------------------------------------------------------------------------

function makeImage(x, y, key, added) {
  const img = {
    x, y, key, origin: null, depth: 0, flipX: false,
    setOrigin(ox, oy) { img.origin = [ox, oy]; return img; },
    setDepth(d) { img.depth = d; return img; },
    setFlipX(v) { img.flipX = Boolean(v); return img; },
  };
  added.push(img);
  return img;
}

function makeGraphics(made) {
  const g = { colours: [] };
  g.fillStyle = (colour, alpha = 1) => { g.colours.push({ colour, alpha }); return g; };
  for (const name of ['fillRect', 'lineStyle', 'lineBetween', 'fillTriangle', 'generateTexture', 'destroy']) {
    g[name] = name === 'generateTexture'
      ? (key) => { made.set(key, { key, colours: g.colours.slice() }); return g; }
      : () => g;
  }
  return g;
}

/**
 * Run drawCowork() on a bare Town `this` with every cowork texture loaded and collect the
 * images it places. The plain desk blocks and the four spots are still painted by
 * furnitureTexture(), so their keys resolve to themselves instead of generating a texture.
 */
function drawCowork(layout, { art = true } = {}) {
  const made = new Map();
  const added = [];
  const exists = (key) => art && (key.startsWith('town-cowork-art-') || key.startsWith('town-furniture-'));
  const scene = {
    textures: { exists, get: () => ({ add() {} }) },
    make: { graphics: () => makeGraphics(made) },
    add: { image: (x, y, key) => makeImage(x, y, key, added) },
  };
  const ctx = { scene, layout, shell: [] };
  const { Town } = townViewModule;
  assert.equal(typeof Town.prototype.drawCowork, 'function',
    'Town.prototype.drawCowork is a method');
  Town.prototype.drawCowork.call(ctx);
  return { added, made, shell: ctx.shell };
}

let townViewModule;
test.before(async () => {
  townViewModule = await import('../src/town-view.js');
});

// ---------------------------------------------------------------------------------------
// AC-1 — the chair is the desk sprite, mirrored, 8 px left and 6 px down of the desk's foot
// ---------------------------------------------------------------------------------------
test('DC AC-1: every desk sprite is mirrored 8 px left and 6 px down of its desk tile foot', async () => {
  const mod = await import('../src/town-view.js');

  assert.ok(mod.DESK_CHAIR && typeof mod.DESK_CHAIR === 'object',
    'town-view.js exports DESK_CHAIR');
  const chair = {
    flipX: mod.DESK_CHAIR.flipX,
    dx: mod.DESK_CHAIR.dx,
    dy: mod.DESK_CHAIR.dy,
  };
  assert.deepEqual(chair, { flipX: true, dx: -8, dy: 6 },
    'DESK_CHAIR is { flipX: true, dx: -8, dy: 6 }');

  const layout = town(40);
  assert.equal(layout.desks.length, 40, 'a 40-agent town has 40 desks');
  const seatBelow = layout.desks.filter((d) => d.seat.ty > d.ty);
  assert.equal(seatBelow.length, 32,
    `32 of the 40 desks have their seat below them, got ${seatBelow.length}`);

  // every desk, whichever side its seat is on: the chair is the desk sprite, mirrored, at the
  // desk tile's foot point moved by DESK_CHAIR
  for (const desk of layout.desks) {
    const foot = footAnchor({ x: desk.tx, y: desk.ty, w: 1, h: 1 });
    const at = deskPlacement(mod, layout, desk);
    const where = `desk ${desk.index} at ${desk.tx},${desk.ty}`;
    assert.equal(at.flipX ?? mod.DESK_CHAIR.flipX, true, `${where}: the chair is mirrored (flipX)`);
    assert.equal(at.x, foot.x + mod.DESK_CHAIR.dx,
      `${where}: the chair is DESK_CHAIR.dx from the desk tile foot (${at.x} vs ${foot.x + mod.DESK_CHAIR.dx})`);
    assert.equal(at.y, foot.y + mod.DESK_CHAIR.dy,
      `${where}: the chair is DESK_CHAIR.dy from the desk tile foot (${at.y} vs ${foot.y + mod.DESK_CHAIR.dy})`);
  }

  // the 32 desks whose seat is below: there the chair foot lands on the seat, on the feet line
  // of the tile the agent sits on, just right of its centre — the agent is in the chair
  for (const desk of seatBelow) {
    const foot = footAnchor({ x: desk.tx, y: desk.ty, w: 1, h: 1 });
    const at = deskPlacement(mod, layout, desk);
    const seat = tileCentre(desk.seat.tx, desk.seat.ty);
    const where = `desk ${desk.index}: seat ${desk.seat.tx},${desk.seat.ty}`;
    assert.equal(at.y, feetY(desk.seat.tx, desk.seat.ty),
      `${where}: the chair foot is on the seat's feet line (${at.y} vs ${feetY(desk.seat.tx, desk.seat.ty)})`);
    assert.ok(at.x > seat.x && at.x < foot.x,
      `${where}: the chair foot ${at.x} sits between the seat centre ${seat.x} and the desk foot ${foot.x}`);
  }
});

// ---------------------------------------------------------------------------------------
// AC-2 — drawCowork draws the chair through coworkDeskPlacement with setFlipX, and keeps the
// plain desk block on its desk tile and the four shared spots where they are
// ---------------------------------------------------------------------------------------
test('DC AC-2: drawCowork draws the chair with setFlipX and keeps the blocks and the spots', async () => {
  const mod = await import('../src/town-view.js');
  const layout = town(40);

  // source: the drawing code asks coworkDeskPlacement() and flips the sprite
  const drawCoworkBody = methodBody(SOURCE, 'drawCowork');
  for (const needle of ['coworkDeskPlacement(', 'setFlipX']) {
    assert.ok(drawCoworkBody.includes(needle), `drawCowork contains ${needle}`);
  }

  const { added, shell } = drawCowork(layout, { art: true });
  const chairKey = mod.townCoworkKey('cowork_desk');
  const blockKey = 'town-furniture-desk';

  // the cowork shell still stands where coworkPlacement() puts it
  const shellArt = mod.coworkPlacement(layout.cowork);
  const drawnShell = added.find((img) => img.key === mod.townCoworkKey('cowork'));
  assert.ok(drawnShell, 'drawCowork draws the cowork shell sprite');
  assert.equal(drawnShell.x, shellArt.x, 'the shell starts at the cowork box left edge');
  assert.equal(drawnShell.y, shellArt.y, 'the shell stands on the cowork box bottom corner');

  // the chairs: one cowork_desk sprite per desk, through coworkDeskPlacement, mirrored
  const chairs = added.filter((img) => img.key === chairKey && img.flipX === true);
  assert.equal(chairs.length, layout.desks.length,
    `one chair sprite per desk (${chairs.length} vs ${layout.desks.length})`);
  for (const desk of layout.desks) {
    const at = deskPlacement(mod, layout, desk);
    const chair = chairs.find((img) => img.x === at.x && img.y === at.y);
    const where = `desk ${desk.index}: chair at ${at.x},${at.y}`;
    assert.ok(chair, `${where} is drawn by drawCowork`);
    assert.equal(chair.flipX, true, `${where}: setFlipX(true) was called`);
    assert.deepEqual(chair.origin, [0.5, 1], `${where}: the chair stands on its foot point`);
    assert.ok(Number.isFinite(chair.depth), `${where}: the chair has a depth`);
  }

  // with the art off the cowork keeps today's plain desk blocks, one on each desk tile
  const bare = drawCowork(layout, { art: false }).added;
  const blocks = bare.filter((img) => img.key === blockKey);
  assert.equal(blocks.length, layout.desks.length,
    `the plain desk block is still drawn per desk (${blocks.length} vs ${layout.desks.length})`);
  for (const desk of layout.desks) {
    const foot = footAnchor({ x: desk.tx, y: desk.ty, w: 1, h: 1 });
    const block = blocks.find((img) => img.x === foot.x && img.y === foot.y);
    const where = `desk ${desk.index} at ${desk.tx},${desk.ty}`;
    assert.ok(block, `${where}: the plain desk block stays on the desk tile foot ${foot.x},${foot.y}`);
    assert.deepEqual(block.origin, [0.5, 1], `${where}: the block stands on its foot point`);
    assert.equal(block.depth, foot.y, `${where}: the block sorts by its foot point`);
  }

  // the four shared spots are still there, where GUL-2870 put them (with the art on and off)
  for (const [kind, tx, ty, size] of SPOTS) {
    const key = `town-furniture-${kind}`;
    const at = footAnchor({
      x: layout.cowork.x + tx,
      y: layout.cowork.y + ty,
      w: size,
      h: size,
    });
    for (const images of [added, bare]) {
      const spot = images.find((img) => img.key === key && img.x === at.x && img.y === at.y);
      assert.ok(spot, `${key} is still drawn at the cowork's ${kind} spot (${at.x},${at.y})`);
      assert.deepEqual(spot.origin, [0.5, 1], `${key} stands on its foot point`);
      assert.equal(spot.depth, at.y - 1, `${key} keeps today's depth`);
    }
  }

  // everything drawn is kept on the shell list the town clears between redraws
  assert.ok(shell.length >= added.length,
    `drawCowork keeps its images on this.shell (${shell.length} vs ${added.length})`);
});
