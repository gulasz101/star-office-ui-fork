/**
 * house-dialog.test.mjs — GUL-2954 red stage: a house opens in a dialog, never on the town map.
 *
 * The owner ruled on GUL-2915 that every house on the map stays a closed building at every
 * zoom, and that clicking or tapping a house opens a dialog with that house's room, its
 * furniture, its resident, and the agent's card (activity and latest events). This file IS the
 * contract for the green stage; the names below come from the work order's rulings, not from
 * the current shape of the code:
 *
 *   ../src/interiors.js : ROOM_OFFSET = 4096, the tile offset every room is drawn at, far off
 *                         the map; roomTile(tx, ty) -> { tx: tx + ROOM_OFFSET, ty: ty + ROOM_OFFSET };
 *                         insideHouse(plot, tx, ty) -> true when town tile (tx, ty) is inside
 *                         the MAP_W x MAP_H house footprint of `plot`;
 *                         dialogZoom(box, room) -> the largest whole zoom from INTERIOR_ZOOM down
 *                         to 2 at which a room picture { w, h } fits in the box { w, h }, else 1.
 *                         houseAlphas, roofAlpha and roomVisible are gone: no house fades.
 *   ../src/town-view.js : drawRooms() and syncLoops() anchor the room and its loops at
 *                         roomTile(plot.house.x, plot.house.y); updateRoofs() keeps every house
 *                         picture at alpha 1 and shows only the open room (this.openIndex); a
 *                         houseAt(wx, wy) method picks the resident whose house was clicked.
 *   ../src/house-dialog.js : exports HouseDialog: a second camera (cameras.add), its DOM box
 *                         measured with getBoundingClientRect, zoomed with dialogZoom, a mirror
 *                         of the resident (insideHouse) and the RoomCard mounted in #house-card;
 *                         open(), close(), update() and get isOpen().
 *   ../index.html        : the #house-dialog box, .house-backdrop, .house-room and #house-card.
 *   ../src/card.js       : RoomCard takes its root id (rootId = 'card').
 *   ../src/camera.js     : click() asks building.houseAt(), emits 'house-open' and closes an open
 *                         dialog first; Esc closes the dialog before the camera moves.
 *   ../src/main.js       : builds the HouseDialog and listens for 'house-open'.
 *
 * Pure text and pure data only: no Phaser, no DOM, no $HOME and no path outside the repo, so the
 * checks answer the same on the M1 Air and in CI.
 */
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const srcUrl = (name) => new URL(`../src/${name}`, import.meta.url);
const indexUrl = new URL('../index.html', import.meta.url);

function readSource(name, what) {
  const url = srcUrl(name);
  assert.ok(existsSync(url), `frontend/v3/src/${name} does not exist yet: ${what}`);
  return readFileSync(url, 'utf8');
}

function readIndex() {
  assert.ok(existsSync(indexUrl), 'frontend/v3/index.html is missing');
  return readFileSync(indexUrl, 'utf8');
}

// The body of class method `  <name>(...) { ... }` up to the closing `  }` line (the helper
// house-sprites.test.mjs, desk-chair.test.mjs and labels.test.mjs use).
function methodBody(text, name, file) {
  const head = new RegExp(`\\n  ${name}\\([^)]*\\) \\{`);
  const match = head.exec(text);
  assert.ok(match, `${file} defines a ${name}() method`);
  const end = text.indexOf('\n  }\n', match.index);
  assert.ok(end >= 0, `the ${name}() method in ${file} ends with a closing brace at method indentation`);
  return text.slice(match.index + 1, end + 4);
}

function assertHas(haystack, needle, why) {
  assert.ok(haystack.includes(needle), why);
}

// ---------------------------------------------------------------------------
// DLG AC-1 — the room lives off the map and the dialog zoom fits
// ---------------------------------------------------------------------------

test('DLG AC-1: rooms live off the map and the dialog zoom fits', async () => {
  const mod = await import('../src/interiors.js');

  assert.equal(
    mod.ROOM_OFFSET,
    4096,
    `interiors.js exports ROOM_OFFSET = ${JSON.stringify(mod.ROOM_OFFSET)}, expected 4096: every room is drawn that many tiles off the map`,
  );
  assert.equal(typeof mod.roomTile, 'function', 'interiors.js does not export roomTile(tx, ty)');
  assert.deepEqual(
    mod.roomTile(3, 4),
    { tx: 4099, ty: 4100 },
    `roomTile(3, 4) is ${JSON.stringify(mod.roomTile(3, 4))}, expected { tx: 4099, ty: 4100 }`,
  );

  assert.equal(typeof mod.insideHouse, 'function', 'interiors.js does not export insideHouse(plot, tx, ty)');
  const plot = { house: { x: 10, y: 4 } };
  for (const [tx, ty] of [[10, 4], [19, 4], [10, 11], [19, 11]]) {
    assert.equal(
      mod.insideHouse(plot, tx, ty),
      true,
      `insideHouse(plot@10,4, ${tx}, ${ty}) must be true: (${tx}, ${ty}) is inside the 10x8 footprint`,
    );
  }
  for (const [tx, ty] of [[9, 4], [20, 4], [10, 3], [10, 12]]) {
    assert.equal(
      mod.insideHouse(plot, tx, ty),
      false,
      `insideHouse(plot@10,4, ${tx}, ${ty}) must be false: (${tx}, ${ty}) is outside the 10x8 footprint`,
    );
  }
  assert.equal(mod.insideHouse({}, 0, 0), false, 'insideHouse({}, 0, 0) must be false: a plot without a house holds no room');

  assert.equal(
    typeof mod.dialogZoom,
    'function',
    'interiors.js does not export dialogZoom(box, room): the dialog camera cannot fit the room',
  );
  const room = { w: 288, h: 180 };
  const zoom = (box) => mod.dialogZoom(box, room);
  assert.equal(zoom({ w: 600, h: 380 }), 2, 'dialogZoom({600x380}, {288x180}) must be 2: the room fits at the interior zoom');
  assert.equal(zoom({ w: 400, h: 200 }), 1, 'dialogZoom({400x200}, {288x180}) must be 1: 288*2 does not fit in 400 px');
  assert.equal(zoom({ w: 5000, h: 5000 }), 2, 'dialogZoom({5000x5000}, {288x180}) must be 2: the dialog zoom is capped at INTERIOR_ZOOM');
  assert.equal(zoom({ w: 100, h: 100 }), 1, 'dialogZoom({100x100}, {288x180}) must be 1: a small box still shows the room');

  for (const gone of ['houseAlphas', 'roofAlpha', 'roomVisible']) {
    assert.equal(
      mod[gone],
      undefined,
      `interiors.js still exports ${gone}(): no house fades or hides its room on the town map any more`,
    );
  }
});

// ---------------------------------------------------------------------------
// DLG AC-2 — the town never opens a house on the map
// ---------------------------------------------------------------------------

test('DLG AC-2: the town never opens a house on the map', () => {
  const text = readSource('town-view.js', 'the town renderer');
  assert.ok(!text.includes('houseAlphas'), 'town-view.js still calls houseAlphas(): houses still fade on the map');
  assert.ok(!text.includes('roomVisible'), 'town-view.js still calls roomVisible(): a room is still drawn on the map');

  assertHas(
    methodBody(text, 'drawRooms', 'town-view.js'),
    'roomTile(',
    'drawRooms() does not anchor the room at roomTile(...): the room is still drawn on the house footprint',
  );
  assertHas(
    methodBody(text, 'syncLoops', 'town-view.js'),
    'roomTile(',
    'syncLoops() does not anchor the ambient loops at roomTile(...): the loops are still drawn on the house footprint',
  );

  const roofs = methodBody(text, 'updateRoofs', 'town-view.js');
  assertHas(roofs, 'setAlpha(1)', 'updateRoofs() does not keep every house picture at alpha 1: a house still fades on the map');
  assertHas(roofs, 'openIndex', 'updateRoofs() does not key the visible room on openIndex: every room or no room shows');

  assertHas(
    methodBody(text, 'houseAt', 'town-view.js'),
    'insideHouse(',
    'houseAt(wx, wy) does not use insideHouse(...): a click cannot pick the house under the pointer',
  );
});

// ---------------------------------------------------------------------------
// DLG AC-3 — a click opens the dialog, Esc, the close button and outside clicks close it
// ---------------------------------------------------------------------------

test('DLG AC-3: a click on a house opens the dialog, Esc and outside clicks close it', () => {
  const dialog = readSource('house-dialog.js', 'the house dialog module (frontend/v3/src/house-dialog.js)');
  assert.ok(
    /export\s+(class\s+HouseDialog\b|\{[^}]*\bHouseDialog\b)/.test(dialog),
    'house-dialog.js does not export HouseDialog',
  );
  for (const needle of [
    'cameras.add(',
    'setViewport(',
    'dialogZoom(',
    'insideHouse(',
    'getBoundingClientRect',
    'new RoomCard(',
    "'house-card'",
    'open(',
    'close(',
    'update(',
    'get isOpen(',
  ]) {
    assertHas(dialog, needle, `house-dialog.js is missing ${needle}: the dialog cannot show the room, its resident and the card`);
  }

  const html = readIndex();
  for (const needle of ['id="house-dialog"', 'class="house-backdrop"', 'class="house-room"', 'id="house-card"', 'role="dialog"']) {
    assertHas(html, needle, `frontend/v3/index.html is missing ${needle}: the dialog has no markup`);
  }

  const card = readSource('card.js', 'the RoomCard panel');
  assertHas(card, "rootId = 'card'", "card.js RoomCard does not take its root id (constructor(onClose, rootId = 'card'))");
  assertHas(card, 'getElementById(rootId)', 'card.js RoomCard does not mount into document.getElementById(rootId)');

  const cam = readSource('camera.js', 'the camera rig');
  const click = methodBody(cam, 'click', 'camera.js');
  for (const needle of ['houseAt(', "'house-open'", 'dialog.close()']) {
    assertHas(click, needle, `camera.js click() is missing ${needle}: clicking a house does not open its dialog`);
  }
  const escLine = cam.split('\n').find((line) => line.includes("'keydown-ESC'"));
  assert.ok(escLine, "camera.js has no 'keydown-ESC' binding");
  assertHas(escLine, 'dialog', "camera.js 'keydown-ESC' does not close an open dialog first");

  const main = readSource('main.js', 'the scene boot');
  assertHas(main, 'new HouseDialog(', 'main.js does not build the HouseDialog');
  assertHas(main, "'house-open'", "main.js does not listen for 'house-open': a click never reaches the dialog");
});
