// GUL-3069 red stage (re-filed from GUL-2966, same ACs): the cowork shell is knee-high (B2a).
// This file IS the contract for the green stage — the names and rulings below come from the
// work order's spec document:
//
//   ../src/town-view.js : TOWN_ART.cowork[0] is ['cowork', 'assets/town/cowork/cowork_knee.png']
//                         TOWN_ART.cowork[1] is still ['cowork_desk', 'assets/town/cowork/cowork_desk.png']
//                         the texture key stays 'cowork', so coworkArtKeys, coworkPlacement and
//                         drawCowork do not change
//
// Pure data only: no Phaser, no browser, no network, nothing host-specific. Paths are built from
// this file's own URL, so the checks run the same on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const cowork = (name) => join(repoRoot, 'frontend/v3/assets/town/cowork', name);

// ---------------------------------------------------------------------------------------------
// AC-3 — the renderer draws the knee-high shell, under the same key, and keeps the desk entry
// ---------------------------------------------------------------------------------------------
test('KNEE AC-3: the renderer draws the knee-high shell', async () => {
  let mod;
  try {
    mod = await import('../src/town-view.js');
  } catch (err) {
    assert.fail(`importing frontend/v3/src/town-view.js in Node threw: ${err.message}`);
  }

  const art = mod.TOWN_ART || {};
  assert.ok(Array.isArray(art.cowork), 'TOWN_ART.cowork is the shell and the desk, in that order');
  assert.deepEqual(art.cowork[0], ['cowork', 'assets/town/cowork/cowork_knee.png'],
    'the shell is drawn from cowork_knee.png, under the key cowork');
  assert.deepEqual(art.cowork[1], ['cowork_desk', 'assets/town/cowork/cowork_desk.png'],
    'the desk entry is unchanged');

  assert.equal(typeof mod.coworkArtKeys, 'function', 'town-view.js exports coworkArtKeys');
  assert.deepEqual(mod.coworkArtKeys(() => true),
    { shell: 'town-cowork-art-cowork', desk: 'town-cowork-art-cowork_desk' },
    'the shell keeps the texture key cowork, so coworkArtKeys, coworkPlacement and drawCowork do not change');

  assert.ok(existsSync(cowork('cowork_knee.png')), 'frontend/v3/assets/town/cowork/cowork_knee.png exists');
  assert.ok(existsSync(cowork('cowork.png')), 'frontend/v3/assets/town/cowork/cowork.png stays as shipped');
});
