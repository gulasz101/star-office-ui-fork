/**
 * particle-loops.test.mjs — red-stage contract tests for the steam and bubbles of
 * frontend/v3/src/town-view.js (GUL-3050, redo of GUL-3037).
 *
 * The API this file expects from ../src/town-view.js:
 *
 *   PARTICLE_LOOPS         the ambient loops drawn as particles instead of picture frames,
 *                          keyed by loop name; each loop has a Phaser particle `config`
 *   PARTICLE_LOOP_TEXTURE  the key of the one 2 x 2 px white particle texture ('loop-particle')
 *   particleOrigin(name, anchor, propHeight)
 *                          { x, y } px where that loop's emitter stands, given the piece's
 *                          foot anchor and the height of the piece's own picture; null for a
 *                          loop that is drawn as picture frames.
 *
 * Every test name starts with its AC id, so the factory checks select it with
 * --test-name-pattern="^PL AC-n:". No Phaser, no DOM, no assets, no $HOME and no absolute
 * paths: the source is found relative to this file, so the suite gives the same answer on the
 * M1 Air and in CI.
 */
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PARTICLE_LOOPS, PARTICLE_LOOP_TEXTURE, particleOrigin } from '../src/town-view.js';

const STEAM = 'steam_pot';
const BUBBLES = 'cauldron_bubbles';
const LOOPS = [BUBBLES, STEAM];
// A foot anchor in px, as footAnchor() gives it, and a 48 px tall piece picture.
const ANCHOR = { x: 100, y: 200 };
const PROP_HEIGHT = 48;

const townViewSource = () => readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');

/** The text of syncLoops(resident) { ... }, up to the next method, updateShade(. */
function syncLoopsBody() {
  const src = townViewSource();
  const start = src.indexOf('syncLoops(resident) {');
  assert.ok(start >= 0, 'town-view.js still defines syncLoops(resident)');
  const end = src.indexOf('\n  updateShade(', start);
  assert.ok(end > start, 'syncLoops(resident) is followed by updateShade(');
  return src.slice(start, end);
}

test('PL AC-1: steam and bubbles are particle loops that rise and fade', () => {
  assert.deepEqual(
    Object.keys(PARTICLE_LOOPS).sort(),
    LOOPS,
    'the steam pot and the cauldron are the only particle loops',
  );
  assert.equal(
    PARTICLE_LOOP_TEXTURE,
    'loop-particle',
    "town-view.js exports PARTICLE_LOOP_TEXTURE = 'loop-particle', the one 2 x 2 px particle",
  );

  for (const name of LOOPS) {
    const { config } = PARTICLE_LOOPS[name];
    assert.ok(config, `${name} carries a Phaser particle config`);
    assert.ok(
      Number.isFinite(config.lifespan) && config.lifespan > 0,
      `${name} lives long enough to rise, got lifespan ${config.lifespan}`,
    );
    assert.ok(
      Number.isFinite(config.frequency) && config.frequency > 0,
      `${name} keeps emitting particles, got frequency ${config.frequency}`,
    );
    assert.ok(
      config.speedY && config.speedY.max < 0,
      `${name} rises: speedY.max is up the screen, got ${config.speedY && config.speedY.max}`,
    );
    assert.ok(
      config.alpha && config.alpha.end === 0,
      `${name} fades out: alpha.end is 0, got ${config.alpha && config.alpha.end}`,
    );
    for (const key of ['scale', 'scaleX', 'scaleY']) {
      assert.ok(
        !(key in config),
        `${name} never scales: its config has no ${key} key`,
      );
    }
  }
});

test('PL AC-2: the emitters sit on the still pieces and syncLoops draws them', () => {
  assert.deepEqual(
    particleOrigin(STEAM, ANCHOR, PROP_HEIGHT),
    { x: 105, y: 159 },
    "particleOrigin('steam_pot', { x: 100, y: 200 }, 48) is the stove's chimney",
  );
  assert.deepEqual(
    particleOrigin(BUBBLES, ANCHOR, PROP_HEIGHT),
    { x: 100, y: 171 },
    "particleOrigin('cauldron_bubbles', { x: 100, y: 200 }, 48) is the cauldron's surface",
  );
  assert.equal(
    particleOrigin('tv_flicker', ANCHOR, PROP_HEIGHT),
    null,
    'a picture loop such as the tv gets no emitter',
  );

  const body = syncLoopsBody();
  assert.match(body, /PARTICLE_LOOPS\[name\]/, 'syncLoops knows about particle loops');
  assert.match(body, /scene\.add\.particles\(/, 'syncLoops draws a particle loop as an emitter');
  assert.match(
    body,
    /generateTexture\(PARTICLE_LOOP_TEXTURE/,
    'syncLoops builds the one 2 x 2 px particle texture when it is missing',
  );
  assert.match(
    body,
    /particleOrigin\(name/,
    'syncLoops puts the emitter at particleOrigin(name, anchor, propHeight)',
  );

  const particle = body.indexOf('PARTICLE_LOOPS[name]');
  const frames = body.indexOf('loopFrameKeys(name');
  assert.ok(particle >= 0, 'syncLoops looks the loop up in PARTICLE_LOOPS');
  assert.ok(frames >= 0, 'syncLoops still finds the picture frames of the frame loops');
  assert.ok(
    particle < frames,
    "syncLoops draws a particle loop as an emitter before it looks for that loop's picture frames",
  );
});
