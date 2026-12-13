/**
 * house-dialog-see-through.test.mjs — GUL-3141 red stage.
 *
 * PR #61 left the dialog's room invisible: `.house-room` paints opaque slate over the game
 * canvas where the dialog camera draws the room, and `.house-backdrop` dims the whole viewport,
 * the room box included. The fix is pure maths plus two CSS/JS edits (no OpenSpec change):
 *
 *   ../src/interiors.js
 *     backdropHole(viewport, rect) -> 'polygon(evenodd, ...)'
 *        the viewport minus a hole over the room box's border-box rect {left, top, width,
 *        height}: the outer ring clockwise, the hole anticlockwise, each corner floored at the
 *        hole's left/top and ceiled at its right/bottom, so it is a hole under either fill rule.
 *        'none' when there is no rect.
 *
 *   ../index.html
 *     `.house-room` paints no fill (background: transparent;) — the slate round the room comes
 *     from the camera's ROOM_BACKDROP on the canvas — and `.house-backdrop` keeps dimming the
 *     town with background: #120a0659;.
 *
 *   ../src/house-dialog.js
 *     imports backdropHole and clips the backdrop to the hole while it fits the room, caching
 *     the applied string in this.backdropClip (browsers rewrite style.clipPath on read).
 *
 * Pure data and file text only: no Phaser, no DOM, no $HOME and no path outside the repo, so the
 * checks answer the same on the M1 Air and in CI. Every path comes from import.meta.url.
 */
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const srcUrl = (name) => new URL(`../src/${name}`, import.meta.url);
const indexUrl = new URL('../index.html', import.meta.url);

function readText(url, what) {
  assert.ok(existsSync(url), `${what} does not exist: ${url.pathname.replace(/.*\/frontend\//, 'frontend/')}`);
  return readFileSync(url, 'utf8');
}

/** The declaration text of the rule whose selector list contains `selector`, or null. */
function ruleBody(css, selector) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(css))) {
    const selectors = match[1].split(',').map((part) => part.trim());
    if (selectors.includes(selector)) return match[2];
  }
  return null;
}

// ---------------------------------------------------------------------------
// SEE THROUGH AC-1 — the backdrop hole fits the room box
// ---------------------------------------------------------------------------

test('SEE THROUGH AC-1: the backdrop hole fits the room box', async () => {
  const mod = await import('../src/interiors.js');

  assert.equal(
    typeof mod.backdropHole,
    'function',
    'frontend/v3/src/interiors.js does not export backdropHole(viewport, rect): the dialog cannot clip its backdrop to a real hole',
  );

  assert.equal(
    mod.backdropHole({ w: 1440, h: 900 }, { left: 400.5, top: 200.2, width: 608.4, height: 392 }),
    'polygon(evenodd, 0px 0px, 1440px 0px, 1440px 900px, 0px 900px, 0px 0px, 400px 200px, 400px 593px, 1009px 593px, 1009px 200px, 400px 200px)',
    'backdropHole at 1440x900 for a box at (400.5, 200.2) 608.4x392 is not the viewport minus the box\'s border-box rect: left/top floored to 400/200, right/bottom ceiled to 1009/593',
  );

  assert.equal(
    mod.backdropHole({ w: 390, h: 844 }, { left: 19, top: 120, width: 320, height: 212 }),
    'polygon(evenodd, 0px 0px, 390px 0px, 390px 844px, 0px 844px, 0px 0px, 19px 120px, 19px 332px, 339px 332px, 339px 120px, 19px 120px)',
    'backdropHole on a 390x844 phone for a 320x212 box at (19, 120) is not the viewport minus that rect (right 339, bottom 332)',
  );

  assert.equal(
    mod.backdropHole({ w: 1440, h: 900 }, null),
    'none',
    "backdropHole(viewport, null) is not 'none': with no room box rect there is no hole to cut, and the backdrop must keep dimming the whole town",
  );

  assert.equal(
    mod.backdropHole({ w: 1440, h: 900 }),
    'none',
    "backdropHole(viewport) is not 'none': a missing rect is no hole, not a thrown error",
  );
});

// ---------------------------------------------------------------------------
// SEE THROUGH AC-2 — nothing opaque covers the room
// ---------------------------------------------------------------------------

test('SEE THROUGH AC-2: nothing opaque covers the room', () => {
  const html = readText(indexUrl, 'frontend/v3/index.html');

  const room = ruleBody(html, '.house-room');
  assert.ok(room !== null, 'frontend/v3/index.html has no `.house-room { ... }` rule');
  assert.ok(
    /background:\s*transparent\s*;/.test(room),
    `.house-room ${JSON.stringify(room.trim())} does not paint 'background: transparent;': the box must stay see-through so the dialog camera's room shows`,
  );
  assert.ok(
    !/#9fb3b8/i.test(room),
    `.house-room still contains '#9fb3b8': the opaque slate box hides the room the camera draws on the canvas under it`,
  );

  const backdrop = ruleBody(html, '.house-backdrop');
  assert.ok(backdrop !== null, 'frontend/v3/index.html has no `.house-backdrop { ... }` rule');
  assert.ok(
    /background:\s*#120a0659\s*;/.test(backdrop),
    `.house-backdrop ${JSON.stringify(backdrop.trim())} does not keep dimming the town with 'background: #120a0659;'`,
  );

  const dialog = readText(srcUrl('house-dialog.js'), 'frontend/v3/src/house-dialog.js');
  assert.match(
    dialog,
    /import\s*\{[^}]*\bbackdropHole\b[^}]*\}\s*from\s*'\.\/interiors\.js'/,
    "frontend/v3/src/house-dialog.js does not import backdropHole from './interiors.js': the dialog does not cut the hole itself",
  );
  for (const needle of ['backdropHole(', 'backdrop.style.clipPath', 'backdropClip']) {
    assert.ok(
      dialog.includes(needle),
      `frontend/v3/src/house-dialog.js does not contain ${JSON.stringify(needle)}: the dialog never clips the backdrop to the room box`,
    );
  }
});
