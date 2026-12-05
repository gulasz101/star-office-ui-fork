// GUL-2759 red stage (W1): the house sprites on screen, the house front fades.
// This file IS the contract for the green stage — the names and rulings below come from the
// work order's spec document:
//
//   ../src/town-view.js : townHouseKey(kind) -> `town-house-art-<kind>`
//                         TOWN_ART.houses = HOUSE_KINDS.map((kind) => [kind, `assets/town/houses/${kind}.png`])
//                         houseArtKey(kind, has) -> the kind's key, else the cottage key, else null
//                         drawHouses uses houseArtKey(...) and falls back to houseTexture(scene, plot.kind)
//   ../src/main.js      : preload loads TOWN_ART.houses under townHouseKey(kind)
//   ../../scripts/v3/publish_town_art.py : publishes assets/generated/town/batches/b1/<kind>_v1.png
//                         byte for byte to frontend/v3/assets/town/houses/<kind>.png and lists it
//                         in frontend/v3/assets/town/index.json; --check verifies it
//   town-view.js        : houseTexture and windowSpot do not change in this order
//
// Pure data only: no Phaser, no browser, no network, nothing host-specific. Paths are built from
// this file's own URL, so the checks run the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const src = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

const HOUSE_SRC = 'assets/generated/town/batches/b1';
const HOUSE_DST = 'frontend/v3/assets/town/houses';

// GUL-2831: run the project's own Python. A `uv sync` checkout has .venv/bin/python; CI and
// the docker image have neither uv nor a venv, so fall back to the system python3. The
// publisher is stdlib-only, so either interpreter works.
const VENV_PYTHON = join(repoRoot, '.venv/bin/python');
const PYTHON = existsSync(VENV_PYTHON) ? VENV_PYTHON : 'python3';

// the body of a top-level `function <name>(...) { ... }`, up to the closing brace in column 0
function functionBody(text, name) {
  const start = text.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `town-view.js defines function ${name}(...)`);
  const end = text.indexOf('\n}\n', start);
  assert.ok(end >= 0, `function ${name}(...) ends with a closing brace in column 0`);
  return text.slice(start, end + 3);
}

// the body of a class method `  <name>(...) { ... }`, up to the closing `  }` line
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

// ---------------------------------------------------------------------------------------------
// AC-1 — each house is drawn from its kind's sprite key, cottage fallback, block when art is off
// ---------------------------------------------------------------------------------------------
test('W1 AC-1: house sprite keys', async () => {
  const { HOUSE_KINDS } = await import('../src/town.js');

  let mod;
  try {
    mod = await import('../src/town-view.js');
  } catch (err) {
    assert.fail(`importing frontend/v3/src/town-view.js in Node threw: ${err.message}`);
  }

  // one key per house sprite, by kind
  assert.equal(typeof mod.townHouseKey, 'function', 'town-view.js exports townHouseKey(kind)');
  assert.equal(mod.townHouseKey('manor'), 'town-house-art-manor', "townHouseKey('manor')");
  assert.equal(mod.townHouseKey('cottage'), 'town-house-art-cottage', "townHouseKey('cottage')");

  // and one asset path per kind, in HOUSE_KINDS order
  const houses = mod.TOWN_ART && mod.TOWN_ART.houses;
  assert.ok(Array.isArray(houses), 'TOWN_ART.houses is an array of [kind, path] pairs');
  assert.equal(houses.length, 11, `TOWN_ART.houses has 11 entries, got ${houses.length}`);
  assert.deepEqual(houses.map(([kind]) => kind), HOUSE_KINDS,
    'TOWN_ART.houses is in HOUSE_KINDS order');
  for (const [kind, path] of houses) {
    assert.equal(path, `assets/town/houses/${kind}.png`, `TOWN_ART.houses path for ${kind}`);
  }

  // the pure function that picks the picture: own sprite, else cottage, else the block
  assert.equal(typeof mod.houseArtKey, 'function', 'town-view.js exports houseArtKey(kind, has)');
  assert.equal(mod.houseArtKey('manor', () => true), 'town-house-art-manor',
    "houseArtKey('manor', has) uses the manor sprite when it loaded");
  assert.equal(mod.houseArtKey('manor', (key) => key === 'town-house-art-cottage'), 'town-house-art-cottage',
    'a manor whose sprite did not load falls back to the cottage sprite');
  assert.equal(mod.houseArtKey('manor', () => false), null,
    'when no house sprite loaded the block is drawn: houseArtKey returns null');

  // the drawing code asks that function and keeps the block as the last resort
  const drawHouses = methodBody(src('town-view.js'), 'drawHouses');
  assert.ok(drawHouses.includes('houseArtKey('),
    'drawHouses picks the house picture with houseArtKey(...)');
  assert.ok(drawHouses.includes('houseTexture('),
    'drawHouses falls back to the plain block with houseTexture(...)');

  // main.js loads the 11 house sprites next to the tiles and props
  const main = src('main.js');
  assert.ok(main.includes('TOWN_ART.houses'), 'main.js preload walks TOWN_ART.houses');
  assert.ok(main.includes('townHouseKey('), 'main.js loads them under townHouseKey(kind)');
});

// ---------------------------------------------------------------------------------------------
// AC-2 — the 11 B1 sprites are published byte for byte and listed in index.json
// ---------------------------------------------------------------------------------------------
test('W1 AC-2: published house sprites', async () => {
  const { HOUSE_KINDS } = await import('../src/town.js');

  for (const kind of HOUSE_KINDS) {
    const source = join(repoRoot, HOUSE_SRC, `${kind}_v1.png`);
    const published = join(repoRoot, HOUSE_DST, `${kind}.png`);
    assert.ok(existsSync(source), `${HOUSE_SRC}/${kind}_v1.png is the generated B1 sprite`);
    assert.ok(existsSync(published), `${HOUSE_DST}/${kind}.png is published`);
    assert.equal(sha256(published), sha256(source),
      `${HOUSE_DST}/${kind}.png is byte-identical to ${HOUSE_SRC}/${kind}_v1.png`);

    const png = readFileSync(published);
    assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG',
      `${HOUSE_DST}/${kind}.png is a PNG`);
    assert.equal(png.readUInt32BE(16), 288, `${kind}.png is 288 px wide`);
    assert.equal(png.readUInt32BE(20), 288, `${kind}.png is 288 px tall`);
  }

  const indexPath = join(repoRoot, 'frontend/v3/assets/town/index.json');
  assert.ok(existsSync(indexPath), 'frontend/v3/assets/town/index.json is written');
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const entries = (index.files || []).filter((f) => f.folder === 'houses');
  assert.equal(entries.length, 11, `index.json lists 11 houses entries, got ${entries.length}`);
  assert.deepEqual(entries.map((f) => f.name).sort(), [...HOUSE_KINDS].sort(),
    'index.json lists one entry per house kind');

  for (const entry of entries) {
    const kind = entry.name;
    assert.equal(entry.file, `assets/town/houses/${kind}.png`, `index.json file for ${kind}`);
    assert.equal(entry.source, `${HOUSE_SRC}/${kind}_v1.png`, `index.json source for ${kind}`);
    assert.equal(entry.sha256, sha256(join(repoRoot, HOUSE_DST, `${kind}.png`)),
      `index.json sha256 for ${kind}`);
  }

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
// AC-4 — nothing else broke: the block and the window spot are untouched
// ---------------------------------------------------------------------------------------------
// `origin/master` is the base the factory branches from; a shallow CI checkout has no such
// remote ref, so fall back to HEAD (the PR's own commit there) — the protected-path list and
// scripts/check.sh in the AC command guard the rest.
const BASE_REFS = ['origin/master', 'master', 'HEAD'];
const TOWN_VIEW = 'frontend/v3/src/town-view.js';

function baseSource(rel) {
  for (const ref of BASE_REFS) {
    try {
      return { ref, text: execFileSync('git', ['show', `${ref}:${rel}`],
        { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
    } catch { /* try the next ref */ }
  }
  assert.fail(`cannot read ${rel} from any base ref (${BASE_REFS.join(', ')})`);
}

test('W1 AC-4: block and window unchanged', () => {
  const now = src('town-view.js');
  const base = baseSource(TOWN_VIEW);

  const block = functionBody(now, 'houseTexture');
  assert.ok(block.length > 200, `houseTexture is ${block.length} characters, expected more than 200`);
  assert.equal(block, functionBody(base.text, 'houseTexture'),
    `houseTexture is unchanged against ${base.ref}`);

  const spot = constBody(now, 'windowSpot');
  assert.ok(spot.length > 80, `windowSpot is ${spot.length} characters, expected more than 80`);
  assert.equal(spot, constBody(base.text, 'windowSpot'),
    `windowSpot is unchanged against ${base.ref}`);
});
