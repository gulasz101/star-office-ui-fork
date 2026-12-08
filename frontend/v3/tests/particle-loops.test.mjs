// GUL-3018 red stage: the steam over the stove and the bubbles in the cauldron are particles
// rising from the prop, not three pictures of the prop taken at different moments. This file
// IS the contract for the green stage — the exports and the rulings below come from the work
// order's spec document and its acceptance criteria:
//
//   ../src/town-view.js : PARTICLE_LOOPS — the ambient loops drawn as particles instead of
//                         picture frames, keyed by loop name:
//                           px     the particle's size in px (2)
//                           rise   how far up a particle travels before it fades, in px (> 0)
//                           fade   the particle's alpha at birth and at death ([1, 0])
//                           scale  the particle's fixed scale (1: a particle never grows or
//                                  shrinks on the way up)
//                           at     how many px above the prop's foot anchor the emitter stands
//                         particleEmitterSpot(name, prop) — { x, y } px offsets of that emitter
//                         from the prop's foot anchor: x 0 (centred on the prop's tile) and
//                         y -at, or null for a loop that is not a particle loop
//                         syncLoops(resident) — draws a particle loop as an emitter, and only
//                         then goes looking for the loop's picture frames
//
// The two `at` values are read off the art the loop sits on: props/stove.png is 32 x 64 with
// the chimney mouth 22 px below its top, so the steam starts 64 - 22 = 42 px above the stove's
// foot anchor; props/cauldron.png is 32 x 44 with the brew surface 10 px below its top, so the
// bubbles start 44 - 10 = 34 px above the cauldron's. The chimney mouth is the higher of the
// two, which is the point: each emitter stands on its own prop, not on the floor.
//
// Every test name starts with its AC id, so the factory checks select it with
// --test-name-pattern="^PL AC-n:". Pure data plus the source text: no Phaser, no DOM, no
// assets, no $HOME and no absolute paths, so the suite answers the same on the M1 Air and in CI.
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PARTICLE_LOOPS, particleEmitterSpot } from '../src/town-view.js';

const STEAM = 'steam_pot';
const BUBBLES = 'cauldron_bubbles';
// The furniture the two loops belong to, as town-view.js's own LOOP_PROP says, and the
// footprint each of them fills in every interior map (maps/interiors/*.json: 1 x 1 tiles).
const STOVE_PROP = { name: 'stove', tx: 3, ty: 7, w: 1, h: 1 };
const CAULDRON_PROP = { name: 'cauldron', tx: 8, ty: 1, w: 1, h: 1 };

const townViewSource = () => readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');

/** The body of the class method `  <name>() { ... }`, up to its closing `  }` line. */
function methodBody(text, name) {
  const start = text.indexOf(`\n  ${name}() {`);
  assert.ok(start >= 0, `town-view.js defines the ${name}() method`);
  const end = text.indexOf('\n  }\n', start);
  assert.ok(end >= 0, `the ${name}() method ends with a closing brace at method indentation`);
  return text.slice(start + 1, end + 4);
}

test('PL AC-1: steam and bubbles are 2 px particles that rise and fade without scaling', () => {
  assert.equal(typeof PARTICLE_LOOPS, 'object', 'town-view.js exports PARTICLE_LOOPS as data');
  assert.ok(PARTICLE_LOOPS !== null && !(PARTICLE_LOOPS instanceof Set), 'PARTICLE_LOOPS is a name -> config map, not a Set');
  assert.deepEqual(
    Object.keys(PARTICLE_LOOPS).sort(),
    [BUBBLES, STEAM],
    'the steam pot and the cauldron are the only particle loops',
  );
  for (const name of [STEAM, BUBBLES]) {
    const loop = PARTICLE_LOOPS[name];
    assert.equal(loop.px, 2, `${name} emits 2 px particles`);
    assert.ok(
      Number.isFinite(loop.rise) && loop.rise > 0,
      `${name} rises: rise is a positive px distance up the screen, got ${loop.rise}`,
    );
    assert.deepEqual(loop.fade, [1, 0], `${name} fades out: alpha goes from 1 to 0`);
    assert.equal(loop.scale, 1, `${name} never scales: a particle keeps scale 1 on the way up`);
    assert.ok(
      Number.isFinite(loop.at) && loop.at > 0,
      `${name} has an emitter height above its prop, at > 0, got ${loop.at}`,
    );
  }
});

test('PL AC-2: emitters stand on the chimney and the cauldron surface, before picture frames', () => {
  assert.deepEqual(
    particleEmitterSpot(STEAM, STOVE_PROP),
    { x: 0, y: -42 },
    'the steam emitter is centred on the stove, 42 px up at its chimney mouth',
  );
  assert.deepEqual(
    particleEmitterSpot(BUBBLES, CAULDRON_PROP),
    { x: 0, y: -34 },
    'the bubble emitter is centred on the cauldron, 34 px up on its brew surface',
  );
  assert.ok(
    particleEmitterSpot(STEAM, STOVE_PROP).y < particleEmitterSpot(BUBBLES, CAULDRON_PROP).y,
    'the chimney mouth is higher above the floor than the cauldron surface',
  );
  assert.equal(
    particleEmitterSpot('tv_flicker', { name: 'tv', tx: 6, ty: 2, w: 2, h: 1 }),
    null,
    'a picture loop such as the tv gets no emitter',
  );
  assert.equal(
    particleEmitterSpot(BUBBLES, { name: 'cauldron' }),
    null,
    'without a placed prop there is no emitter spot, so syncLoops skips the loop',
  );

  const body = methodBody(townViewSource(), 'syncLoops');
  const particle = body.search(/PARTICLE_LOOPS|particleEmitterSpot/);
  assert.ok(
    particle >= 0,
    'syncLoops knows about particle loops: it names PARTICLE_LOOPS or particleEmitterSpot',
  );
  const frames = body.search(/loopFrameKeys|textures\.exists/);
  assert.ok(frames >= 0, 'syncLoops still finds the picture frames of the frame loops');
  assert.ok(
    particle < frames,
    'syncLoops draws a particle loop as an emitter before it looks for that loop\'s picture frames',
  );
});
