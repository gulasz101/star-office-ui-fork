/**
 * still-loops.test.mjs — red-stage contract tests for the ambient loops of
 * frontend/v3/src/town-view.js (GUL-2952: the cat basket shows one still frame).
 *
 * The API this file expects from ../src/town-view.js:
 *
 *   STILL_LOOPS              Set of loop names drawn as frame 0 only, with no timer
 *   loopFrameKeys(name, has) the textures an ambient loop cycles through, in order:
 *                            `interior-prop-<name>_0..2` that `has(key)` says loaded,
 *                            and only frame 0 for a still loop.
 *
 * Every test name starts with its AC id, so the factory checks select it with
 * --test-name-pattern="^BB AC-n:". No Phaser, no DOM, no $HOME and no absolute paths:
 * everything is found relative to this file, so the suite gives the same answer on the
 * M1 Air and in CI.
 */
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { loopFrameKeys, STILL_LOOPS } from '../src/town-view.js';

const STILL_LOOP = 'cat_basket_loop';
const OTHER_LOOPS = ['steam_pot', 'tv_flicker', 'paint_dots', 'cauldron_bubbles', 'monitor_glow'];

const key = (name, frame) => `interior-prop-${name}_${frame}`;
const hasOnly = (...keys) => {
  const loaded = new Set(keys);
  return (name) => loaded.has(name);
};
const townViewSource = () => readFileSync(new URL('../src/town-view.js', import.meta.url), 'utf8');

test('BB AC-1: the cat basket draws frame 0 only', () => {
  assert.deepEqual(
    loopFrameKeys(STILL_LOOP, () => true),
    [key(STILL_LOOP, 0)],
    'with every frame published, the cat basket still gives only interior-prop-cat_basket_loop_0',
  );
  assert.deepEqual(
    loopFrameKeys(STILL_LOOP, hasOnly(key(STILL_LOOP, 1), key(STILL_LOOP, 2))),
    [],
    'when frame 0 did not load, the cat basket gives no frames at all rather than falling back to 1 or 2',
  );
  assert.ok(STILL_LOOPS instanceof Set, 'town-view.js exports STILL_LOOPS as a Set');
  assert.deepEqual(
    STILL_LOOPS,
    new Set([STILL_LOOP]),
    'cat_basket_loop is the only still loop',
  );
});

test('BB AC-2: the other loops still cycle their frames', () => {
  for (const name of OTHER_LOOPS) {
    assert.deepEqual(
      loopFrameKeys(name, () => true),
      [key(name, 0), key(name, 1), key(name, 2)],
      `${name} cycles its three frames in order`,
    );
    assert.deepEqual(
      loopFrameKeys(name, hasOnly(key(name, 0), key(name, 2))),
      [key(name, 0), key(name, 2)],
      `${name} skips the frames that did not load and keeps the order`,
    );
    assert.deepEqual(
      loopFrameKeys(name, () => false),
      [],
      `${name} gives no frames when nothing loaded`,
    );
  }

  const src = townViewSource();
  const start = src.indexOf('syncLoops(resident) {');
  assert.ok(start >= 0, 'town-view.js still defines syncLoops(resident)');
  const next = src.slice(start + 1).search(/\n  [A-Za-z_$][\w$]*\(/);
  const body = src.slice(start, next === -1 ? undefined : start + 1 + next);
  assert.match(
    body,
    /loopFrameKeys\(name,/,
    'syncLoops gets its frames from loopFrameKeys(name, has)',
  );
  assert.doesNotMatch(
    body,
    /\[0, 1, 2\]\s*\.map\(/,
    'syncLoops no longer builds its frames from a literal [0, 1, 2]',
  );
});
