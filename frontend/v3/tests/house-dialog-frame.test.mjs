/**
 * house-dialog-frame.test.mjs — GUL-2984 red stage: a calm room frame instead of dark spaces.
 *
 * GUL-2954/GUL-2976 open a house into a dialog and put the frame on the room, but the room
 * still swims in dark fill: the dialog camera paints '#1b1410' behind a room that was sized
 * from the floor picture alone, so the props above the floor are cropped and everything the
 * room does not cover is a dark slab, while the card next to it is still semi-transparent and
 * stretched to the room's height. This work order replaces those dark spaces with a slate
 * backdrop tight around the room and a quieter card.
 *
 * This file IS the contract for the green stage. It names the pure helpers, their signature
 * and their exact numbers, because the numbers are the whole point (a 16 px margin round the
 * room, the room's own bounds, not its floor's):
 *
 *   ../src/interiors.js
 *     ROOM_BACKDROP = '#9fb3b8' — the slate the dialog camera paints round the room.
 *     roomBounds(images) -> { x, y, w, h } | null
 *        the union of the drawn rects of a room's images, in world px. Each image is read as
 *        x, y, width, height (frame size, not display size) and originX, originY (missing
 *        origins count as 0): rect x = image.x - originX * width, same for y. No images, or
 *        images with no positive size, give null.
 *     dialogSpace(bounds, zoom) -> { w, h }
 *        the CSS size of the `.house-room` box: the room's bounds at `zoom` plus a 16 px
 *        margin on every side, i.e. w = bounds.w * zoom + 32 and h = bounds.h * zoom + 32,
 *        rounded to whole px.
 *     dialogFrame(bounds, zoom) -> { x, y, w, h }
 *        the camera viewport inside that box: { x: 16, y: 16, w: bounds.w * zoom,
 *        h: bounds.h * zoom }, rounded to whole px — the frame's edges are the margin.
 *     dialogZoom(box, room) stays as it is (GUL-2954).
 *
 *   ../src/house-dialog.js
 *     imports ROOM_BACKDROP, roomBounds, dialogSpace and dialogFrame from './interiors.js';
 *     the second camera paints ROOM_BACKDROP (never a dark literal); update() measures the
 *     room with roomBounds(), resizes `.house-room` from dialogSpace() and sets the camera
 *     viewport from dialogFrame() — the room is no longer sized from floor.width alone.
 *
 *   ../index.html (parsed as text, unconditional rules only)
 *     `.house-room`  paints no fill of its own: the slate backdrop and the frame show through.
 *     `#house-card`  is opaque (no alpha) and as tall as its content, not stretched to the room.
 *     `.house-backdrop` dims the town behind with a translucent fill.
 *
 * Pure text and pure data only: no Phaser, no DOM, no $HOME and no path outside the repo, so
 * the checks answer the same on the M1 Air and in CI.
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

// ---------------------------------------------------------------------------
// CSS helpers: the unconditional rules of index.html, no browser and no DOM
// ---------------------------------------------------------------------------

/** The concatenated text of every `<style>` block, without CSS comments. */
function styleText(html) {
  const blocks = [];
  const re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let match;
  while ((match = re.exec(html))) blocks.push(match[1]);
  return blocks.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Drop at-rule blocks (`@media`, `@keyframes`, ...), keeping only rules that apply always. */
function stripAtRules(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const at = css.indexOf('@', i);
    if (at < 0) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, at);
    const open = css.indexOf('{', at);
    if (open < 0) break;
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth += 1;
      else if (css[j] === '}') depth -= 1;
      j += 1;
    }
    i = j;
  }
  return out;
}

/** The declaration text of every unconditional rule whose selector list contains `wanted`. */
function rulesFor(css, wanted) {
  const found = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(css))) {
    const selectors = match[1].split(',').map((part) => part.trim());
    if (selectors.includes(wanted)) found.push(match[2]);
  }
  return found.join(';');
}

/** A property -> value map of one rule body (the first declaration of a property wins). */
function declarations(text) {
  const map = new Map();
  for (const part of text.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const value = part.slice(colon + 1).trim();
    if (prop && !map.has(prop)) map.set(prop, value);
  }
  return map;
}

/** The alpha channel (0..1) of a CSS colour value, null when the value is not a colour. */
function alphaOf(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return null;
  if (/^(none|transparent|initial|unset|inherit|currentcolor)$/.test(text)) return 0;
  const hex = /^#([0-9a-f]{3,8})$/i.exec(text);
  if (hex) {
    const digits = hex[1];
    if (digits.length === 4) return parseInt(digits[3], 16) / 15;
    if (digits.length === 8) return parseInt(digits.slice(6, 8), 16) / 255;
    if (digits.length === 3 || digits.length === 6) return 1;
    return null;
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(text);
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 4) return 1;
    const a = parts[3];
    return a.endsWith('%') ? Number.parseFloat(a) / 100 : Number.parseFloat(a);
  }
  return null;
}

/** A source file without its comments, so a note about an old value is not a use of it. */
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** The background a rule paints (its alpha), or null when it paints no fill at all. */
function paintedBackground(decls) {
  const value = decls.get('background') ?? decls.get('background-color') ?? '';
  const alpha = alphaOf(value);
  if (alpha === null || alpha === 0) return { value: value.trim(), alpha: 0 };
  return { value: value.trim(), alpha };
}

// ---------------------------------------------------------------------------
// FRAME AC-1 — the room's bounds, the dialog space and the camera frame agree
// ---------------------------------------------------------------------------

test('FRAME AC-1: the room box fits the room bounds at the dialog zoom plus a 16 px margin, on a slate backdrop', async () => {
  const mod = await import('../src/interiors.js');

  // The slate the dialog camera paints around the room (AC-2 wires it in house-dialog.js).
  assert.equal(
    mod.ROOM_BACKDROP,
    '#9fb3b8',
    `interiors.js exports ROOM_BACKDROP = ${JSON.stringify(mod.ROOM_BACKDROP)}, expected '#9fb3b8': the slate the dialog paints round the room`,
  );

  assert.equal(
    typeof mod.roomBounds,
    'function',
    'interiors.js does not export roomBounds(images): the dialog cannot fit the room to what the room actually draws',
  );
  assert.equal(
    typeof mod.dialogSpace,
    'function',
    'interiors.js does not export dialogSpace(bounds, zoom): the dialog box cannot be sized from the room bounds',
  );
  assert.equal(
    typeof mod.dialogFrame,
    'function',
    'interiors.js does not export dialogFrame(bounds, zoom): the camera cannot be framed with a margin round the room',
  );

  // The room as town-view.drawRooms() builds it: a floor anchored at its top-left, and a
  // prop anchored at the bottom centre of its footprint, standing above the floor's top edge.
  const images = [
    { x: 100, y: 200, width: 288, height: 180, originX: 0, originY: 0 }, // floor: 100,200 .. 388,380
    { x: 180, y: 205, width: 32, height: 64, originX: 0.5, originY: 1 }, // prop:  164,141 .. 196,205
  ];
  const bounds = mod.roomBounds(images);
  assert.deepEqual(
    bounds,
    { x: 100, y: 141, w: 288, h: 239 },
    `roomBounds(floor + a prop standing above it) is ${JSON.stringify(bounds)}, expected { x: 100, y: 141, w: 288, h: 239 }: the frame must hold the whole room, not just the floor picture`,
  );

  const missingOrigins = mod.roomBounds([{ x: 10, y: 20, width: 30, height: 40 }]);
  assert.deepEqual(
    missingOrigins,
    { x: 10, y: 20, w: 30, h: 40 },
    `roomBounds of an image without originX/originY is ${JSON.stringify(missingOrigins)}, expected { x: 10, y: 20, w: 30, h: 40 }: a missing origin counts as 0`,
  );

  for (const [label, value] of [
    ['roomBounds([])', mod.roomBounds([])],
    ['roomBounds(null)', mod.roomBounds(null)],
    ['roomBounds([{ width: 0, height: 0 }])', mod.roomBounds([{ x: 0, y: 0, width: 0, height: 0, originX: 0, originY: 0 }])],
  ]) {
    assert.ok(
      value === null || !(value.w > 0) || !(value.h > 0),
      `${label} is ${JSON.stringify(value)}, expected null (or an empty box): a room that draws nothing has no bounds`,
    );
  }

  // The box: the room's bounds at the dialog zoom, 16 px of margin on every side.
  assert.deepEqual(
    mod.dialogSpace(bounds, 2),
    { w: 608, h: 510 },
    `dialogSpace(bounds, 2) is ${JSON.stringify(mod.dialogSpace(bounds, 2))}, expected { w: 608, h: 510 }: 288*2+32 by 239*2+32, a 16 px margin on every side`,
  );
  assert.deepEqual(
    mod.dialogSpace(bounds, 1),
    { w: 320, h: 271 },
    `dialogSpace(bounds, 1) is ${JSON.stringify(mod.dialogSpace(bounds, 1))}, expected { w: 320, h: 271 }: 288+32 by 239+32`,
  );

  // The camera viewport inside that box: the room at the zoom, inset by the 16 px margin.
  assert.deepEqual(
    mod.dialogFrame(bounds, 2),
    { x: 16, y: 16, w: 576, h: 478 },
    `dialogFrame(bounds, 2) is ${JSON.stringify(mod.dialogFrame(bounds, 2))}, expected { x: 16, y: 16, w: 576, h: 478 }: the slate margin is the gap between the box and the camera`,
  );
  assert.deepEqual(
    mod.dialogFrame(bounds, 1),
    { x: 16, y: 16, w: 288, h: 239 },
    `dialogFrame(bounds, 1) is ${JSON.stringify(mod.dialogFrame(bounds, 1))}, expected { x: 16, y: 16, w: 288, h: 239 }: at zoom 1 the room is its own size`,
  );

  // The two helpers describe the same box: the frame plus the margin on both sides is the space.
  for (const zoom of [1, 2]) {
    const space = mod.dialogSpace(bounds, zoom);
    const frame = mod.dialogFrame(bounds, zoom);
    assert.equal(
      frame.w + 2 * frame.x,
      space.w,
      `dialogFrame(bounds, ${zoom}).w + 2*16 is ${frame.w + 2 * frame.x}, dialogSpace(bounds, ${zoom}).w is ${space.w}: the camera frame is not the box minus its margin`,
    );
    assert.equal(
      frame.h + 2 * frame.y,
      space.h,
      `dialogFrame(bounds, ${zoom}).h + 2*16 is ${frame.h + 2 * frame.y}, dialogSpace(bounds, ${zoom}).h is ${space.h}: the camera frame is not the box minus its margin`,
    );
  }
});

// ---------------------------------------------------------------------------
// FRAME AC-2 — no dark fill round the room
// ---------------------------------------------------------------------------

test('FRAME AC-2: no dark fill round the room: slate camera, frameless canvas, opaque content-high card, dimmed town', () => {
  const dialog = readSource('house-dialog.js', 'the house dialog module (frontend/v3/src/house-dialog.js)');
  const code = stripComments(dialog);

  // 1. The dialog camera paints the slate backdrop from interiors.js, never a dark literal.
  assert.ok(
    /import\s*\{[^}]*\bROOM_BACKDROP\b[^}]*\}\s*from\s*'\.\/interiors\.js'/.test(dialog),
    'house-dialog.js does not import ROOM_BACKDROP from ./interiors.js: the camera still paints its own colour',
  );
  assert.ok(
    /setBackgroundColor\(\s*ROOM_BACKDROP\s*\)/.test(dialog),
    'house-dialog.js does not call setBackgroundColor(ROOM_BACKDROP): the dark fill round the room is still there',
  );
  assert.ok(
    !/#1b1410/i.test(code),
    "house-dialog.js still uses '#1b1410': the dark fill round the room must be gone",
  );

  // 2. The room box and the camera viewport are derived from the room's bounds, not the floor.
  for (const needle of ['roomBounds(', 'dialogSpace(', 'dialogFrame(']) {
    assert.ok(
      dialog.includes(needle),
      `house-dialog.js does not call ${needle}: the room box is not fitted to the room's bounds with a 16 px margin`,
    );
  }
  assert.ok(
    !code.includes('floor.width') && !code.includes('floor.height'),
    'house-dialog.js still sizes the dialog from floor.width/floor.height: the frame crops every prop that stands above the floor',
  );
  assert.ok(
    /style\.(width|setProperty\(\s*['"]width)/.test(dialog) && /style\.(height|setProperty\(\s*['"]height)/.test(dialog),
    'house-dialog.js never sets .house-room width/height: the box cannot be the room at the dialog zoom plus a 16 px margin',
  );
  assert.ok(
    dialog.includes('setViewport('),
    'house-dialog.js no longer calls setViewport(): the camera is not framed on the room',
  );

  // 3. The CSS: no fill in the room canvas, an opaque content-high card, a dimmed town.
  const html = readIndex();
  const css = stripAtRules(styleText(html));

  const roomText = rulesFor(css, '.house-room');
  assert.ok(roomText.length > 0, 'frontend/v3/index.html has no `.house-room { ... }` rule');
  const roomFill = paintedBackground(declarations(roomText));
  assert.ok(
    roomFill === null || roomFill.alpha === 0,
    `\`.house-room\` paints a fill (${JSON.stringify(roomFill && roomFill.value)}): the room canvas must stay empty so the slate backdrop shows round the room`,
  );

  const cardText = rulesFor(css, '#house-card');
  assert.ok(cardText.length > 0, 'frontend/v3/index.html has no `#house-card { ... }` rule');
  const card = declarations(cardText);
  const cardFill = paintedBackground(card);
  assert.ok(cardFill, '`#house-card` paints no background: the card is not a panel at all');
  assert.ok(
    cardFill.alpha >= 1,
    `\`#house-card\` background ${JSON.stringify(cardFill.value)} is not opaque (alpha ${cardFill.alpha}): the room's slate backdrop shows through the card`,
  );

  const box = declarations(rulesFor(css, '.house-box'));
  const boxAlign = (box.get('align-items') ?? '').trim().toLowerCase();
  const cardAlign = (card.get('align-self') ?? '').trim().toLowerCase();
  const cardHeight = (card.get('height') ?? card.get('block-size') ?? '').trim().toLowerCase();
  const contentHigh =
    /^(max-content|fit-content|fit-content\(.*\))$/.test(cardHeight) ||
    (cardAlign !== '' && !/^(auto|stretch)$/.test(cardAlign)) ||
    (boxAlign !== '' && !/^(normal|stretch)$/.test(boxAlign));
  assert.ok(
    contentHigh,
    `#house-card is stretched to the room's height (box align-items: ${JSON.stringify(boxAlign || 'stretch')}, card align-self: ${JSON.stringify(cardAlign || 'auto')}, height: ${JSON.stringify(cardHeight || 'auto')}): the card must be only as tall as its content`,
  );

  const backdropText = rulesFor(css, '.house-backdrop');
  assert.ok(backdropText.length > 0, 'frontend/v3/index.html has no `.house-backdrop { ... }` rule');
  const backdrop = paintedBackground(declarations(backdropText));
  assert.ok(
    backdrop !== null && backdrop.alpha > 0 && backdrop.alpha < 0.9,
    `.house-backdrop background is ${JSON.stringify(backdrop && backdrop.value)}, expected a translucent dark fill (alpha above 0 and below 0.9): the town behind the dialog is not dimmed`,
  );
});
