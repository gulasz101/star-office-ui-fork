/**
 * house-dialog-frame.test.mjs — GUL-3094 red stage. Written for spec revision cbd852cc and
 * carried over unchanged when the order resumed on revision ba3608f0; it replaces the PR #56
 * file written for another design.
 *
 * The house dialog opens a room into a dark slab: `roomTexture()` paints the whole room canvas
 * `#1b1f2b` before the floor diamond, the dialog camera paints `#1b1410` behind a box sized
 * `min(600px, 90vw)` x `min(380px, 45vh)` instead of the room, and the card is stretched to the
 * room's height. This file is the contract for the green stage:
 *
 *   ../src/interiors.js
 *     ROOM_BACKDROP = '#9fb3b8'      the slate the room box shows round the room
 *     DIALOG_PAD = 16                CSS px between the room and the frame, each side
 *     roomBounds(rects) -> { x, y, w, h } | null
 *                                    the union of { x, y, width, height } rects
 *     dialogSpace(viewport) -> { w, h }
 *                                    the most screen space the room box may take
 *     dialogFrame(space, bounds) -> { zoom, w, h }
 *                                    zoom and CSS size of the room box for a room's bounds
 *
 * Pure data and file text only: no Phaser, no DOM, no $HOME and no path outside the repo, so
 * the checks answer the same on the M1 Air and in CI. Every path comes from import.meta.url.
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
// ROOM FRAME AC-1 — the framing maths fits the room with a 16 px margin
// ---------------------------------------------------------------------------

test('ROOM FRAME AC-1: the framing maths fits the room with a 16 px margin', async () => {
  const mod = await import('../src/interiors.js');

  assert.equal(
    mod.ROOM_BACKDROP,
    '#9fb3b8',
    `interiors.js exports ROOM_BACKDROP = ${JSON.stringify(mod.ROOM_BACKDROP)}, expected '#9fb3b8': the slate the dialog shows round the room`,
  );
  assert.equal(
    mod.DIALOG_PAD,
    16,
    `interiors.js exports DIALOG_PAD = ${JSON.stringify(mod.DIALOG_PAD)}, expected 16: the 16 px margin between the room and its frame on each side`,
  );

  assert.deepEqual(
    mod.roomBounds([
      { x: 0, y: 10, width: 100, height: 50 },
      { x: -20, y: -30, width: 40, height: 45 },
    ]),
    { x: -20, y: -30, w: 120, h: 90 },
    'roomBounds of two overlapping rects is not their union { x: -20, y: -30, w: 120, h: 90 }',
  );
  assert.equal(
    mod.roomBounds([]),
    null,
    'roomBounds([]) is not null: a room that draws nothing has no bounds to frame',
  );

  assert.deepEqual(
    mod.dialogSpace({ w: 1440, h: 900 }),
    { w: 640, h: 440 },
    'dialogSpace({ w: 1440, h: 900 }) is not { w: 640, h: 440 }: a wide screen caps the room box at 640x440',
  );
  assert.deepEqual(
    mod.dialogSpace({ w: 390, h: 844 }),
    { w: 358, h: 440 },
    'dialogSpace({ w: 390, h: 844 }) is not { w: 358, h: 440 }: a phone gets 92% of its width and 55% of its height',
  );

  assert.deepEqual(
    mod.dialogFrame({ w: 640, h: 440 }, { x: 0, y: 0, w: 288, h: 180 }),
    { zoom: 2, w: 608, h: 392 },
    'dialogFrame for a 288x180 room in a 640x440 space is not { zoom: 2, w: 608, h: 392 }: zoom 2 plus 16 px on each side',
  );
  assert.deepEqual(
    mod.dialogFrame({ w: 358, h: 440 }, { x: 0, y: 0, w: 288, h: 180 }),
    { zoom: 1, w: 320, h: 212 },
    'dialogFrame for a 288x180 room in a 358x440 space is not { zoom: 1, w: 320, h: 212 }: a phone keeps zoom 1 plus a 16 px margin',
  );
});

// ---------------------------------------------------------------------------
// ROOM FRAME AC-2 — no dark fill round the room
// ---------------------------------------------------------------------------

test('ROOM FRAME AC-2: no dark fill round the room', () => {
  // 1. The room canvas is transparent outside the floor: no navy fill in roomTexture().
  const view = readText(srcUrl('town-view.js'), 'frontend/v3/src/town-view.js');
  const start = view.indexOf('function roomTexture(');
  assert.ok(start >= 0, 'frontend/v3/src/town-view.js has no roomTexture(): the room canvas is gone');
  const body = view.slice(start).split('\n');
  let end = 1;
  while (end < body.length && body[end].trim() !== '}') end += 1;
  const roomTexture = body.slice(0, end + 1).join('\n');
  assert.ok(
    !/fillRect/.test(roomTexture),
    'roomTexture() still calls fillRect(): the navy rectangle behind the floor diamond is still painted',
  );
  assert.ok(
    !/#1b1f2b/i.test(roomTexture),
    "roomTexture() still fills '#1b1f2b': the room canvas must be transparent outside the floor",
  );

  // 2. The dialog camera paints the slate backdrop and sizes the room box from the room's bounds.
  const dialog = readText(srcUrl('house-dialog.js'), 'frontend/v3/src/house-dialog.js');
  for (const needle of ['ROOM_BACKDROP', 'roomBounds(', 'dialogFrame(', 'dialogSpace(', 'clientWidth', 'roomBox.style.width']) {
    assert.ok(
      dialog.includes(needle),
      `frontend/v3/src/house-dialog.js does not contain ${JSON.stringify(needle)}: the dialog does not frame the room's bounds on the slate backdrop`,
    );
  }
  assert.ok(
    !dialog.includes('#1b1410'),
    "frontend/v3/src/house-dialog.js still uses '#1b1410': the dark brown band round the room must be gone",
  );

  // 3. The CSS: slate room ground, content-high card, dimmed town.
  const html = readText(indexUrl, 'frontend/v3/index.html');

  const backdrop = ruleBody(html, '.house-backdrop');
  assert.ok(backdrop !== null, 'frontend/v3/index.html has no `.house-backdrop { ... }` rule');
  assert.ok(
    /background:\s*#120a0659\s*;/.test(backdrop),
    `.house-backdrop ${JSON.stringify(backdrop.trim())} does not dim the town with 'background: #120a0659;'`,
  );

  const box = ruleBody(html, '.house-box');
  assert.ok(box !== null, 'frontend/v3/index.html has no `.house-box { ... }` rule');
  assert.ok(
    /align-items:\s*flex-start\s*;/.test(box),
    `.house-box does not use 'align-items: flex-start;': the card is still stretched to the room's height`,
  );

  const room = ruleBody(html, '.house-room');
  assert.ok(room !== null, 'frontend/v3/index.html has no `.house-room { ... }` rule');
  assert.ok(
    /background:\s*transparent\s*;/.test(room),
    `.house-room ${JSON.stringify(room.trim())} does not leave the box transparent ('background: transparent;') so the room on the canvas shows through`,
  );
  assert.ok(
    !/\bwidth\s*:/.test(room) && !/\bheight\s*:/.test(room),
    '.house-room still sets its own width/height: the box must be sized from the room bounds, so no room is left dark',
  );

  const card = ruleBody(html, '#house-card');
  assert.ok(card !== null, 'frontend/v3/index.html has no `#house-card { ... }` rule');
  assert.ok(
    /background:\s*#2a1c12\s*;/.test(card),
    `#house-card ${JSON.stringify(card.trim())} is not the opaque panel 'background: #2a1c12;'`,
  );
});
