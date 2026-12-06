// GUL-2885 red stage: no black boxes on the cowork walls. The desk block and the four shared
// cowork spots (coffee, rack, bay, books) are painted by furnitureTexture() from the FURNITURE
// table. On master those colours are CSS strings ('#7a5230'), and Phaser 4's
// Graphics.fillStyle() wants an integer RGB value — a string fills black, so the cowork wall
// is a row of black boxes.
//
//   ../src/town-view.js : FURNITURE — five kinds (desk, coffee, rack, bay, books), each holding
//                         integer colours: base, top, detail (in that order after the shadow)
//                         furnitureTexture(scene, kind) — the shadow, base, top and detail
//                         blocks, every fillStyle() colour an integer
//                         drawCowork() still paints desk and the four spots with it
//
// A fake Phaser scene records what furnitureTexture paints, and the FURNITURE table is read
// from the source as plain data. No browser, no assets, nothing host-specific, so this file
// answers the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { Town } from '../src/town-view.js';
import { layoutTown } from '../src/town.js';

const SOURCE = readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');
// the desk block plus the four shared spots drawCowork() places, in the order it draws them
const SPOTS = ['desk', 'coffee', 'rack', 'bay', 'books'];

// ---------------------------------------------------------------------------------------
// a Phaser stand-in: just the graphics and image calls drawCowork() makes
// ---------------------------------------------------------------------------------------

function makeGraphics(made) {
  const g = { colours: [] };
  g.fillStyle = (colour, alpha = 1) => {
    g.colours.push({ colour, alpha });
    return g;
  };
  for (const name of [
    'fillRect', 'lineStyle', 'lineBetween', 'fillTriangle', 'fillRoundedRect',
    'strokeRoundedRect', 'clear', 'setPosition', 'setDepth', 'setAlpha', 'setVisible',
  ]) g[name] = () => g;
  g.generateTexture = (key, w, h) => {
    made.set(key, { key, w, h, colours: g.colours.slice() });
    return g;
  };
  g.destroy = () => {};
  return g;
}

function makeImage(x, y, key) {
  const img = {
    x, y, key, origin: null, depth: 0,
    setOrigin(ox, oy) { img.origin = [ox, oy]; return img; },
    setDepth(d) { img.depth = d; return img; },
  };
  return img;
}

/**
 * Run drawCowork() on a bare Town `this` with every texture missing, so the cowork falls back
 * to furnitureTexture() and we see exactly what it paints. Returns the textures it generated
 * (by key) and the images it placed.
 */
function drawCowork() {
  const made = new Map();
  const added = [];
  const scene = {
    textures: { exists: () => false, get: () => ({ add() {} }) },
    make: { graphics: () => makeGraphics(made) },
    add: {
      image: (x, y, key) => {
        const img = makeImage(x, y, key);
        added.push(img);
        return img;
      },
    },
  };
  const ctx = {
    scene,
    layout: layoutTown([{ name: 'red-stage', room: null }]),
    shell: [],
  };
  assert.equal(typeof Town.prototype.drawCowork, 'function', 'Town.prototype.drawCowork is a method');
  Town.prototype.drawCowork.call(ctx);
  return { made, added };
}

/** The FURNITURE table of town-view.js, evaluated as the plain data it is. */
function furnitureTable() {
  const start = SOURCE.indexOf('const FURNITURE = {');
  assert.ok(start >= 0, 'town-view.js defines the FURNITURE table');
  const open = SOURCE.indexOf('{', start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < SOURCE.length; i++) {
    if (SOURCE[i] === '{') depth++;
    else if (SOURCE[i] === '}') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  assert.ok(end > open, 'the FURNITURE table closes');
  const text = SOURCE.slice(open, end);
  let table;
  try {
    table = new Function(`return (${text});`)();
  } catch (err) {
    assert.fail(`the FURNITURE table is plain data (it evaluates): ${err.message}`);
  }
  assert.ok(table && typeof table === 'object', 'the FURNITURE table is an object');
  return table;
}

// ---------------------------------------------------------------------------------------

test('BB AC-1: furnitureTexture paints the desk and the four cowork spots in their own colours', () => {
  const { made, added } = drawCowork();

  for (const kind of SPOTS) {
    const key = `town-furniture-${kind}`;
    const tex = made.get(key);
    assert.ok(tex, `${key} is painted by furnitureTexture`);
    assert.ok(tex.w > 0 && tex.h > 0, `${key} is a real texture (${tex.w}x${tex.h})`);
    assert.ok(added.some((img) => img.key === key), `${key} is placed in the cowork`);

    const colours = tex.colours.map((c) => c.colour);
    assert.ok(
      colours.length >= 4,
      `${key} paints a shadow, base, top and detail block (4 fills), got ${colours.length}`,
    );
    for (const colour of colours) {
      assert.ok(
        Number.isInteger(colour),
        `${key} fills with a number, got ${JSON.stringify(colour)} — a CSS string fills black`,
      );
    }

    // the first fill is the shadow (allowed to be black at low alpha); the three visible blocks
    // are the kind's own base, top and detail, none of them black and none equal to each other
    const [shadow, base, top, detail] = colours;
    assert.ok(shadow <= 0xffffff, `${key}'s shadow is an RGB value`);
    for (const [label, colour] of [['base', base], ['top', top], ['detail', detail]]) {
      assert.notEqual(colour & 0xffffff, 0x000000, `${key}'s ${label} is not black (${colour})`);
    }
    assert.equal(
      new Set([base, top, detail]).size, 3,
      `${key}'s base, top and detail are three distinct colours (${base}, ${top}, ${detail})`,
    );
  }

  const bases = SPOTS.map((kind) => `town-furniture-${kind}`)
    .map((key) => made.get(key).colours[1].colour);
  assert.equal(new Set(bases).size, SPOTS.length,
    `each of the five kinds has its own base colour, got ${bases.map((b) => '0x' + b.toString(16)).join(', ')}`);
});

test('BB AC-2: FURNITURE holds integer colours and no fillStyle call gets a CSS string', () => {
  const table = furnitureTable();
  assert.deepEqual(
    Object.keys(table).sort(), [...SPOTS].sort(),
    'FURNITURE holds exactly the five kinds desk, coffee, rack, bay and books',
  );
  for (const [kind, colours] of Object.entries(table)) {
    assert.ok(Array.isArray(colours), `FURNITURE.${kind} is an array of colours`);
    assert.ok(
      colours.length >= 3,
      `FURNITURE.${kind} holds base, top and detail, got ${colours.length}`,
    );
    for (const colour of colours) {
      assert.equal(
        typeof colour, 'number',
        `FURNITURE.${kind} holds a number, got ${JSON.stringify(colour)}`,
      );
      assert.ok(
        Number.isInteger(colour) && colour >= 0 && colour <= 0xffffff,
        `FURNITURE.${kind} holds the integer RGB colour ${colour}`,
      );
    }
  }

  // fillStyle(value) — a quoted CSS string anywhere in town-view.js is the black-box bug
  const calls = [...SOURCE.matchAll(/fillStyle\s*\(([^)]*)\)/g)];
  assert.ok(calls.length > 0, 'town-view.js calls fillStyle at least once');
  for (const call of calls) {
    const first = call[1].split(',')[0].trim();
    assert.ok(
      !/^['"`]/.test(first),
      `fillStyle(${call[1]}) passes the CSS string ${first} — Phaser 4 fills black`,
    );
  }

  // and the painting that actually runs: every fillStyle colour is a number at run time
  const { made } = drawCowork();
  for (const kind of Object.keys(table)) {
    const key = `town-furniture-${kind}`;
    const tex = made.get(key);
    assert.ok(tex, `${key} is painted`);
    for (const { colour } of tex.colours) {
      assert.equal(
        typeof colour, 'number',
        `${key} fillStyle gets ${JSON.stringify(colour)}, a CSS string fills black`,
      );
    }
  }
});
