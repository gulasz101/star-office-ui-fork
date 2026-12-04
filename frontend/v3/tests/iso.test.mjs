// GUL-2690 red stage (I1): the town is drawn in 2:1 isometric. This file IS the contract for
// the green stage — the names below are the ones the spec names, because the acceptance
// criteria name the behaviour, not the module. They live in the paths the work order allows:
//
//   ../src/iso.js       : ISO_W = 32, ISO_H = 16
//                         project(tx, ty)     -> { x: (tx - ty) * 16, y: (tx + ty) * 8 }
//                         unproject(wx, wy)   -> { tx, ty } fractional, the exact inverse
//                         tileCentre(tx, ty)  -> the centre of tile (tx, ty)'s diamond
//                         isoBox({ x, y, w, h }) -> the projected box, (w + h) * 16 wide
//                         footAnchor(rect), houseAnchor(rect) -> the bottom-corner anchors
//                         (pure: no Phaser, no TILE import)
//   ../src/town-view.js : townFrame(layout) -> the iso box of plots + cowork + roads
//                         townHit(layout, tx, ty) -> { index, rect } in fractional tiles
//                         townWorld(layout) -> iso box of the town + grass margin + 144 px sky
//                         nav.tileToWorld = iso.js tileCentre
//   ../src/gestures.js  : townFraming({ view, world, focus, houseW }) (unchanged rule)
//
// Pure data only: no Phaser, no browser, no path outside the repo, nothing host-specific.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHAR_H } from '../src/config.js';
import { layoutTown } from '../src/town.js';
import { townAgentsFor } from '../src/rooms.js';
import { GRASS_MARGIN } from '../src/town-view.js';

const EPS = 1e-9;
const SKY = 144; // the world's extra sky above the houses
const HOUSE_W = 288; // a 10 x 8 tile house: (10 + 8) * 16 px
const MIN_HOUSE_PX = 96;
const MIN_CHAR_PX = 24;

const widthOf = (r) => r.w ?? r.width;
const heightOf = (r) => r.h ?? r.height;
const names = (n) => Array.from({ length: n }, (_, i) => `agent-${i}`);
const layoutFor = (n) => layoutTown(townAgentsFor(names(n)));

// the spec's own formulas, written out here so a broken iso.js cannot agree with itself
const projectOf = (tx, ty) => ({ x: (tx - ty) * 16, y: (tx + ty) * 8 });
const tileCentreOf = (tx, ty) => projectOf(tx + 0.5, ty + 0.5);
const isoBoxOf = (r) => ({
  x: (r.x - r.y - heightOf(r)) * 16,
  y: (r.x + r.y) * 8,
  w: (widthOf(r) + heightOf(r)) * 16,
  h: (widthOf(r) + heightOf(r)) * 8,
});

const near = (got, want, msg) =>
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= EPS, `${msg}: expected ${want}, got ${got}`);
const nearPoint = (got, want, msg) => {
  assert.ok(got && typeof got === 'object', `${msg}: expected a point, got ${JSON.stringify(got)}`);
  near(got.x, want.x, `${msg}.x`);
  near(got.y, want.y, `${msg}.y`);
};

const unionOf = (rects) => rects.reduce((a, r) => ({
  x: Math.min(a.x, r.x),
  y: Math.min(a.y, r.y),
  right: Math.max(a.right, r.x + widthOf(r)),
  bottom: Math.max(a.bottom, r.y + heightOf(r)),
}), { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity });

const townPieces = (layout) => [
  ...layout.plots.map((p) => ({ x: p.x, y: p.y, w: widthOf(p), h: heightOf(p) })),
  layout.cowork,
  ...layout.roads,
];
const unionRectOf = (layout) => {
  const u = unionOf(townPieces(layout));
  return { x: u.x, y: u.y, w: u.right - u.x, h: u.bottom - u.y };
};

const inside = (r, tx, ty) =>
  tx + 0.5 >= r.x - EPS && tx + 0.5 < r.x + widthOf(r) + EPS
  && ty + 0.5 >= r.y - EPS && ty + 0.5 < r.y + heightOf(r) + EPS;

const readSource = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

async function isoModule() {
  const mod = await import('../src/iso.js');
  for (const fn of ['project', 'unproject', 'tileCentre', 'isoBox', 'houseAnchor']) {
    assert.equal(typeof mod[fn], 'function', `iso.js exports ${fn}(...)`);
  }
  return mod;
}

async function townModule() {
  const mod = await import('../src/town-view.js');
  for (const fn of ['townFrame', 'townHit']) {
    assert.equal(typeof mod[fn], 'function', `town-view.js exports ${fn}(...)`);
  }
  return mod;
}

// ---------------------------------------------------------------------------------------------
// AC-1 — the projection: a tile's top corner, its centre, and the inverse
// ---------------------------------------------------------------------------------------------
test('ISO AC-1: project, tileCentre and unproject are the 2:1 projection and its exact inverse', async () => {
  const { project, unproject, tileCentre, isoBox } = await isoModule();

  nearPoint(project(0, 0), { x: 0, y: 0 }, 'project(0, 0)');
  nearPoint(project(10, 4), { x: 96, y: 112 }, 'project(10, 4) is ((10 - 4) * 16, (10 + 4) * 8)');
  nearPoint(project(-3, 7), { x: -160, y: 32 }, 'project(-3, 7)');
  for (const [tx, ty] of [[0, 0], [1, 0], [0, 1], [10, 4], [37, 12], [-5, 40]]) {
    nearPoint(project(tx, ty), projectOf(tx, ty), `project(${tx}, ${ty}) is the 32x16 diamond formula`);
  }

  nearPoint(tileCentre(10, 4), { x: 96, y: 120 }, 'tileCentre(10, 4) is the centre of its diamond');
  for (const [tx, ty] of [[0, 0], [1, 2], [-3, 5], [37, 12]]) {
    nearPoint(tileCentre(tx, ty), projectOf(tx + 0.5, ty + 0.5),
      `tileCentre(${tx}, ${ty}) is project(tx + 0.5, ty + 0.5)`);
  }

  // unproject inverts project exactly, fractional tiles included
  for (let tx = -5; tx <= 40; tx += 0.25) {
    for (let ty = -5; ty <= 40; ty += 0.25) {
      const back = unproject(project(tx, ty).x, project(tx, ty).y);
      assert.ok(back && typeof back === 'object', `unproject(project(${tx}, ${ty})) returns a point, got ${JSON.stringify(back)}`);
      near(back.tx, tx, `unproject(project(${tx}, ${ty})).tx`);
      near(back.ty, ty, `unproject(project(${tx}, ${ty})).ty`);
    }
  }
  // and a tile centre unprojects to inside its own tile
  for (const [tx, ty] of [[0, 0], [10, 4], [-3, 7], [37, 12]]) {
    const c = tileCentre(tx, ty);
    const tile = unproject(c.x, c.y);
    assert.equal(Math.floor(tile.tx), tx, `unproject(tileCentre(${tx}, ${ty})).tx floors to ${tx}, got ${tile.tx}`);
    assert.equal(Math.floor(tile.ty), ty, `unproject(tileCentre(${tx}, ${ty})).ty floors to ${ty}, got ${tile.ty}`);
  }

  const box = isoBox({ x: 0, y: 0, w: 10, h: 8 });
  nearPoint(box, { x: -128, y: 0 }, 'isoBox({ x: 0, y: 0, w: 10, h: 8 })');
  near(box.w, 288, 'a 10x8 house box is (10 + 8) * 16 px wide');
  near(box.h, 144, 'a 10x8 house box is (10 + 8) * 8 px tall');
  for (const r of [{ x: 79, y: 33, w: 10, h: 8 }, { x: 36, y: 32, w: 112, h: 66 }, { x: -4, y: 9, w: 3, h: 3 }]) {
    const got = isoBox(r);
    const want = isoBoxOf(r);
    nearPoint(got, want, `isoBox({ x: ${r.x}, y: ${r.y}, w: ${r.w}, h: ${r.h} })`);
    near(got.w, want.w, `isoBox({ x: ${r.x}, y: ${r.y} }) width`);
    near(got.h, want.h, `isoBox({ x: ${r.x}, y: ${r.y} }) height`);
  }
});

// ---------------------------------------------------------------------------------------------
// AC-2 — frame, click and house anchor all go through the projection
// ---------------------------------------------------------------------------------------------
test('ISO AC-2: townFrame is the iso box of the town, townHit picks by tile, houseAnchor sits on the bottom diamond', async () => {
  const { townFrame, townHit } = await townModule();

  for (const n of [6, 18]) {
    const layout = layoutFor(n);
    const where = `${n} agents`;

    // the frame: the iso box of plots + cowork + roads, in tiles
    const frame = townFrame(layout);
    const box = isoBoxOf(unionRectOf(layout));
    nearPoint(frame, box, `${where}: townFrame is the iso box of the town`);
    near(widthOf(frame), box.w, `${where}: townFrame width`);
    near(heightOf(frame), box.h, `${where}: townFrame height`);

    // a click by tile picks a plot from the centre of its house, and a desk from its tiles
    for (const plot of layout.plots) {
      const h = plot.house;
      const tx = h.x + (widthOf(h) >> 1);
      const ty = h.y + (heightOf(h) >> 1);
      const hit = townHit(layout, tx + 0.5, ty + 0.5);
      assert.ok(hit, `${where}: plot ${plot.index}: a click at the centre of its house (${tx}, ${ty}) is a target`);
      assert.equal(hit.index, plot.index,
        `${where}: the click at (${tx}, ${ty}) opens plot ${plot.index}, got ${hit.index}`);
      assert.ok(hit.rect && typeof hit.rect === 'object',
        `${where}: plot ${plot.index}: the hit carries a rect in tiles, got ${JSON.stringify(hit.rect)}`);
      assert.ok(widthOf(hit.rect) <= widthOf(plot) + EPS && heightOf(hit.rect) <= heightOf(plot) + EPS,
        `${where}: plot ${plot.index}: the rect is at most the plot, got ${widthOf(hit.rect)}x${heightOf(hit.rect)} tiles`);
      assert.ok(inside(hit.rect, tx, ty),
        `${where}: plot ${plot.index}: the rect holds the clicked tile (${tx}, ${ty}), got ${JSON.stringify(hit.rect)}`);
    }

    for (const desk of layout.desks) {
      for (const tile of [{ tx: desk.tx, ty: desk.ty }, { tx: desk.seat.tx, ty: desk.seat.ty }]) {
        const hit = townHit(layout, tile.tx + 0.5, tile.ty + 0.5);
        assert.ok(hit, `${where}: desk ${desk.index}: a click at tile (${tile.tx}, ${tile.ty}) is a target`);
        assert.equal(hit.index, desk.index,
          `${where}: tile (${tile.tx}, ${tile.ty}) belongs to desk ${desk.index}, got ${hit.index}`);
        assert.ok(hit.rect && typeof hit.rect === 'object',
          `${where}: desk ${desk.index}: the hit carries a rect in tiles, got ${JSON.stringify(hit.rect)}`);
        assert.ok(inside(hit.rect, tile.tx, tile.ty),
          `${where}: desk ${desk.index}: the rect holds tile (${tile.tx}, ${tile.ty}), got ${JSON.stringify(hit.rect)}`);
      }
    }

    // a road tile between the plots is nobody's house
    const plots = layout.plots;
    const inRect = (r, tx, ty) => tx >= r.x && tx < r.x + widthOf(r) && ty >= r.y && ty < r.y + heightOf(r);
    const deskTiles = new Set(layout.desks.flatMap((d) => [`${d.tx},${d.ty}`, `${d.seat.tx},${d.seat.ty}`]));
    const roadTiles = [];
    for (const road of layout.roads) {
      for (let ty = road.y; ty < road.y + heightOf(road) && roadTiles.length < 5; ty++) {
        for (let tx = road.x; tx < road.x + widthOf(road) && roadTiles.length < 5; tx++) {
          if (plots.some((p) => inRect(p, tx, ty))) continue;
          if (inRect(layout.cowork, tx, ty)) continue;
          if (tx === layout.fountain.tx && ty === layout.fountain.ty) continue;
          if (deskTiles.has(`${tx},${ty}`)) continue;
          roadTiles.push({ tx, ty });
        }
      }
      if (roadTiles.length >= 5) break;
    }
    assert.ok(roadTiles.length > 0, `${where}: the layout has road tiles between plots to click on`);
    for (const tile of roadTiles) {
      assert.equal(townHit(layout, tile.tx + 0.5, tile.ty + 0.5), null,
        `${where}: the road tile at ${tile.tx},${tile.ty} is not a target`);
    }

    // the fountain is nobody's house either
    assert.equal(townHit(layout, layout.fountain.tx + 0.5, layout.fountain.ty + 0.5), null,
      `${where}: the fountain tile at ${layout.fountain.tx},${layout.fountain.ty} is not a target`);

    // a 10x8 house draws 288 px wide with its bottom corner on the footprint's bottom diamond
    const { isoBox, houseAnchor } = await isoModule();
    for (const plot of plots) {
      const h = plot.house;
      const anchor = houseAnchor(h);
      const want = isoBox(h);
      assert.ok(anchor && typeof anchor === 'object', `plot ${plot.index}: houseAnchor returns a point, got ${JSON.stringify(anchor)}`);
      near(anchor.x, want.x, `plot ${plot.index}: houseAnchor.x is the house box's left edge`);
      near(anchor.y, want.y + heightOf(want), `plot ${plot.index}: houseAnchor.y is the house box's bottom edge`);
      near(widthOf(anchor), HOUSE_W, `plot ${plot.index}: a 10x8 house picture is ${HOUSE_W} px wide`);
      near(widthOf(anchor), (widthOf(h) + heightOf(h)) * 16, `plot ${plot.index}: (w + h) * 16 px wide`);

      const corner = projectOf(h.x + widthOf(h), h.y + heightOf(h));
      near(anchor.y, corner.y, `plot ${plot.index}: the picture's bottom edge is the footprint diamond's bottom corner y`);
      near(anchor.x + widthOf(h) * 16, corner.x,
        `plot ${plot.index}: the footprint's bottom corner x is (w * 16) from the picture's left edge`);

      // the picture is not centred on that corner: 160 px from the left for 10x8, not 144
      near(corner.x - anchor.x, 160, `plot ${plot.index}: the bottom corner is 160 px from the left edge`);
      assert.ok(Math.abs(anchor.x + widthOf(anchor) / 2 - corner.x) > 1,
        `plot ${plot.index}: the picture is not centred on its bottom corner (half of ${HOUSE_W} is 144, the corner is 160)`);
    }
  }
});

// ---------------------------------------------------------------------------------------------
// AC-3 — the world and the overview framing the camera uses
// ---------------------------------------------------------------------------------------------
test('ISO AC-3: townWorld is the town box plus grass margin and 144 px sky, and townFraming gives 1, 1 and 0.5', async () => {
  const { townWorld } = await import('../src/town-view.js');
  assert.equal(typeof townWorld, 'function', 'town-view.js exports townWorld(layout)');
  const { townFraming } = await import('../src/gestures.js');
  assert.equal(typeof townFraming, 'function', 'gestures.js still exports townFraming({ view, world, focus, houseW })');

  const layout = layoutFor(6);
  const b = layout.bounds;
  const grown = {
    x: b.x - GRASS_MARGIN,
    y: b.y - GRASS_MARGIN,
    w: b.w + GRASS_MARGIN * 2,
    h: b.h + GRASS_MARGIN * 2,
  };
  const box = isoBoxOf(grown);
  const world = townWorld(layout);

  near(world.x, box.x, 'townWorld.x is the iso box left edge');
  near(world.y, box.y - SKY, `townWorld.y is the iso box top edge ${SKY} px higher for the houses`);
  near(widthOf(world), box.w, 'townWorld.w is the iso box width');
  near(heightOf(world), box.h + SKY, `townWorld.h is the iso box height plus ${SKY} px of sky`);
  near(box.y - world.y, SKY, `the world starts ${SKY} px above the town's iso box`);
  assert.ok(box.w > 0 && box.h > 0, `the town's iso box is not empty, got ${box.w}x${box.h}`);

  const focus = tileCentreOf(layout.centre.x, layout.centre.y);
  for (const [width, height, zoom] of [[1920, 1080, 1], [1440, 900, 1], [1280, 800, 0.5]]) {
    const where = `${width}x${height}`;
    const f = townFraming({ view: { width, height }, world, focus, houseW: HOUSE_W });
    assert.equal(f.zoom, zoom, `${where}: the town overview zoom is ${zoom}, got ${f.zoom}`);
    assert.ok(HOUSE_W * f.zoom >= MIN_HOUSE_PX - EPS,
      `${where}: a ${HOUSE_W} px house is >= ${MIN_HOUSE_PX} screen px at zoom ${f.zoom}, got ${(HOUSE_W * f.zoom).toFixed(1)}`);
    assert.ok(CHAR_H * f.zoom >= MIN_CHAR_PX - EPS,
      `${where}: a ${CHAR_H} px character is >= ${MIN_CHAR_PX} screen px at zoom ${f.zoom}, got ${(CHAR_H * f.zoom).toFixed(1)}`);
    assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y),
      `${where}: the framing gives a world-px centre, got ${f.x},${f.y}`);
  }
});

// ---------------------------------------------------------------------------------------------
// AC-4 — one projection: the three drawing modules take their positions from iso.js
// ---------------------------------------------------------------------------------------------
test('ISO AC-4: town-view, character and helpers import iso.js, the town tileToWorld is tileCentre, iso.js is pure', () => {
  const isoSource = readSource('iso.js'); // a missing file is the failure this line reports

  for (const file of ['town-view.js', 'character.js', 'helpers.js']) {
    const source = readSource(file);
    assert.match(source, /import[\s\S]*?from\s+['"]\.\/iso\.js['"]/,
      `${file} imports its positions from './iso.js'`);
  }

  const townView = readSource('town-view.js');
  assert.match(townView, /tileToWorld:\s*tileCentre/,
    "the town's nav.tileToWorld is iso.js tileCentre, not a hand-written tile centre");

  const imports = isoSource.match(/^[ \t]*import[\s\S]*?from\s+['"][^'"]+['"];?/gm) ?? [];
  for (const block of imports) {
    assert.ok(!/phaser/i.test(block), `iso.js imports no Phaser: ${block.trim()}`);
    assert.ok(!/\bTILE\b/.test(block), `iso.js imports no TILE (it is the projection, not layout data): ${block.trim()}`);
  }

  // the projection is its own module, not a layer over the renderer
  assert.match(isoSource, /export\s+(?:function|const)\s+(?:project|tileCentre)\b/,
    'iso.js exports project/tileCentre itself');
});
