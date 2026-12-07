// GUL-2953 red stage: name labels stay 12 screen px tall at every zoom and never sit on top of
// each other. This file IS the contract for the green stage — the names below come from the work
// order's acceptance criteria, not from the current shape of town-view.js:
//
//   ../src/town-view.js : NAMEPLATE_SCREEN_PX = 12
//                          the screen height of every name label, at every zoom. The resident
//                          nameplate text is created with `fontSize: `${NAMEPLATE_SCREEN_PX}px``
//                          (no zoom baked into the font) and each frame it is scaled by
//                          1 / camera zoom, so the camera's zoom cancels and the label is 12 px
//                          tall on screen at 0.5, 1, 2, 3, ... — the whole framing ladder.
//                          labelsShown(labels) -> boolean[]      (pure data, no Phaser)
//                          `labels` are screen-px label boxes `{ x, y, w, h }` in JOIN ORDER;
//                          the result has one flag per input box, index-aligned, true = draw.
//                          A label is shown when its box does not overlap a box already shown;
//                          a hidden label does not block later ones. Boxes that merely touch
//                          (share an edge) do not overlap.
//                          Town.prototype.updateLabels() applies it every frame: the town's
//                          scene 'update' event calls it, it walks this.offices.values() (the
//                          join order, insertion order of the Map), asks labelsShown which
//                          labels stay, sets each nameplate's visible flag from the answer and
//                          its scale to 1 / camera zoom; placeLabel keeps the label under the
//                          character's feet.
//
// Pure data only: no Phaser, no browser, no path outside the repo, nothing host-specific, so the
// checks answer the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SOURCE = readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');

// The body of class method `  <name>(...) { ... }` up to the closing `  }` line (the helper
// house-sprites.test.mjs and desk-chair.test.mjs use).
function methodBody(text, name) {
  const head = new RegExp(`\\n  ${name}\\([^)]*\\) \\{`);
  const match = head.exec(text);
  assert.ok(match, `town-view.js defines the ${name}() method`);
  const end = text.indexOf('\n  }\n', match.index);
  assert.ok(end >= 0, `the ${name}() method ends with a closing brace at method indentation`);
  return text.slice(match.index + 1, end + 4);
}

// The label code that runs every frame: updateLabels, placeLabel, and any Town method they call
// (the green stage may put the scale or the visible flag in a small helper).
function labelRegion(text) {
  const seen = new Set();
  const parts = [];
  const queue = ['updateLabels', 'placeLabel'];
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const head = new RegExp(`\\n  ${name}\\([^)]*\\) \\{`);
    if (!head.test(text)) continue;
    const body = methodBody(text, name);
    parts.push(body);
    for (const call of body.matchAll(/this\.([A-Za-z0-9_]+)\s*\(/g)) {
      if (!seen.has(call[1])) queue.push(call[1]);
    }
  }
  return parts.join('\n');
}

// a name label box in screen px, 12 px tall like the label itself
const box = (x, y, w = 100) => ({ x, y, w, h: 12 });
const ids = (n) => Array.from({ length: n }, (_, i) => `agent-${i}`);

async function labels() {
  const mod = await import('../src/town-view.js');
  assert.equal(typeof mod.labelsShown, 'function',
    'town-view.js exports labelsShown(labels) -> boolean[]');
  return mod.labelsShown;
}

// ---------------------------------------------------------------------------------------------
// AC-1 — 12 screen px tall at every zoom
// ---------------------------------------------------------------------------------------------
test('LBL AC-1: every name label is drawn at NAMEPLATE_SCREEN_PX = 12 and scaled by 1 / zoom every frame', async () => {
  const townView = await import('../src/town-view.js');
  const px = townView.NAMEPLATE_SCREEN_PX;
  assert.equal(typeof px, 'number', 'town-view.js exports NAMEPLATE_SCREEN_PX as a number');
  assert.equal(px, 12, `NAMEPLATE_SCREEN_PX is 12 screen px, got ${px}`);

  // the text is created at that size, so no overview zoom is baked into the font
  assert.match(SOURCE, /fontSize:[^,\n]*NAMEPLATE_SCREEN_PX/,
    'the resident nameplate fontSize is built from NAMEPLATE_SCREEN_PX, not a bare world-px size');

  // ... and the per-frame label code scales each nameplate by 1 / camera zoom, so the camera's
  // zoom cancels out and the 12 px label stays 12 screen px at every zoom of the ladder
  const perFrame = labelRegion(SOURCE);
  assert.ok(perFrame.length > 0, 'town-view.js has updateLabels()/placeLabel() label code');
  assert.match(perFrame, /setScale\s*\(/,
    'the per-frame label code sets the nameplate scale every frame');
  assert.match(perFrame, /1\s*\/[^;\n]*\bzoom\b/,
    'the nameplate scale is 1 / camera zoom, so the label is 12 screen px at every zoom');
  assert.match(perFrame, /nameplate/,
    'the scale is applied to the resident nameplate text, not to some other object');

  // the arithmetic the code has to make true: drawn at 12 / zoom world px, the camera's zoom
  // multiplies it back to 12 screen px on every rung of the framing ladder
  for (const zoom of [0.5, 1, 2, 3]) {
    const worldPx = px / zoom;
    assert.ok(Math.abs(worldPx * zoom - 12) < 1e-9,
      `at zoom ${zoom} the label draws ${worldPx} world px and is ${worldPx * zoom} screen px, want 12`);
  }
});

// ---------------------------------------------------------------------------------------------
// AC-2 — overlapping name labels: keep the first joined agent's, hide the rest
// ---------------------------------------------------------------------------------------------
test('LBL AC-2: labelsShown hides a label whose box overlaps a label already shown, in join order, and updateLabels applies it every frame', async () => {
  const labelsShown = await labels();

  const same = (got, want, what) => assert.deepEqual(got, want, `${what}: got ${JSON.stringify(got)}`);

  // nothing overlaps: every agent's name is drawn
  same(labelsShown([box(0, 0), box(120, 0), box(0, 40)]), [true, true, true], 'apart labels all show');

  // an empty town has nothing to hide
  same(labelsShown([]), [], 'no labels, no flags');

  // two labels on top of each other: the one that joined first is shown, the later one hidden
  const pair = [box(0, 0), box(50, 0)];
  same(labelsShown(pair), [true, false], 'join order: the first label wins');
  same(labelsShown([pair[1], pair[0]]), [true, false], 'join order: the second input is the first join');

  // a contained label is hidden by the label it sits in
  same(labelsShown([box(0, 0, 200), box(10, 2, 50)]), [true, false], 'a label inside another is hidden');

  // a hidden label does not block a later one: B overlaps A, C overlaps B but not A
  same(labelsShown([box(0, 0), box(50, 0), box(120, 0)]), [true, false, true],
    'only labels already shown hide a later label');

  // touching boxes (a shared edge) do not overlap: both names stay readable side by side
  same(labelsShown([box(0, 0), box(100, 0)]), [true, true], 'labels sharing a vertical edge both show');
  same(labelsShown([box(0, 0), box(0, 12)]), [true, true], 'labels sharing a horizontal edge both show');

  // one flag per input box, index-aligned, and the input boxes are left alone
  const many = ids(6).map((_, i) => box(i * 30, 0));
  const input = many.map((b) => ({ ...b }));
  const flags = labelsShown(many);
  assert.ok(Array.isArray(flags), 'labelsShown returns an array');
  assert.equal(flags.length, many.length, 'one flag per label, in join order');
  assert.ok(flags.every((f) => typeof f === 'boolean'), 'every flag is a boolean');
  assert.deepEqual(many, input, 'labelsShown does not mutate the label boxes it is given');

  // the town applies that answer every frame, in join order
  const perFrame = labelRegion(SOURCE);
  assert.match(perFrame, /labelsShown\s*\(/,
    'Town.prototype.updateLabels() asks labelsShown which labels stay visible, every frame');
  assert.match(perFrame, /offices\.values\(\)/,
    'updateLabels walks this.offices.values(): the agents in join order');
  assert.match(perFrame, /nameplate/, 'the flags are applied to the resident nameplates');
  assert.match(perFrame, /setVisible\s*\(|\.visible\s*=/,
    'updateLabels hides the labels labelsShown says overlap an earlier one');
  assert.match(SOURCE, /events\.on\('update'[\s\S]{0,300}?updateLabels\(\)/,
    "the town's scene 'update' event calls updateLabels() every frame");
});
