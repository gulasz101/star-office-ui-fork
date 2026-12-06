// GUL-2876 red stage (C): agents sit at their desks. This file is the contract for the green
// stage — the names and rulings below come from the work order's spec document:
//
//   ../src/town-life.js : townZones(layout, i).work carries sit: true and face 'up' (desks
//                         0..23 and 32..39, seat below the desk) or 'down' (desks 24..31,
//                         whose seat is above the desk)
//   ../src/town-life.js or ../src/character.js : SIT_POSE = { dropPx: 4, cropPx: 10 }
//   ../src/character.js : AgentCharacter sits on arrival at a seated zone (faces it, the sprite
//                         drops SIT_POSE.dropPx, the bottom SIT_POSE.cropPx of its frame are
//                         cropped, the work animation plays), stays seated while the work goes
//                         on, and stands back up before its first step to another zone.
//
// Pure data plus a fake Phaser scene: no browser, no assets, nothing host-specific, so the
// checks give the same answer on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';

import { layoutTown } from '../src/town.js';
import * as townLife from '../src/town-life.js';
import * as characterModule from '../src/character.js';
import { CHAR_H, CHAR_W } from '../src/config.js';

const { townZones } = townLife;
const { AgentCharacter } = characterModule;
// AC-1 does not say which of the two allowed modules owns it; accept either.
const SIT_POSE = characterModule.SIT_POSE ?? townLife.SIT_POSE;

const AGENTS = Array.from({ length: 40 }, (_, i) => ({ name: `agent-${i}`, room: null }));
const ZONES = ['entry', 'rest', 'work', 'wait', 'ops', 'build', 'read'];

// A work zone keeps the { tx, ty } shape character.js walks on, and gains the seat markers.
const zoneTile = (zone, what) => {
  assert.ok(zone && typeof zone === 'object', `${what} is a zone object`);
  assert.ok(
    Number.isFinite(zone.tx) && Number.isFinite(zone.ty),
    `${what} has a tile in tx/ty (${JSON.stringify(zone)})`,
  );
  return [zone.tx, zone.ty];
};

// ---------------------------------------------------------------------------------------
// a Phaser stand-in: only what the character asks of a scene
// ---------------------------------------------------------------------------------------

function makeSprite(x, y, key, frame) {
  return {
    x, y, key, frame,
    width: CHAR_W, height: CHAR_H, displayWidth: CHAR_W, displayHeight: CHAR_H,
    crop: null, depth: 0, visible: true,
    anims: {
      played: null,
      play(k) { this.played = k; },
    },
    setOrigin() { return this; },
    setDepth(d) { this.depth = d; return this; },
    setVisible(v) { this.visible = v; return this; },
    setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
    setCrop(cx, cy, cw, ch) { this.crop = { x: cx, y: cy, width: cw, height: ch }; return this; },
    clearCrop() { this.crop = null; return this; },
  };
}

function makeText() {
  return {
    x: 0, y: 0, text: '', width: 12, height: 10, alpha: 1, visible: true,
    setOrigin() { return this; },
    setText(t) { this.text = String(t); return this; },
    setVisible(v) { this.visible = v; return this; },
    setPosition(x, y) { this.x = x; this.y = y; return this; },
    setDepth() { return this; },
  };
}

function makeGraphics() {
  const g = { visible: true, x: 0, y: 0 };
  for (const name of [
    'clear', 'setPosition', 'setDepth', 'setVisible', 'fillStyle', 'lineStyle',
    'fillRoundedRect', 'strokeRoundedRect', 'fillTriangle', 'lineBetween',
  ]) g[name] = () => g;
  return g;
}

function makeScene() {
  const pending = []; // the movements: tweens that call back when they finish
  const history = []; // the sprite y of every movement, in the order it ran
  const scene = {
    anims: {
      keys: new Set(),
      exists(k) { return this.keys.has(k); },
      create(cfg) { this.keys.add(cfg.key); },
    },
    tweens: {
      pending,
      history,
      add(cfg) {
        if (typeof cfg.onComplete === 'function') pending.push(cfg);
        return cfg;
      },
    },
    events: {
      handlers: {},
      on(name, fn, ctx) { (this.handlers[name] ||= []).push([fn, ctx]); },
      off() {},
    },
    add: {
      sprite: makeSprite,
      text: () => makeText(),
      graphics: () => makeGraphics(),
    },
    make: { graphics: () => makeGraphics() },
    textures: { exists: () => true, get: () => ({ add() {} }) },
  };
  return scene;
}

// Run the queued movements, oldest first, `upto` of them at most. Returns the y history.
function flush(scene, { upto = Infinity, steps = 500 } = {}) {
  let n = 0;
  while (scene.tweens.pending.length && n < upto) {
    assert.ok(++n <= steps, 'the character settles (the tween queue does not loop)');
    const t = scene.tweens.pending.shift();
    if (t.targets) {
      if (typeof t.x === 'number') t.targets.x = t.x;
      if (typeof t.y === 'number') t.targets.y = t.y;
    }
    scene.tweens.history.push(t.targets.y);
    t.onComplete();
  }
  return scene.tweens.history;
}

// How much of the frame is on screen: a crop shrinks it, otherwise its drawn height counts.
const visibleHeight = (sprite) => (sprite.crop ? sprite.crop.height : sprite.displayHeight);

// An office whose walk is one straight Manhattan path; `zones` is whatever the test needs.
function makeOffice(scene, zones) {
  return {
    scene,
    zones,
    tileToWorld: (tx, ty) => ({ x: (tx - ty) * 16, y: (tx + ty) * 8 }),
    path(from, to) {
      const [x0, y0] = from;
      const [x1, y1] = to;
      const out = [[x0, y0]];
      let x = x0;
      let y = y0;
      while (x !== x1) { x += Math.sign(x1 - x); out.push([x, y]); }
      while (y !== y1) { y += Math.sign(y1 - y); out.push([x, y]); }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------

test('C AC-1: every resident works at its desk seat, marked sit: true and facing the desk', () => {
  assert.ok(SIT_POSE && typeof SIT_POSE === 'object', 'SIT_POSE is exported (town-life.js or character.js)');
  assert.equal(SIT_POSE.dropPx, 4, 'SIT_POSE.dropPx is 4');
  assert.equal(SIT_POSE.cropPx, 10, 'SIT_POSE.cropPx is 10');

  for (const n of [1, 2, 8, 24, 32, 40]) {
    const layout = layoutTown(AGENTS.slice(0, n));
    for (let i = 0; i < n; i++) {
      const at = `n=${n} agent ${i}`;
      const desk = layout.desks[i];
      const zones = townZones(layout, i);
      assert.deepEqual(Object.keys(zones).sort(), [...ZONES].sort(), `${at}: still exactly the 7 zones`);

      const work = zones.work;
      assert.deepEqual(zoneTile(work, `${at}.work`), [desk.seat.tx, desk.seat.ty], `${at}: work is desk ${i}'s seat`);
      assert.equal(work.sit, true, `${at}: work is a seated zone (sit: true)`);

      // the seat below the desk means facing up the screen; desks 24..31 sit above their desk
      const want = desk.seat.ty < desk.ty ? 'down' : 'up';
      assert.equal(work.face, want, `${at}: faces its desk (${want})`);
      if (i >= 24 && i < 32) assert.equal(work.face, 'down', `${at}: annex desks 24..31 face down`);
      else if (i < 32) assert.equal(work.face, 'up', `${at}: block desks 0..23 face up`);

      for (const name of ZONES) {
        const zone = zones[name];
        zoneTile(zone, `${at}.${name}`);
        if (name === 'work') continue;
        assert.notEqual(zone.sit, true, `${at}.${name} is not a seated zone`);
      }
    }
  }
});

test('C AC-2: a character sits down on arrival, stays seated through more work, and stands up before leaving', () => {
  assert.ok(
    SIT_POSE && Number.isFinite(SIT_POSE.dropPx) && Number.isFinite(SIT_POSE.cropPx),
    'SIT_POSE is exported with dropPx and cropPx (AC-1 checks the values)',
  );

  const SEAT = { tx: 2, ty: 2 };
  const HOME = { tx: 0, ty: 0 };
  const scene = makeScene();
  const office = makeOffice(scene, {
    work: { tx: SEAT.tx, ty: SEAT.ty, sit: true, face: 'up' },
    rest: { tx: HOME.tx, ty: HOME.ty },
    plain: { tx: SEAT.tx, ty: SEAT.ty }, // the same tile without a seat: the standing feet y
  });

  // Where the feet are when standing on the desk tile: walk there without a seat.
  const stander = new AgentCharacter(office, {
    agentId: 'stander', sheetKey: 'sheet-stand', start: { tx: 0, ty: 0 },
  });
  stander.do({ zone: 'plain', activity: 'typing' });
  flush(scene);
  const standingY = stander.sprite.y;

  // Walk to the same tile on a seated zone: it sits down on arrival.
  const sitter = new AgentCharacter(office, {
    agentId: 'sitter', sheetKey: 'sheet-sit', start: { tx: 0, ty: 0 },
  });
  sitter.do({ zone: 'work', activity: 'typing' });
  flush(scene);

  assert.ok(sitter.seated, 'sits down on arrival at the desk seat');
  assert.equal(sitter.facing, 'up', 'faces its desk (up)');
  assert.equal(
    sitter.sprite.y - standingY,
    SIT_POSE.dropPx,
    `sits ${SIT_POSE.dropPx} px lower than standing on the same tile`,
  );
  assert.equal(
    visibleHeight(sitter.sprite),
    CHAR_H - SIT_POSE.cropPx,
    `the bottom ${SIT_POSE.cropPx} px of the ${CHAR_H} px frame are cropped`,
  );
  if (sitter.sprite.crop) {
    assert.equal(sitter.sprite.crop.y, 0, 'the crop starts at the top of the frame (the legs go)');
  }
  assert.equal(sitter.anim, 'work', 'plays the work animation while seated');
  assert.equal(sitter.sprite.anims.played, 'sheet-sit-work-up', 'the work animation faces the desk');

  // More work in the same place: no stand-up, no second sit, the seated pose stays.
  scene.tweens.history.length = 0;
  const seatedY = sitter.sprite.y;
  sitter.do({ zone: 'work', activity: 'typing', bubble: 'still typing' });
  flush(scene);
  assert.ok(sitter.seated, 'stays seated for more work at the same desk');
  assert.equal(sitter.sprite.y, seatedY, 'more work does not move the seated sprite');
  assert.equal(visibleHeight(sitter.sprite), CHAR_H - SIT_POSE.cropPx, 'the cropped legs stay cropped');
  for (const y of scene.tweens.history) {
    assert.ok(y >= seatedY - 0.001, `stays seated: a movement took the sprite back up to ${y}`);
  }

  // Leaving: on its feet before the first step to another zone.
  scene.tweens.history.length = 0;
  sitter.do({ zone: 'rest', activity: 'leaving' });
  const alreadyUp =
    !sitter.seated &&
    Math.abs(sitter.sprite.y - standingY) < 0.001 &&
    visibleHeight(sitter.sprite) === CHAR_H;
  if (!alreadyUp) {
    flush(scene, { upto: 1 });
    assert.equal(sitter.tile.x, SEAT.tx, 'does not take a step before standing up (x)');
    assert.equal(sitter.tile.y, SEAT.ty, 'does not take a step before standing up (y)');
    assert.ok(!sitter.seated, 'stands up before its first step to another zone');
    assert.equal(sitter.sprite.y, standingY, 'the first move is the stand-up, back to the standing feet y');
    assert.equal(visibleHeight(sitter.sprite), CHAR_H, 'the seated crop is cleared when it stands up');
  }
  flush(scene);
  assert.ok(!sitter.seated, 'arrives standing, not seated');
  assert.equal(visibleHeight(sitter.sprite), CHAR_H, 'no crop outside a seat');
});
