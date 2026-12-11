// GUL-2870 red stage (W2, re-filed GUL-2856, before that GUL-2819 and GUL-2796): the cowork
// building, its desks and the room furniture on screen. This file IS the contract for the green
// stage — the names and rulings below come from the work order's spec document:
//
//   ../src/town-view.js : FURNITURE_ART_NAMES — the 29 standing furniture names of the room
//                         maps, alphabetical
//                         townCoworkKey(name) -> `town-cowork-art-<name>`
//                         townFurnitureKey(name) -> `town-furniture-art-<name>`
//                         TOWN_ART.cowork / TOWN_ART.furniture — the 31 B2 sprite paths
//                         coworkArtKeys(has) -> { shell, desk } — no shell means no desk sprite
//                         roomPropKey(name, has) -> B2 sprite, else interior-prop-<name>, else null
//                         coworkPlacement(cowork) -> { x, y, depth } from houseAnchor/project
//                         drawCowork uses coworkArtKeys/coworkPlacement and keeps
//                         furnitureTexture(scene, 'desk') as the block; drawRooms uses roomPropKey
//   ../src/main.js      : preload loads TOWN_ART.cowork and TOWN_ART.furniture inside the town branch
//   ../../scripts/v3/publish_town_art.py : publishes assets/generated/town/batches/b2/cowork_v1.png,
//                         cowork_desk_v1.png and <name>_v1.png for the 29 standing furniture pieces
//                         to frontend/v3/assets/town/{cowork,furniture}/ and lists them in index.json
//   town-view.js        : houseTexture, furnitureTexture, windowSpot, roomTexture, drawHouses and
//                         the four shared spots do not change in this order
//
// Pure data only: no Phaser, no browser, no network, nothing host-specific. Paths are built from
// this file's own URL, so the checks run the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const src = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

// GUL-2831: run the project's own Python. A `uv sync` checkout has .venv/bin/python; CI and
// the docker image have neither uv nor a venv, so fall back to the system python3. The
// publisher is stdlib-only, so either interpreter works.
const VENV_PYTHON = join(repoRoot, '.venv/bin/python');
const PYTHON = existsSync(VENV_PYTHON) ? VENV_PYTHON : 'python3';

const B2_SRC = 'assets/generated/town/batches/b2';
const TOWN_ASSETS = 'frontend/v3/assets/town';
// the two cowork pictures and their published size (the shell is (14 + 12) * 16 px wide)
const COWORK_ART = [
  ['cowork', 'cowork_v1.png', 'cowork/cowork.png', 416, 320],
  ['cowork_desk', 'cowork_desk_v1.png', 'cowork/cowork_desk.png', 48, 56],
];
// Four of the 29 shipped furniture sprites are narrower than (w + h) * 16 for their map spot
// (the art is PR #31's, not this order's to change). Every other one follows the footprint.
const NARROW_SPRITES = { book_piles: 32, ironing_board: 32, old_map: 32, potted_palms: 48 };

// the body of a top-level `function <name>(...) { ... }`, up to the closing brace in column 0
function functionBody(text, name) {
  const start = text.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `town-view.js defines function ${name}(...)`);
  const end = text.indexOf('\n}\n', start);
  assert.ok(end >= 0, `function ${name}(...) ends with a closing brace in column 0`);
  return text.slice(start, end + 3);
}

// the body of a class method `  <name>() { ... }`, up to the closing `  }` line
function methodBody(text, name) {
  const start = text.indexOf(`\n  ${name}() {`);
  assert.ok(start >= 0, `town-view.js defines the ${name}() method`);
  const end = text.indexOf('\n  }\n', start);
  assert.ok(end >= 0, `the ${name}() method ends with a closing brace at method indentation`);
  return text.slice(start + 1, end + 4);
}

// the block `const <name> = ... ;` at top level, up to its closing `};` in column 0
function constBody(text, name) {
  const start = text.indexOf(`const ${name}`);
  assert.ok(start >= 0, `town-view.js defines const ${name}`);
  const end = text.indexOf('\n};\n', start);
  assert.ok(end >= 0, `const ${name} ends with a closing }; in column 0`);
  return text.slice(start, end + 4);
}

function pngSize(path) {
  const png = readFileSync(path);
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG', `${path} is a PNG`);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

// name -> { w, h } of every `furniture` object of the room maps, checked to agree across maps
function mapFurniture() {
  const dir = join(repoRoot, 'frontend/v3/maps/interiors');
  assert.ok(existsSync(dir), 'frontend/v3/maps/interiors/ holds the room maps');
  const sizes = new Map();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const map = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    for (const layer of map.layers || []) {
      if (layer.name !== 'furniture') continue;
      for (const object of layer.objects || []) {
        const name = object.name;
        if (!name) continue;
        const w = Number(object.w);
        const h = Number(object.h);
        assert.ok(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0,
          `${file}: furniture '${name}' has no integer w x h footprint`);
        const seen = sizes.get(name);
        assert.ok(!seen || (seen.w === w && seen.h === h),
          `${file}: furniture '${name}' is ${w} x ${h}, other maps have it ${JSON.stringify(seen)}`);
        sizes.set(name, { w, h });
      }
    }
  }
  return sizes;
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// AC-1 — the cowork and the room furniture are drawn from the B2 sprites, blocks when art is off
// ---------------------------------------------------------------------------------------------
test('W2 AC-1: cowork and furniture keys', async () => {
  const { layoutTown } = await import('../src/town.js');
  const { isFloorProp } = await import('../src/interiors.js');
  const { houseAnchor, project, footAnchor } = await import('../src/iso.js');

  let mod;
  try {
    mod = await import('../src/town-view.js');
  } catch (err) {
    assert.fail(`importing frontend/v3/src/town-view.js in Node threw: ${err.message}`);
  }

  // the two key builders, kept apart from furnitureTexture's `town-furniture-<kind>` blocks
  assert.equal(typeof mod.townCoworkKey, 'function', 'town-view.js exports townCoworkKey(name)');
  assert.equal(typeof mod.townFurnitureKey, 'function', 'town-view.js exports townFurnitureKey(name)');
  assert.equal(mod.townCoworkKey('cowork'), 'town-cowork-art-cowork', "townCoworkKey('cowork')");
  assert.equal(mod.townCoworkKey('cowork_desk'), 'town-cowork-art-cowork_desk', "townCoworkKey('cowork_desk')");
  assert.equal(mod.townFurnitureKey('bed'), 'town-furniture-art-bed', "townFurnitureKey('bed')");

  // the 29 standing furniture names are the room maps' furniture minus the rugs
  const sizes = mapFurniture();
  const standing = [...sizes.keys()].filter((name) => !isFloorProp(name)).sort();
  assert.equal(standing.length, 29, `the room maps have 29 standing furniture names, got ${standing.length}`);
  assert.ok(Array.isArray(mod.FURNITURE_ART_NAMES), 'town-view.js exports FURNITURE_ART_NAMES');
  assert.equal(mod.FURNITURE_ART_NAMES.length, 29,
    `FURNITURE_ART_NAMES has 29 names, got ${mod.FURNITURE_ART_NAMES.length}`);
  assert.deepEqual([...mod.FURNITURE_ART_NAMES], standing,
    'FURNITURE_ART_NAMES is the room maps\' standing furniture names, alphabetical');
  assert.ok(!mod.FURNITURE_ART_NAMES.includes('rug_blue'),
    'FURNITURE_ART_NAMES has no rug: rugs stay part of the floor');

  // and the asset lists preload() walks
  const art = mod.TOWN_ART || {};
  assert.deepEqual(art.cowork, [
    ['cowork', 'assets/town/cowork/cowork_knee.png'],
    ['cowork_desk', 'assets/town/cowork/cowork_desk.png'],
  ], 'TOWN_ART.cowork is the shell and the desk, in that order');
  assert.ok(Array.isArray(art.furniture), 'TOWN_ART.furniture is an array of [name, path] pairs');
  assert.deepEqual(art.furniture.map(([name]) => name), [...mod.FURNITURE_ART_NAMES],
    'TOWN_ART.furniture is in FURNITURE_ART_NAMES order');
  for (const [name, path] of art.furniture) {
    assert.equal(path, `assets/town/furniture/${name}.png`, `TOWN_ART.furniture path for ${name}`);
  }

  // the pure functions that pick the pictures
  assert.equal(typeof mod.coworkArtKeys, 'function', 'town-view.js exports coworkArtKeys(has)');
  assert.deepEqual(mod.coworkArtKeys(() => true),
    { shell: 'town-cowork-art-cowork', desk: 'town-cowork-art-cowork_desk' },
    'both sprites loaded: shell and desk sprites');
  assert.deepEqual(mod.coworkArtKeys((key) => key === 'town-cowork-art-cowork_desk'),
    { shell: null, desk: null },
    'no shell means no desk sprite either: today\'s cowork');
  assert.deepEqual(mod.coworkArtKeys((key) => key === 'town-cowork-art-cowork'),
    { shell: 'town-cowork-art-cowork', desk: null },
    'the shell without its desk sprite: the shell, blocks for desks');

  assert.equal(typeof mod.roomPropKey, 'function', 'town-view.js exports roomPropKey(name, has)');
  assert.equal(mod.roomPropKey('bed', () => true), 'town-furniture-art-bed',
    'roomPropKey uses the generated sprite when it loaded');
  assert.equal(mod.roomPropKey('bed', (key) => key === 'interior-prop-bed'), 'interior-prop-bed',
    'a piece whose sprite did not load keeps today\'s room picture');
  assert.equal(mod.roomPropKey('bed', () => false), null,
    'with neither picture loaded roomPropKey returns null so nothing is drawn');

  // where the shell stands: the cowork's projected box, bottom corner, above every desk
  assert.equal(typeof mod.coworkPlacement, 'function', 'town-view.js exports coworkPlacement(cowork)');
  const cowork = { x: 85, y: 52, w: 14, h: 12 };
  assert.deepEqual(mod.coworkPlacement(cowork), { x: 336, y: 1304, depth: 1095 },
    'coworkPlacement of the 14 x 12 cowork at (85, 52)');

  const layout = layoutTown(Array.from({ length: 6 }, (_, i) => ({ name: `agent-${i}` })));
  const placement = mod.coworkPlacement(layout.cowork);
  const anchor = houseAnchor(layout.cowork);
  assert.equal(placement.x, anchor.x, 'the shell starts at the left edge of the cowork box');
  assert.equal(placement.y, anchor.y, 'the shell stands on the bottom corner of the cowork box');
  assert.equal(placement.depth, project(layout.cowork.x, layout.cowork.y).y - 1,
    'the shell is behind everything inside the cowork');
  assert.ok(layout.desks.length > 0, 'the six-agent town has desks');
  for (const desk of layout.desks) {
    const deskY = footAnchor({ x: desk.tx, y: desk.ty, w: 1, h: 1 }).y;
    assert.ok(placement.depth < deskY, `the shell (depth ${placement.depth}) is behind the desk at ${desk.tx},${desk.ty} (${deskY})`);
    const seatY = footAnchor({ x: desk.seat.tx, y: desk.seat.ty, w: 1, h: 1 }).y;
    assert.ok(placement.depth < seatY, `the shell (depth ${placement.depth}) is behind the seat at ${desk.seat.tx},${desk.seat.ty} (${seatY})`);
  }

  // the drawing code asks those functions and keeps today's blocks as the fallback
  const view = src('town-view.js');
  const drawCowork = methodBody(view, 'drawCowork');
  for (const needle of ['coworkArtKeys(', 'coworkPlacement(', "furnitureTexture(scene, 'desk')"]) {
    assert.ok(drawCowork.includes(needle), `drawCowork contains ${needle}`);
  }
  const drawRooms = methodBody(view, 'drawRooms');
  for (const needle of ['roomPropKey(', 'isFloorProp(']) {
    assert.ok(drawRooms.includes(needle), `drawRooms contains ${needle}`);
  }

  // main.js loads the 31 sprites next to the tiles, props and houses
  const main = src('main.js');
  for (const needle of ['TOWN_ART.cowork', 'TOWN_ART.furniture', 'townCoworkKey(', 'townFurnitureKey(']) {
    assert.ok(main.includes(needle), `main.js preload contains ${needle}`);
  }
});

// ---------------------------------------------------------------------------------------------
// AC-2 — the 31 B2 sprites are published byte for byte and listed in index.json
// ---------------------------------------------------------------------------------------------
test('W2 AC-2: published cowork and furniture', async () => {
  const { isFloorProp } = await import('../src/interiors.js');
  const sizes = mapFurniture();
  const names = [...sizes.keys()].filter((name) => !isFloorProp(name)).sort();

  const entries = [];
  for (const [name, source, published, width, height] of COWORK_ART) {
    const sourcePath = join(repoRoot, B2_SRC, source);
    const publishedPath = join(repoRoot, TOWN_ASSETS, published);
    assert.ok(existsSync(sourcePath), `${B2_SRC}/${source} is the generated B2 sprite`);
    assert.ok(existsSync(publishedPath), `${TOWN_ASSETS}/${published} is published`);
    assert.equal(sha256(publishedPath), sha256(sourcePath),
      `${TOWN_ASSETS}/${published} is byte-identical to ${B2_SRC}/${source}`);
    assert.deepEqual(pngSize(publishedPath), { width, height },
      `${TOWN_ASSETS}/${published} is ${width} x ${height}`);
    entries.push({
      name,
      folder: 'cowork',
      file: `assets/town/${published}`,
      // the path is built from TOWN_ASSETS, never from the index entry it is checked against
      path: publishedPath,
      source: `${B2_SRC}/${source}`,
      width,
      height,
    });
  }

  for (const name of names) {
    const source = `${B2_SRC}/${name}_v1.png`;
    const published = `${TOWN_ASSETS}/furniture/${name}.png`;
    assert.ok(existsSync(join(repoRoot, source)), `${source} is the generated B2 sprite`);
    assert.ok(existsSync(join(repoRoot, published)), `${published} is published`);
    assert.equal(sha256(join(repoRoot, published)), sha256(join(repoRoot, source)),
      `${published} is byte-identical to ${source}`);

    const { w, h } = sizes.get(name);
    const width = NARROW_SPRITES[name] ?? (w + h) * 16;
    const size = pngSize(join(repoRoot, published));
    assert.equal(size.width, width,
      `${published} is ${width} px wide for its ${w} x ${h} map spot`);
    assert.ok(size.height > 0, `${published} has a height`);
    entries.push({
      name,
      folder: 'furniture',
      file: `assets/town/furniture/${name}.png`,
      // same: our own published path, never the index's `file` string
      path: join(repoRoot, published),
      source,
      width: size.width,
      height: size.height,
    });
  }

  const indexPath = join(repoRoot, TOWN_ASSETS, 'index.json');
  assert.ok(existsSync(indexPath), 'frontend/v3/assets/town/index.json is written');
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const files = Array.isArray(index.files) ? index.files : [];

  for (const folder of ['cowork', 'furniture', 'houses']) {
    const want = folder === 'houses' ? 11 : folder === 'cowork' ? 2 : 29;
    const got = files.filter((f) => f.folder === folder);
    assert.equal(got.length, want, `index.json lists ${want} ${folder} entries, got ${got.length}`);
  }

  for (const entry of entries) {
    const listed = files.find((f) => f.folder === entry.folder && f.name === entry.name);
    assert.ok(listed, `index.json lists ${entry.folder}/${entry.name}`);
    assert.equal(listed.kind, entry.folder, `index.json kind for ${entry.folder}/${entry.name}`);
    assert.equal(listed.file, entry.file, `index.json file for ${entry.folder}/${entry.name}`);
    assert.equal(listed.source, entry.source, `index.json source for ${entry.folder}/${entry.name}`);
    assert.equal(listed.sha256, sha256(entry.path),
      `index.json sha256 for ${entry.folder}/${entry.name}`);
    assert.equal(listed.width, entry.width, `index.json width for ${entry.folder}/${entry.name}`);
    assert.equal(listed.height, entry.height, `index.json height for ${entry.folder}/${entry.name}`);
    assert.equal(listed.bytes, statSync(entry.path).size,
      `index.json bytes for ${entry.folder}/${entry.name}`);
  }

  // the raw generator output and the seven town props stay out of the served tree
  const served = walk(join(repoRoot, TOWN_ASSETS));
  const raw = served.filter((path) => path.endsWith('.raw.png'));
  assert.deepEqual(raw, [], 'no file under frontend/v3/assets/town/ ends in .raw.png');

  // the publisher agrees with what is on disk
  let out;
  try {
    out = execFileSync(PYTHON, ['scripts/v3/publish_town_art.py', '--check'],
      { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    const said = `${err.stdout || ''}${err.stderr || ''}`.trim();
    assert.fail(`${PYTHON} scripts/v3/publish_town_art.py --check exited ${err.status}`
      + (said ? `:\n${said}` : ''));
  }
  assert.ok(out.includes('OK:'), `publish_town_art.py --check says OK, said: ${out.trim()}`);
});

// ---------------------------------------------------------------------------------------------
// AC-4 — nothing else broke: the blocks, the window spot, the room floor, the houses and the
// four shared spots of the cowork stay as they are
// ---------------------------------------------------------------------------------------------
// The base the order branched from. The AC-4 check exports W2_BASE_REF=origin/master; a plain
// `node --test` run (scripts/check.sh, a fresh CI checkout without the remote ref) tries the
// usual names instead. The ref that was read is printed on the test's own stdout, so the check
// can prove the comparison ran against a real base and not against the file itself.
const BASE_REFS = process.env.W2_BASE_REF ? [process.env.W2_BASE_REF] : ['origin/master', 'master', 'HEAD'];
const TOWN_VIEW = 'frontend/v3/src/town-view.js';

function baseSource(rel) {
  const tried = [];
  for (const ref of BASE_REFS) {
    try {
      const text = execFileSync('git', ['show', `${ref}:${rel}`],
        { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      return { ref, text };
    } catch {
      tried.push(ref);
    }
  }
  assert.fail(`cannot read ${rel} from ${tried.join(', ')}`);
}

test('W2 AC-4: houses, blocks and spots unchanged', () => {
  const now = src('town-view.js');
  const base = baseSource(TOWN_VIEW);
  // the AC-4 command greps this line: it names the ref the comparison really read
  console.log(`W2 AC-4 base compared: ${base.ref}`);

  // The room canvas is `house-interiors`' business now (GUL-3094), so roomTexture is not pinned.
  const pieces = [
    ['function houseTexture', (text) => functionBody(text, 'houseTexture')],
    ['function furnitureTexture', (text) => functionBody(text, 'furnitureTexture')],
    ['const windowSpot', (text) => constBody(text, 'windowSpot')],
    ['drawHouses()', (text) => methodBody(text, 'drawHouses')],
  ];
  for (const [label, extract] of pieces) {
    const mine = extract(now);
    assert.ok(mine.length > 80, `${label} is ${mine.length} characters, expected more than 80`);
    assert.equal(mine, extract(base.text), `${label} is unchanged against ${base.ref}`);
  }

  // the four shared spots of the cowork keep their pictures and moved to the right side in GUL-2986
  const drawCowork = methodBody(now, 'drawCowork');
  for (const spot of ["['coffee', { tx: 12, ty: 1 }, 2]", "['rack', { tx: 12, ty: 4 }, 2]",
    "['bay', { tx: 12, ty: 7 }, 2]", "['books', { tx: 12, ty: 10 }, 2]"]) {
    assert.ok(drawCowork.includes(spot), `drawCowork still contains the shared spot ${spot}`);
  }

  // and the shell, the desks and the room furniture are the one drawing change this order
  // makes: the spots above stay put while the sprites around them arrive
  assert.ok(drawCowork.includes('coworkArtKeys('),
    'drawCowork draws the shell and the desks from the B2 sprites');
  assert.ok(drawCowork.includes('coworkPlacement('),
    'drawCowork places the shell with coworkPlacement');
  assert.ok(methodBody(now, 'drawRooms').includes('roomPropKey('),
    'drawRooms draws the room furniture from its B2 sprite through roomPropKey');
  const coworkEntries = (now.match(/assets\/town\/cowork\//g) || []).length;
  const furnitureEntries = (now.match(/assets\/town\/furniture\//g) || []).length;
  assert.ok(coworkEntries >= 2, `TOWN_ART.cowork has 2 sprite paths, found ${coworkEntries}`);
  assert.ok(furnitureEntries >= 1, `TOWN_ART.furniture builds its sprite paths, found ${furnitureEntries}`);
});
