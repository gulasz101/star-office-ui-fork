/**
 * house-dialog-look.test.mjs — GUL-2976 red stage: the room in plain view, the card beside it.
 *
 * GUL-2954 opened a house into a dialog, but the dialog looked like one dark slab: the outer
 * `.house-box` painted the panel (#2a1c12ee) plus a border and a shadow, so the room sat inside
 * a box that also framed nothing in particular, and `#house-card` had no panel of its own. This
 * work order moves the panel to the card and the frame to the room, so the room is seen in
 * plain view and the card sits beside it as its own dark panel.
 *
 * It is a pure-CSS look, so this file reads `frontend/v3/index.html` as text and parses the
 * unconditional rules out of its `<style>` blocks. No browser, no DOM, no Phaser, no $HOME and
 * no path outside the repo: the answers are the same on the M1 Air and in CI.
 *
 * The contract this file pins down (all in frontend/v3/index.html):
 *   `.house-box`   : no background of its own and `width: max-content`, so the box shrinks to
 *                    the room and the card and the two sit side by side.
 *   `.house-room`  : the frame — a visible border (a border width above 0).
 *   `#house-card`  : the dark panel — a dark background and a border of its own.
 */
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const indexUrl = new URL('../index.html', import.meta.url);

function readIndex() {
  assert.ok(existsSync(indexUrl), 'frontend/v3/index.html is missing');
  return readFileSync(indexUrl, 'utf8');
}

/** The concatenated text of every `<style>` block, without CSS comments. */
function styleText(html) {
  const blocks = [];
  const re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let match;
  while ((match = re.exec(html))) blocks.push(match[1]);
  return blocks.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Drop at-rule blocks (`@media`, `@keyframes`, `@supports`, ...) wholesale, keeping only the
 * rules that apply everywhere. A mobile-only override must not decide what the dialog looks
 * like on a desktop screen.
 */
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

/** The background colour a rule paints, or null when it paints nothing. */
function paintedBackground(decls) {
  const value = decls.get('background') ?? decls.get('background-color') ?? '';
  const bare = value.trim().toLowerCase();
  if (!bare) return null;
  if (/^(none|transparent|initial|unset|inherit|currentcolor)$/.test(bare)) return null;
  const rgba = /^rgba?\(([^)]*)\)$/.exec(bare);
  if (rgba) {
    const parts = rgba[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (parts.length >= 4 && parts[3] === 0) return null;
  }
  return value.trim();
}

/** The largest border width a rule declares in px, 0 when it draws no border. */
function borderWidth(decls) {
  let widest = 0;
  for (const [prop, value] of decls) {
    if (!/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-width)?$/.test(prop)) continue;
    if (/^(none|hidden)$/i.test(value.trim())) continue;
    for (const width of value.matchAll(/(\d+(?:\.\d+)?)px/g)) {
      widest = Math.max(widest, Number(width[1]));
    }
    if (/\bthin\b/.test(value)) widest = Math.max(widest, 1);
    if (/\bmedium\b/.test(value)) widest = Math.max(widest, 3);
    if (/\bthick\b/.test(value)) widest = Math.max(widest, 5);
  }
  return widest;
}

/**
 * Relative luminance (0 dark .. 1 light) of the first colour in a CSS value. Whole-number
 * channels without alpha; any alpha at the end of a hex colour is ignored.
 */
function luminance(value) {
  const text = String(value).trim();
  let r;
  let g;
  let b;
  const hex = /^#([0-9a-f]{3,8})$/i.exec(text);
  const rgb = /^rgba?\(([^)]*)\)$/i.exec(text);
  if (hex) {
    const digits = hex[1];
    const size = digits.length === 3 || digits.length === 4 ? 1 : 2;
    const cut = (index) => parseInt(digits.slice(index * size, index * size + size).padEnd(size, digits[0]), 16);
    r = cut(0);
    g = cut(1);
    b = cut(2);
    if (size === 1) {
      r = (r * 16 + r) / 255;
      g = (g * 16 + g) / 255;
      b = (b * 16 + b) / 255;
    } else {
      r /= 255;
      g /= 255;
      b /= 255;
    }
  } else if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    [r, g, b] = [parts[0] / 255, parts[1] / 255, parts[2] / 255];
  } else {
    return 1;
  }
  const channel = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

// ---------------------------------------------------------------------------
// LOOK AC-1 — the box is bare, the room framed, the card the dark panel beside it
// ---------------------------------------------------------------------------

test('LOOK AC-1: the dialog box is bare, the room carries the frame, the card is the dark panel beside it', () => {
  const html = readIndex();
  const css = stripAtRules(styleText(html));

  const boxText = rulesFor(css, '.house-box');
  const roomText = rulesFor(css, '.house-room');
  const cardText = rulesFor(css, '#house-card');
  assert.ok(boxText.length > 0, 'frontend/v3/index.html has no `.house-box { ... }` rule: the dialog box has no look');
  assert.ok(roomText.length > 0, 'frontend/v3/index.html has no `.house-room { ... }` rule: the room has no look');
  assert.ok(cardText.length > 0, 'frontend/v3/index.html has no `#house-card { ... }` rule: the card has no look');

  const box = declarations(boxText);
  const room = declarations(roomText);
  const card = declarations(cardText);

  // Markup: the room and the card are siblings inside the box, room first, so a box that is
  // max-content wide puts the card beside the room instead of under it.
  const boxMarkup = /class="house-box"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/.exec(html);
  assert.ok(boxMarkup, 'frontend/v3/index.html has no `.house-box` element with a `.house-room` and a `#house-card` inside');
  const roomAt = boxMarkup[1].indexOf('class="house-room"');
  const cardAt = boxMarkup[1].indexOf('id="house-card"');
  assert.ok(roomAt >= 0, 'the `.house-box` element does not contain `.house-room`');
  assert.ok(cardAt >= 0, 'the `.house-box` element does not contain `#house-card`');
  assert.ok(roomAt < cardAt, 'the `#house-card` comes before `.house-room` in the markup: the card sits on the wrong side of the room');

  // 1. The dialog box has no background of its own: the town shows through around the room.
  const boxBackground = paintedBackground(box);
  assert.equal(
    boxBackground,
    null,
    `\`.house-box\` still paints a background (${JSON.stringify(boxBackground)}): the panel must move to \`#house-card\`, not wrap the whole dialog`,
  );

  // 2. The room has the frame.
  const roomFrame = borderWidth(room);
  assert.ok(
    roomFrame > 0,
    '`.house-room` declares no border width above 0: the room has no frame, the frame is still on the dialog box',
  );

  // 3. The card has the dark panel.
  const cardBackground = paintedBackground(card);
  assert.ok(
    cardBackground,
    '`#house-card` paints no background: the card is not a panel of its own, the dark panel is still on `.house-box`',
  );
  assert.ok(
    luminance(cardBackground) < 0.35,
    `\`#house-card\` background ${JSON.stringify(cardBackground)} is not a dark panel (relative luminance ${luminance(cardBackground).toFixed(2)}, expected below 0.35)`,
  );
  const cardFrame = borderWidth(card);
  assert.ok(
    cardFrame > 0,
    '`#house-card` declares no border width above 0: the dark panel has no edge of its own',
  );

  // 4. The box is max-content wide, so the card sits beside the room.
  const width = box.get('width') ?? box.get('inline-size') ?? '';
  assert.match(
    width,
    /max-content/,
    `\`.house-box\` width is ${JSON.stringify(width)}, expected \`max-content\`: a stretched box keeps the card away from the room instead of beside it`,
  );
});
