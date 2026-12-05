// GUL-2825 red stage: no renderer test spawns `uv`.
//
// The `docker-image` CI job on master is red because the renderer tests are run inside the
// shipped image, and `house-sprites.test.mjs` shells out to
// `uv run python scripts/v3/publish_town_art.py --check`. That image has no `uv` (GUL-2349 put
// `uv` on the factory engine's PATH, not in the image), while `publish_town_art.py` is a
// stdlib-only script — `python3` is enough. This file is the contract for the fix:
//
//   no file under frontend/v3/tests may spawn a process whose command is `uv`
//   (use `python3` for the repo's Python scripts, the interpreter the gate already runs)
//
// Pure text scan: no Phaser, no browser, no network, nothing host-specific. The tests directory
// is found from this file's own URL, so the check gives the same answer on the M1 Air and in a
// CI checkout at another path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const testsDir = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

// The banned command, built from parts so this file's own source never contains the bare token
// it hunts for: only a spawn call site can make the scan fire.
const UV = ['u', 'v'].join('');

// every way a Node test can start a child process
const SPAWNERS = ['execFileSync', 'execFile', 'execSync', 'spawnSync', 'spawn', 'fork'];
const SPAWN_CALL = new RegExp(`\\b(?:${SPAWNERS.join('|')})\\s*\\(`, 'g');
const UV_WORD = new RegExp(`(^|[^A-Za-z0-9_])${UV}([^A-Za-z0-9_]|$)`);

// every test file under frontend/v3/tests, recursively
function testFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...testFiles(path));
    else if (/\.(mjs|cjs|js|ts)$/.test(entry.name)) found.push(path);
  }
  return found.sort();
}

// the source of one call's arguments, from its `(` to the matching `)`, so a multi-line call
// (command, args, then a `{ cwd, env }` options object) is read as one unit and a later
// statement is not swept in
function callArguments(text, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return text.slice(open + 1, Math.min(text.length, open + 500));
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

test('GUL-2767 AC-1: no renderer test spawns uv', () => {
  const files = testFiles(testsDir);

  // a scan that walks nothing must not pass: prove it saw the suite it is guarding
  assert.ok(files.length >= 20, `scanned ${files.length} test files under frontend/v3/tests`);
  assert.ok(files.some((f) => f.endsWith('house-sprites.test.mjs')),
    'the scanned set includes frontend/v3/tests/house-sprites.test.mjs');

  const offenders = [];
  let callsSeen = 0;

  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const call of text.matchAll(SPAWN_CALL)) {
      callsSeen += 1;
      const args = callArguments(text, call.index + call[0].length - 1);
      if (!UV_WORD.test(args)) continue;
      const said = args.replace(/\s+/g, ' ').trim().slice(0, 160);
      offenders.push(`${relative(repoRoot, file)}:${lineOf(text, call.index)} ${call[1] || call[0]}${said}`);
    }
  }

  // and prove the detector works: the suite does spawn git, python3 and node somewhere
  assert.ok(callsSeen >= 2,
    `found ${callsSeen} child-process call sites to inspect; the scanner found none`);

  assert.deepEqual(offenders, [],
    'no file under frontend/v3/tests spawns `uv` (the docker-image CI runs those tests without it):\n'
      + offenders.map((o) => `  - ${o}`).join('\n'));
});
