// GUL-2703 red stage (I1b): the fix-up of I1 (GUL-2690). This file IS the contract for the
// green stage — the names and rulings below come from the work order's spec document:
//
//   ../src/iso.js       : houseCorners(rect) -> { top, left, right, bottom } in the picture's
//                         px, the footprint diamond of a (w + h) * 16 picture; for 10 x 8:
//                         top (128, 144), left (0, 208), right (288, 224), bottom (160, 288)
//   ../src/town-view.js : fenceTiles(plot) -> [{ name, tx, ty }] with fence_h on the top and
//                         bottom rows, fence_v on the left and right columns, fence_post on
//                         the four corners and one fence_gate at plot.door; the pieces are
//                         drawn into the square ground canvas, not as standing images
//                         houseTexture takes its corners from houseCorners and paints an
//                         opaque right wall (no rgba overlay)
//   ../src/main.js      : window.__lodge.iso = { project, unproject, tileCentre }
//   ../../scripts/v3/*  : the five browser checks take their tile maths from the projection
//                         and the I1 zooms (1 at 1920x1080 and 1440x900, 0.5 at 1280x800)
//
// Pure data only: no Phaser, no browser, no network, nothing host-specific. Paths are built
// from this file's own URL, so the checks run the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EPS = 1e-9;
const src = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const script = (name) => readFileSync(new URL(`../../../scripts/v3/${name}`, import.meta.url), 'utf8');
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

const widthOf = (r) => r.w ?? r.width;
const heightOf = (r) => r.h ?? r.height;

const near = (got, want, msg) =>
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= EPS, `${msg}: expected ${want}, got ${got}`);

// the spec's own formula, written out here so a broken iso.js cannot agree with itself
const cornersOfFormula = (rect) => {
  const w = widthOf(rect);
  const h = heightOf(rect);
  const H = (w + h) * 16;
  return {
    top: { x: h * 16, y: H - (w + h) * 8 },
    left: { x: 0, y: H - w * 8 },
    right: { x: (w + h) * 16, y: H - h * 8 },
    bottom: { x: w * 16, y: H },
  };
};

// the body of a top-level `function <name>(...) { ... }` in a source file
function functionBody(sourceText, name) {
  const start = sourceText.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `town-view.js defines function ${name}(...)`);
  const end = sourceText.indexOf('\n}\n', start);
  return sourceText.slice(start, end < 0 ? undefined : end + 3);
}

const names = (n) => Array.from({ length: n }, (_, i) => `agent-${i}`);
async function layoutFor(n) {
  const { layoutTown } = await import('../src/town.js');
  const { townAgentsFor } = await import('../src/rooms.js');
  return layoutTown(townAgentsFor(names(n)));
}

// ---------------------------------------------------------------------------------------------
// AC-1 — houseCorners gives the footprint corners, houseTexture draws the block on them
// ---------------------------------------------------------------------------------------------
test('FIX AC-1: house corners', async () => {
  const iso = await import('../src/iso.js');
  assert.equal(typeof iso.houseCorners, 'function', 'iso.js exports houseCorners(rect)');

  const checkCorners = (rect, want, where) => {
    const got = iso.houseCorners(rect);
    assert.ok(got && typeof got === 'object', `${where}: houseCorners returns an object, got ${JSON.stringify(got)}`);
    for (const corner of ['top', 'left', 'right', 'bottom']) {
      assert.ok(got[corner] && typeof got[corner] === 'object',
        `${where}: houseCorners returns a ${corner} corner, got ${JSON.stringify(got[corner])}`);
      near(got[corner].x, want[corner].x, `${where}: ${corner}.x`);
      near(got[corner].y, want[corner].y, `${where}: ${corner}.y`);
    }
  };

  // the spec's two literal cases: a 10 x 8 house and a 6 x 4 one
  checkCorners({ x: 0, y: 0, w: 10, h: 8 }, {
    top: { x: 128, y: 144 }, left: { x: 0, y: 208 },
    right: { x: 288, y: 224 }, bottom: { x: 160, y: 288 },
  }, '10 x 8 house');
  checkCorners({ x: 0, y: 0, w: 6, h: 4 }, {
    top: { x: 64, y: 80 }, left: { x: 0, y: 112 },
    right: { x: 160, y: 128 }, bottom: { x: 96, y: 160 },
  }, '6 x 4 house');

  // every plot house: the corners follow the formula, and the picture's left edge plus the
  // bottom corner's x is the footprint's bottom corner through the projection
  const layout = await layoutFor(6);
  assert.ok(layout.plots.length >= 6, `layoutTown with 6 agents has 6 plots, got ${layout.plots.length}`);
  for (const plot of layout.plots) {
    const house = plot.house;
    const where = `plot ${plot.index}'s house { x: ${house.x}, y: ${house.y}, w: ${widthOf(house)}, h: ${heightOf(house)} }`;
    checkCorners(house, cornersOfFormula(house), where);

    const anchor = iso.houseAnchor(house);
    const bottom = iso.houseCorners(house).bottom;
    const corner = iso.project(house.x + widthOf(house), house.y + heightOf(house));
    near(anchor.x + bottom.x, corner.x,
      `${where}: the picture's left edge plus its bottom corner x is the footprint's bottom corner x`);
  }

  // the block: houseTexture takes every corner from houseCorners and paints its right wall
  // opaque, not as a black overlay on the grass
  const body = functionBody(src('town-view.js'), 'houseTexture');
  assert.ok(body.includes('houseCorners('), 'houseTexture takes its corners from houseCorners(...)');
  assert.ok(!body.includes('rgba(0, 0, 0, 0.25)'),
    'houseTexture does not paint the right wall with the transparent rgba(0, 0, 0, 0.25) overlay');
});

// ---------------------------------------------------------------------------------------------
// AC-2 — fenceTiles gives every fence piece, the fences are drawn flat into the ground
// ---------------------------------------------------------------------------------------------
test('FIX AC-2: flat fences', async () => {
  const mod = await import('../src/town-view.js');
  assert.equal(typeof mod.fenceTiles, 'function', 'town-view.js exports fenceTiles(plot)');
  const { PLOT_W, PLOT_H } = await import('../src/town.js');

  for (const n of [6, 18]) {
    const layout = await layoutFor(n);
    assert.ok(layout.plots.length > 0, `layoutTown with ${n} agents places plots`);
    for (const plot of layout.plots) {
      const w = plot.w ?? PLOT_W;
      const h = plot.h ?? PLOT_H;
      const where = `${n} agents, plot ${plot.index}`;
      const pieces = mod.fenceTiles(plot);
      assert.ok(Array.isArray(pieces), `${where}: fenceTiles returns an array, got ${JSON.stringify(pieces)}`);

      const want = 2 * (w - 2) + 2 * (h - 2) + 4 + 1;
      assert.equal(pieces.length, want, `${where}: ${want} fence pieces for a ${w} x ${h} plot`);
      for (const piece of pieces) {
        assert.ok(piece && typeof piece.name === 'string' && Number.isInteger(piece.tx) && Number.isInteger(piece.ty),
          `${where}: every piece is { name, tx, ty } in tiles, got ${JSON.stringify(piece)}`);
      }

      const of = (name) => pieces.filter((p) => p.name === name);
      const gates = of('fence_gate');
      assert.equal(gates.length, 1, `${where}: exactly one fence_gate, got ${gates.length}`);
      assert.equal(gates[0].tx, plot.door.tx, `${where}: the gate's tx is the door's tx`);
      assert.equal(gates[0].ty, plot.door.ty, `${where}: the gate's ty is the door's ty`);

      const corners = [
        [plot.x, plot.y], [plot.x + w - 1, plot.y],
        [plot.x, plot.y + h - 1], [plot.x + w - 1, plot.y + h - 1],
      ];
      const posts = of('fence_post');
      assert.equal(posts.length, 4, `${where}: four fence_post pieces, got ${posts.length}`);
      for (const [x, y] of corners) {
        assert.ok(posts.some((p) => p.tx === x && p.ty === y),
          `${where}: a fence_post on the corner tile (${x}, ${y}), got ${JSON.stringify(posts)}`);
      }

      for (const piece of of('fence_h')) {
        assert.ok(piece.ty === plot.y || piece.ty === plot.y + h - 1,
          `${where}: fence_h at (${piece.tx}, ${piece.ty}) is on the top or bottom row`);
      }
      for (const piece of of('fence_v')) {
        assert.ok(piece.tx === plot.x || piece.tx === plot.x + w - 1,
          `${where}: fence_v at (${piece.tx}, ${piece.ty}) is on the left or right column`);
      }
      for (const piece of pieces) {
        assert.ok(['fence_h', 'fence_v', 'fence_post', 'fence_gate'].includes(piece.name),
          `${where}: ${piece.name} is a fence piece`);
      }
    }
  }

  // the pieces are drawn flat: one pure definition plus the ground's own call, and no fence
  // is placed as a standing image any more
  const source = src('town-view.js');
  assert.ok(source.split('fenceTiles(').length - 1 >= 2,
    'town-view.js defines fenceTiles(...) and calls it while drawing the ground');
  assert.ok(!source.includes("post('fence_"),
    'town-view.js no longer places fence pieces as standing images with post(\'fence_...\')');
});

// ---------------------------------------------------------------------------------------------
// AC-3 — main.js exposes the projection, the five browser checks are isometric
// ---------------------------------------------------------------------------------------------
const CHECK_FILES = [
  'framing_browser_check.py',
  'town_layout_browser_check.py',
  'closed_house_check.py',
  'interior_browser_check.py',
  'interior_look_check.py',
];

// the zoom a check file expects for a viewport label, or null when it does not name it
function zoomFor(checkSource, label) {
  const line = checkSource.split('\n').find((l) => l.includes(`'${label}'`));
  if (!line) return null;
  const m = line.match(/,\s*([0-9.]+)\s*\)\s*,?\s*$/);
  return m ? Number(m[1]) : null;
}

test('FIX AC-3: browser checks in isometric', () => {
  const main = src('main.js');
  assert.ok(/iso:\s*\{\s*project,\s*unproject,\s*tileCentre\s*\}/.test(main),
    'main.js sets window.__lodge.iso = { project, unproject, tileCentre }');

  for (const name of CHECK_FILES) {
    const source = script(name);
    assert.ok(source.includes('__lodge.iso') || source.includes('def project('),
      `${name} takes its tile-to-world px from the projection (window.__lodge.iso or a named project())`);
    assert.ok(!source.includes('(tx + 0.5) * TILE'),
      `${name} does not turn tiles into screen px top-down with (tx + 0.5) * TILE`);
  }

  const framing = script('framing_browser_check.py');
  assert.ok(framing.includes("('1920x1080', {'width': 1920, 'height': 1080}, 1)"),
    'framing_browser_check.py expects the I1 overview zoom 1 at 1920x1080');
  assert.equal(zoomFor(framing, '1920x1080'), 1, 'framing_browser_check.py: zoom 1 at 1920x1080');
  assert.equal(zoomFor(framing, '1280x800'), 0.5, 'framing_browser_check.py: zoom 0.5 at 1280x800');
  const laptop = zoomFor(framing, '1440x900');
  assert.ok(laptop === null || laptop === 1,
    `framing_browser_check.py: the I1 overview zoom at 1440x900 is 1, got ${laptop}`);

  // every check still parses: a syntax error is not a browser-check failure
  const cache = mkdtempSync(join(tmpdir(), 'lodge-pycache-'));
  const env = { ...process.env, PYTHONPYCACHEPREFIX: cache };
  for (const name of CHECK_FILES) {
    const file = fileURLToPath(new URL(`../../../scripts/v3/${name}`, import.meta.url));
    try {
      execFileSync('python3', ['-m', 'py_compile', file], { cwd: repoRoot, env, stdio: 'pipe', timeout: 60000 });
    } catch (err) {
      const stderr = err && err.stderr ? String(err.stderr).trim() : String(err && err.message ? err.message : err);
      assert.fail(`${name} does not compile: ${stderr}`);
    }
  }
});
