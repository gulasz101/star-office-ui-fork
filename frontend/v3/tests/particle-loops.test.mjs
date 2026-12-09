// GUL-3037 red stage (redo of GUL-3018): the steam over the stove and the bubbles over the
// cauldron are particles rising out of the still furniture picture, not three pictures of the
// prop taken at different moments. This file IS the contract for the green stage: the exports
// and the rulings below come from the work order's spec document and its acceptance criteria.
//
//   ../src/town-view.js : PARTICLE_LOOPS — the ambient loops drawn as particles instead of
//                         picture frames, keyed by loop name:
//                           px     the particle's size in px (2)
//                           rise   how far up a particle travels before it fades, in px (> 0)
//                           fade   the particle's alpha at birth and at death ([1, 0])
//                           scale  the particle's fixed scale (1: a particle never grows or
//                                  shrinks on the way up)
//                         PARTICLE_LOOP_TEXTURE — the key of the one 2 x 2 px white particle
//                         texture the scene draws once and tints per loop ('loop-particle')
//                         particleOrigin(name, anchor, propHeight) — { x, y } px where that
//                         loop's emitter stands, given the prop's foot anchor { x, y } and the
//                         height in px of the prop's own picture; null for a loop that is drawn
//                         as picture frames, and null when there is no anchor or no height
//                         syncLoops(resident) — draws a particle loop as an emitter BEFORE it
//                         goes looking for that loop's picture frames, and keeps its `resident`
//                         argument (GUL-2952's still-loops.test.mjs reads it)
//
// particleOrigin measures the emitter from the prop picture's TOP, which is why it is handed the
// picture's height: its y is `anchor.y - propHeight + inset`, where `inset` is how far below the
// picture's top the particles are born. Both insets are read off the art the loop sits on:
// props/stove.png is 32 x 64 with the chimney mouth 22 px below its top, so a stove of height 64
// puts the steam 64 - 22 = 42 px above its foot anchor; props/cauldron.png is 32 x 44 with the
// brew surface 10 px below its top, so a cauldron of height 44 puts the bubbles 44 - 10 = 34 px
// above its foot anchor. The chimney mouth is the higher of the two, which is the point: each
// emitter stands on its own prop, not on the floor. syncLoops gets the height from the prop's
// loaded picture, `interior-prop-<prop name>` (town-view.js's own `interior-prop-${prop.name}`).
//
// Every test name starts with its AC id, so the factory checks select it with
// --test-name-pattern="^PL AC-n:". The module is imported as a namespace, so a red run fails the
// tests below on their own assertions instead of dying at import time. Pure data plus the source
// text: no Phaser, no DOM, no assets, no $HOME and no absolute paths, so the suite answers the
// same on the M1 Air and in CI.
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as townView from '../src/town-view.js';

const STEAM = 'steam_pot';
const BUBBLES = 'cauldron_bubbles';
// A foot anchor in px, as footAnchor() gives it: the bottom middle of the prop's tile.
const ANCHOR = { x: 320, y: 480 };
// The picture heights of the two props, from assets/town/interior/index.json's set 1 art.
const STOVE_H = 64;
const CAULDRON_H = 44;

const townViewSource = () => readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');

/** The body of the class method `  <name>(...) { ... }`, up to its closing `  }` line. */
function methodBody(text, name) {
  const start = text.indexOf(`\n  ${name}(`);
  assert.ok(start >= 0, `town-view.js defines the ${name}() method`);
  const signature = text.slice(start + 1, text.indexOf('\n', start + 1)).trim();
  const end = text.indexOf('\n  }\n', start);
  assert.ok(end >= 0, `the ${name}() method ends with a closing brace at method indentation`);
  return { signature, body: text.slice(start + 1, end + 4) };
}

test('PL AC-1: steam and bubbles are 2 px particles that rise and fade without scaling', () => {
  const loops = townView.PARTICLE_LOOPS;
  assert.equal(typeof loops, 'object', 'town-view.js exports PARTICLE_LOOPS as data');
  assert.ok(
    loops !== null && !(loops instanceof Set),
    'PARTICLE_LOOPS is a name -> config map, not a Set',
  );
  assert.deepEqual(
    Object.keys(loops).sort(),
    [BUBBLES, STEAM],
    'the steam pot and the cauldron are the only particle loops',
  );
  for (const name of [STEAM, BUBBLES]) {
    const loop = loops[name];
    assert.equal(loop.px, 2, `${name} emits 2 px particles`);
    assert.ok(
      Number.isFinite(loop.rise) && loop.rise > 0,
      `${name} rises: rise is a positive px distance up the screen, got ${loop.rise}`,
    );
    assert.deepEqual(loop.fade, [1, 0], `${name} fades out: alpha goes from 1 to 0`);
    assert.equal(loop.scale, 1, `${name} never scales: a particle keeps scale 1 on the way up`);
  }
});

test('PL AC-2: emitters stand on the chimney and the cauldron surface, before picture frames', () => {
  assert.equal(
    townView.PARTICLE_LOOP_TEXTURE,
    'loop-particle',
    'town-view.js exports PARTICLE_LOOP_TEXTURE = \'loop-particle\', the one 2 x 2 px particle',
  );
  assert.equal(
    typeof townView.particleOrigin,
    'function',
    'town-view.js exports particleOrigin(name, anchor, propHeight)',
  );

  assert.deepEqual(
    townView.particleOrigin(STEAM, ANCHOR, STOVE_H),
    { x: ANCHOR.x, y: ANCHOR.y - 42 },
    'the steam emitter is centred on the stove, 42 px up at its chimney mouth',
  );
  assert.deepEqual(
    townView.particleOrigin(BUBBLES, ANCHOR, CAULDRON_H),
    { x: ANCHOR.x, y: ANCHOR.y - 34 },
    'the bubble emitter is centred on the cauldron, 34 px up on its brew surface',
  );
  assert.ok(
    townView.particleOrigin(STEAM, ANCHOR, STOVE_H).y
      < townView.particleOrigin(BUBBLES, ANCHOR, CAULDRON_H).y,
    'the chimney mouth is higher above the floor than the cauldron surface',
  );

  // The emitter is measured from the prop picture's top, so a taller picture lifts it: the
  // chimney mouth stays 22 px below the top and the brew surface 10 px below it.
  assert.deepEqual(
    townView.particleOrigin(STEAM, ANCHOR, 96),
    { x: ANCHOR.x, y: ANCHOR.y - 74 },
    'a 96 px stove puts the steam 96 - 22 = 74 px above the foot anchor',
  );
  assert.deepEqual(
    townView.particleOrigin(BUBBLES, ANCHOR, 60),
    { x: ANCHOR.x, y: ANCHOR.y - 50 },
    'a 60 px cauldron puts the bubbles 60 - 10 = 50 px above the foot anchor',
  );

  assert.equal(
    townView.particleOrigin('tv_flicker', ANCHOR, 32),
    null,
    'a picture loop such as the tv gets no emitter',
  );
  assert.equal(
    townView.particleOrigin(STEAM, null, STOVE_H),
    null,
    'without an anchor there is no emitter origin, so syncLoops skips the loop',
  );
  assert.equal(
    townView.particleOrigin(STEAM, ANCHOR, 0),
    null,
    'without the prop picture\'s height there is no emitter origin either',
  );

  const { signature, body } = methodBody(townViewSource(), 'syncLoops');
  assert.equal(
    signature,
    'syncLoops(resident) {',
    'syncLoops keeps its resident argument, which still-loops.test.mjs reads',
  );
  const particle = body.search(/PARTICLE_LOOPS|particleOrigin/);
  assert.ok(
    particle >= 0,
    'syncLoops knows about particle loops: it names PARTICLE_LOOPS or particleOrigin',
  );
  const frames = body.search(/loopFrameKeys|textures\.exists/);
  assert.ok(frames >= 0, 'syncLoops still finds the picture frames of the frame loops');
  assert.ok(
    particle < frames,
    'syncLoops draws a particle loop as an emitter before it looks for that loop\'s picture frames',
  );
});
