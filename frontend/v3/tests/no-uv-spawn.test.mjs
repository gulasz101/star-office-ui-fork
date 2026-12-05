// GUL-2831 red stage: the renderer test suite must run the project's own Python, never `uv`.
//
// `house-sprites.test.mjs` (W1 AC-2) shells out to `scripts/v3/publish_town_art.py --check`.
// It used to do that with `execFileSync('uv', ['run', 'python', ...])`, and the docker-image
// CI image has no `uv`: master went red on image builds while the gate stayed green on the Air.
// The publisher is stdlib-only, so the rule is plain:
//
//   * no file in frontend/v3/tests spawns `uv` at all;
//   * `house-sprites.test.mjs` resolves its interpreter to `.venv/bin/python` when that file
//     exists (a `uv sync` checkout) and to `python3` otherwise (CI, the docker image);
//   * that resolved interpreter — not a hardcoded command — is what runs the publisher.
//
// Everything here is source text from this directory plus the repo it lives in, so the check
// gives the same answer on the M1 Air and on a Linux runner with a fresh checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const testsDir = fileURLToPath(new URL('.', import.meta.url));
const HOUSE_SPRITES = 'house-sprites.test.mjs';

// drop whole-line `//` comments and `/* ... */` blocks; the code stays untouched
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

// every `execFileSync('cmd', ...)` / `execSync` / `spawnSync` / `spawn` whose command is a
// plain string literal — the shape that hardcodes a binary instead of resolving one
function literalSpawns(code) {
  const found = [];
  const re = /\b(execFileSync|execSync|spawnSync|spawn)\s*\(\s*(['"`])([^'"`]*)\2/g;
  let match;
  while ((match = re.exec(code)) !== null) {
    found.push({ fn: match[1], command: match[3] });
  }
  return found;
}

// the source text around `needle`, wide enough to hold the guard that produces it
function around(code, needle, before = 200, after = 200) {
  const at = code.indexOf(needle);
  return at < 0 ? '' : code.slice(Math.max(0, at - before), at + after);
}

test('GUL-2831 AC-1: renderer tests run the project python, never uv', () => {
  const files = readdirSync(testsDir).filter((name) => name.endsWith('.test.mjs')).sort();
  assert.ok(files.length > 0, `${testsDir} holds *.test.mjs files`);

  // 1. nothing under frontend/v3/tests spawns uv
  const uvSpawns = [];
  for (const file of files) {
    const code = stripComments(readFileSync(join(testsDir, file), 'utf8'));
    for (const { fn, command } of literalSpawns(code)) {
      if (command === 'uv' || command.startsWith('uv ')) {
        uvSpawns.push(`${file}: ${fn}(${JSON.stringify(command)}, ...)`);
      }
    }
  }
  assert.deepEqual(uvSpawns, [],
    'no renderer test spawns uv (CI has no uv); offenders:\n' + uvSpawns.join('\n'));

  const house = stripComments(readFileSync(join(testsDir, HOUSE_SPRITES), 'utf8'));

  // 2. the publisher check is still run, through the resolved interpreter rather than a name
  assert.ok(house.includes('publish_town_art.py'),
    `${HOUSE_SPRITES} still runs scripts/v3/publish_town_art.py --check (W1 AC-2)`);
  const hardcoded = literalSpawns(house)
    .filter(({ command }) => command !== 'git')
    .map(({ fn, command }) => `${fn}(${JSON.stringify(command)}, ...)`);
  assert.deepEqual(hardcoded, [],
    `${HOUSE_SPRITES} spawns git by name only; the Python command is resolved, not hardcoded:\n`
    + hardcoded.join('\n'));

  // 3. the resolution is `.venv/bin/python` when it exists, `python3` otherwise
  const venvAt = house.indexOf('.venv');
  assert.ok(venvAt >= 0, `${HOUSE_SPRITES} looks for the checkout's .venv Python`);
  assert.match(around(house, '.venv'), /\.venv[^\n]{0,40}python|python[^\n]{0,40}\.venv/,
    `${HOUSE_SPRITES} probes .venv/bin/python (the interpreter \`uv sync\` installs)`);
  assert.match(around(house, '.venv'), /existsSync/,
    `${HOUSE_SPRITES} only uses the .venv Python when it exists (existsSync)`);

  const fallbackAt = house.search(/['"`]python3['"`]/);
  assert.ok(fallbackAt >= 0,
    `${HOUSE_SPRITES} falls back to python3, the interpreter CI and the docker image have`);
  assert.ok(fallbackAt > venvAt,
    `${HOUSE_SPRITES} tests the .venv Python first and falls back to python3 after it`);
});
