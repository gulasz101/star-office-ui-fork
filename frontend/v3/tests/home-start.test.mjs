// GUL-3157 red stage: an idle agent found on page load is already at home.
//
// The contract, from the work order's spec document:
//   ../src/town-life.js       : startTile(zones, { arrive = true, zone = null }) — an arriving
//                               agent starts at its door, an agent found on page load on its
//                               current target's zone (rest is its home tile), and an agent
//                               with no target at its desk. Returns one of the objects in
//                               `zones`, never a copy.
//   ../src/town-view.js       : addOffice/makeResident take the target's zone and start the
//                               character at startTile(resident.zones, { arrive, zone }).
//   ../src/main.js            : apply() hands the feed target's zone to office().
//   ../../../scripts/v3/...   : the interior browser check budgets the walk home from the real
//                               path length, prints the right path, and proves in step 4b that
//                               the resident is drawn in its house dialog.
//
// Everything is read from this repo through import.meta.url (nothing host-specific), so the
// checks give the same answer on the M1 Air and in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as townLife from '../src/town-life.js';

const { startTile } = townLife;

const source = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const TOWN_VIEW = () => source('../src/town-view.js');
const MAIN = () => source('../src/main.js');
const CHECK = () => source('../../../scripts/v3/interior_browser_check.py');
const CHARACTER = () => source('../src/character.js');

const ZONES = {
  entry: { tx: 1, ty: 2 },
  rest: { tx: 3, ty: 4 },
  work: { tx: 5, ty: 6, sit: true },
  wait: { tx: 7, ty: 8 },
};

// ---------------------------------------------------------------------------------------
// AC-1: the pure function
// ---------------------------------------------------------------------------------------

test('HOME START AC-1: a resident starts on its target\'s zone', () => {
  assert.equal(typeof startTile, 'function', 'town-life.js exports startTile');

  // arriving agents walk in from the door, whatever the feed says they are doing
  assert.equal(startTile(ZONES, { arrive: true, zone: 'rest' }), ZONES.entry, 'arriving: the door, not the target');
  assert.equal(startTile(ZONES), ZONES.entry, 'arriving by default: the door');

  // found on page load: the zone of the current target, the same object, not a copy
  assert.equal(startTile(ZONES, { arrive: false, zone: 'rest' }), ZONES.rest, 'idle or asleep: already at home');
  assert.equal(startTile(ZONES, { arrive: false, zone: 'wait' }), ZONES.wait, 'at the coffee: the wait spot');
  assert.equal(startTile(ZONES, { arrive: false, zone: 'work' }), ZONES.work, 'typing: the desk seat');

  // no usable target: the desk
  assert.equal(startTile(ZONES, { arrive: false }), ZONES.work, 'no target: the desk');
  assert.equal(startTile(ZONES, { arrive: false, zone: null }), ZONES.work, 'null target zone: the desk');
  assert.equal(startTile(ZONES, { arrive: false, zone: 'nowhere' }), ZONES.work, 'unknown zone name: the desk');
});

// ---------------------------------------------------------------------------------------
// AC-2: the town and the feed use it
// ---------------------------------------------------------------------------------------

test('HOME START AC-2: the town and the feed use startTile', () => {
  const view = TOWN_VIEW();
  assert.ok(
    view.includes('startTile(resident.zones, { arrive, zone })'),
    'town-view.js starts the character at startTile(resident.zones, { arrive, zone })',
  );
  assert.ok(
    view.includes('addOffice(agentId, { arrive = true, zone = null } = {})'),
    'town-view.js addOffice takes the target zone (addOffice(agentId, { arrive = true, zone = null } = {}))',
  );
  assert.ok(
    !view.includes('arrive ? resident.zones.entry : resident.zones.work'),
    'town-view.js no longer starts every non-arriving resident at its cowork desk',
  );
  const lifeImport = view.match(/import\s*\{([^}]*)\}\s*from\s*'\.\/town-life\.js'/);
  assert.ok(lifeImport, "town-view.js imports from './town-life.js'");
  assert.ok(
    lifeImport[1].split(',').map((n) => n.trim()).includes('startTile'),
    `the './town-life.js' import names startTile (it names: ${lifeImport[1].trim()})`,
  );

  const main = MAIN();
  assert.ok(
    main.includes('this.office(agent, !at || now - at < 120_000, target.zone)'),
    "main.js passes the feed target's zone: office(agent, !at || now - at < 120_000, target.zone)",
  );
  assert.ok(
    main.includes('addOffice(agent, { arrive, zone })'),
    'main.js hands the zone to the town: building.addOffice(agent, { arrive, zone })',
  );
});

// ---------------------------------------------------------------------------------------
// AC-3: the browser check's walk budget, path diagnostic and step 4b
// ---------------------------------------------------------------------------------------

test('HOME START AC-3: the interior check walks on a real budget and looks in the room', () => {
  const check = CHECK();
  const character = CHARACTER();

  // the budget is derived from the path length, in the same tile time the character steps at
  assert.ok(check.includes('HOME_STEP_S = 0.23'), 'the check defines HOME_STEP_S = 0.23 (one tile of walk)');
  assert.ok(
    character.includes('const STEP_MS = 230;'),
    'character.js still walks one tile in STEP_MS = 230, so HOME_STEP_S agrees with it',
  );
  assert.ok(check.includes('steps * HOME_STEP_S * 1.5 + 5'), 'the walk deadline grows with the path length');
  assert.ok(check.includes('has no path home'), 'a resident with no path home fails step 4 with a clear message');

  // the path diagnostic aims at the absolute town tile, the same one `target` reports
  const start = check.indexOf('path: (() => {');
  const end = start === -1 ? -1 : check.indexOf('})(),', start);
  assert.ok(start !== -1 && end > start, 'READ_HOUSES still has its path diagnostic');
  const pathFn = check.slice(start, end);
  assert.ok(
    pathFn.includes('r.plot.house.x + home.tile.tx'),
    'the path diagnostic measures to the absolute tile (r.plot.house.x + home.tile.tx), not the room tile',
  );
  assert.ok(
    !check.includes('const goal = home && home.tile;'),
    'the path diagnostic no longer aims at the room-local tile',
  );

  // step 4b: the resident is drawn in the house dialog, not just standing on the tile
  assert.ok(check.includes('4b'), 'the check has a step 4b');
  assert.ok(check.includes('is not drawn in the dialog room'), 'step 4b fails when the resident is not drawn in the room');
  assert.ok(check.includes('step 4b ok'), 'step 4b prints its own ok line');
});
