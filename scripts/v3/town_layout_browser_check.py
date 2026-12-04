#!/usr/bin/env python3
"""Town layout browser check (GUL-2612 AC-9): does the page really show the planned town?

The Node tests prove the layout arithmetic and the tile names. They cannot prove the page
looks like the plan: the ring road has to reach the screen as dirt, the plaza as stone, the
pond as water, and the old blue-grey road art has to be gone. So this script starts the real
backend, opens the real `/v3/` page in a headed Chromium at 1920x1080 and reads the pixels.
Tile-to-world px is the town's one 2:1 projection (frontend/v3/src/iso.js), so `project()`
here must stay the same numbers (GUL-2703).

Playwright is not a project dependency and CI has no display, so `scripts/check.sh` never
runs this. The check is:

    PLAYWRIGHT_BROWSERS_PATH=/Users/paperclip/Library/Caches/ms-playwright \\
        uv run --with playwright python scripts/v3/town_layout_browser_check.py

Steps:

  1. start `backend/app.py` on a free port with a throwaway SQLite database, wait for `/v3/`
  2. the overview lands on the I1 zoom 1 (a house stays readable in isometric)
  3. at least 90 % of the sampled road tiles are dirt-coloured, and every one of them is:
     their pixels come from the shipped road art after `DIRT_SWAP`, not from the old stone
     palette
  4. under 0.3 % of the whole screen is the old blue-grey road colour
  5. the plaza border tiles are plaza stone and the pond tiles are pond water
  6. the fountain stands on the plaza

It prints `TOWN-LAYOUT-BROWSER: PASS` and exits 0, or `TOWN-LAYOUT-BROWSER: FAIL <step>
<what it saw>` and exits 1. Screenshots go to a temp dir, never into the repo.
"""

from __future__ import annotations

import glob
import io
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

from PIL import Image
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TILE = 32
AGENTS = [f'agent-{i}' for i in range(6)]
VIEW = {'width': 1920, 'height': 1080}  # the viewport the ticket names
EXPECTED_ZOOM = 1  # the I1 overview zoom at 1920x1080 (GUL-2703)
NOON = datetime(2026, 12, 1, 12, 0, 0, tzinfo=timezone(timedelta(hours=1)))

MIN_DIRT = 0.40  # of one road tile's pixels, so a half-grass edge tile still counts
MIN_DIRT_TILES = 0.90  # of the sampled road tiles
MAX_OLD_ROAD = 0.003  # of the whole screen
MIN_STONE = 0.40  # of one plaza tile's pixels
MIN_WATER = 0.40  # of one pond tile's pixels

# town-tiles.js DIRT_SWAP sends the old road blues to the two dirt browns; these are the
# colours that must no longer cover the screen.
OLD_ROAD = {(80, 90, 112), (107, 117, 144)}


class Failure(Exception):
    """A check step that did not pass; the message is the `FAIL <step> ...` text."""


# ---------------------------------------------------------------------------
# Colour predicates: what a dirt road, plaza stone and pond water look like
# ---------------------------------------------------------------------------

def dirt(r: int, g: int, b: int) -> bool:
    return r >= 120 and g >= 95 and b <= 140 and r > g > b and r - b >= 55 and g - b >= 32


def stone(r: int, g: int, b: int) -> bool:
    return r >= 195 and g >= 180 and b >= 140 and r > g > b and r - b >= 40


def water(r: int, g: int, b: int) -> bool:
    return b >= 85 and b > r and g > r and b - r >= 30


# ---------------------------------------------------------------------------
# Backend and Chromium (the harness framing_browser_check.py already proves)
# ---------------------------------------------------------------------------

def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def wait_for(url: str, timeout: float = 60.0) -> None:
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as res:
                if res.status < 500:
                    return
        except (urllib.error.URLError, OSError) as err:
            last = err
        time.sleep(0.25)
    raise Failure(f'1 the backend never answered {url}: {last}')


def start_backend(workdir: str):
    port = free_port()
    log = open(os.path.join(workdir, 'backend.log'), 'w', encoding='utf-8')
    env = dict(os.environ)
    env.update({
        'STAR_BACKEND_PORT': str(port),
        'DATABASE_URL': f'sqlite:///{os.path.join(workdir, "town-layout-check.db")}',
        'PYTHONUNBUFFERED': '1',
    })
    proc = subprocess.Popen(
        [sys.executable, os.path.join(REPO, 'backend', 'app.py')],
        cwd=REPO, env=env, stdout=log, stderr=subprocess.STDOUT,
    )
    return proc, port, log


def chromium_executable() -> str:
    """The newest headed Chromium build Playwright's browser cache holds."""
    roots = [os.environ.get('PLAYWRIGHT_BROWSERS_PATH') or '']
    roots.append(os.path.expanduser('~/Library/Caches/ms-playwright'))
    roots.append(os.path.expanduser('~/.cache/ms-playwright'))
    builds = []
    for root in filter(None, roots):
        for path in glob.glob(os.path.join(root, 'chromium-*')):
            if not re.fullmatch(r'chromium-\d+', os.path.basename(path)):
                continue
            builds.append((int(os.path.basename(path).rsplit('-', 1)[1]), path))
    for _, path in sorted(builds, reverse=True):
        for app in sorted(glob.glob(os.path.join(path, 'chrome-mac*', '*.app'))):
            for exe in sorted(glob.glob(os.path.join(app, 'Contents', 'MacOS', '*'))):
                if os.path.isfile(exe) and os.access(exe, os.X_OK):
                    return exe
        for exe in sorted(glob.glob(os.path.join(path, 'chrome-linux*', 'chrome'))
                          + glob.glob(os.path.join(path, 'chrome-linux*', 'headless_shell'))):
            if os.path.isfile(exe) and os.access(exe, os.X_OK):
                return exe
    raise Failure('2 no Chromium build under PLAYWRIGHT_BROWSERS_PATH')


# ---------------------------------------------------------------------------
# Scene readers (run inside the page)
# ---------------------------------------------------------------------------

SCENE = 'window.__lodge && window.__lodge.scene'

READ_LAYOUT = """
() => {
  const scene = %s;
  const cam = scene.cameras.main;
  const town = scene.building;
  const layout = town.layout;
  const rect = (r) => (r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null);
  return {
    zoom: cam.zoom,
    view: { x: cam.worldView.x, y: cam.worldView.y, w: cam.worldView.width, h: cam.worldView.height },
    rings: layout.rings,
    roads: layout.roads.map(rect),
    plaza: rect(layout.plaza),
    cowork: rect(layout.cowork),
    pond: rect(layout.pond),
    fountain: layout.fountain,
    residents: town.offices ? town.offices.size : 0,
  };
}
""" % SCENE

GOTO_OVERVIEW = '%s.rig.overview(true)' % SCENE

SETTLE = """
() => {
  const cam = %s.cameras.main;
  return { zoom: cam.zoom, x: cam.worldView.x, y: cam.worldView.y };
}
""" % SCENE


def settle(page, timeout: float = 15.0) -> dict:
    """Wait for the camera tween to stop, so the sampled pixels are the rest position."""
    last = None
    still = 0
    deadline = time.time() + timeout
    while time.time() < deadline:
        page.wait_for_timeout(250)
        now = page.evaluate(SETTLE)
        if last and all(abs(now[key] - last[key]) < 0.01 for key in ('zoom', 'x', 'y')):
            still += 1
            if still >= 2:
                return now
        else:
            still = 0
        last = now
    return last


# ---------------------------------------------------------------------------
# Pixel helpers
# ---------------------------------------------------------------------------

def project(tx: float, ty: float) -> tuple[float, float]:
    """Tile coordinates -> world px: the 2:1 projection of frontend/v3/src/iso.js."""
    return (tx - ty) * TILE / 2, (tx + ty) * TILE / 4


def screen_of(tx: float, ty: float, view: dict, zoom: float) -> tuple[float, float]:
    """Screen px of the middle of town tile (tx, ty) for the camera's current view."""
    px, py = project(tx + 0.5, ty + 0.5)
    return (px - view['x']) * zoom, (py - view['y']) * zoom


def share(img: Image.Image, cx: float, cy: float, half: int, test) -> float | None:
    """Fraction of the tile patch centred on (cx, cy) that satisfies `test`; None if off screen."""
    x0, y0 = int(round(cx)) - half, int(round(cy)) - half
    x1, y1 = x0 + 2 * half, y0 + 2 * half
    if x0 < 0 or y0 < 0 or x1 > img.width or y1 > img.height:
        return None
    pixels = list(img.crop((x0, y0, x1, y1)).getdata())
    return sum(1 for r, g, b in pixels if test(r, g, b)) / len(pixels)


def in_rect(r: dict, x: float, y: float) -> bool:
    return r['x'] <= x < r['x'] + r['w'] and r['y'] <= y < r['y'] + r['h']


def old_road_share(img: Image.Image) -> float:
    total = img.width * img.height
    hits = 0
    for count, (r, g, b) in img.getcolors(1 << 22) or []:
        if (r, g, b) in OLD_ROAD:
            hits += count
    return hits / total


# ---------------------------------------------------------------------------
# The check
# ---------------------------------------------------------------------------

def run(workdir: str, headless: bool) -> None:
    backend, port, log = start_backend(workdir)
    base = f'http://127.0.0.1:{port}'
    try:
        wait_for(f'{base}/v3/')
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=chromium_executable(),
                headless=headless,
                args=[
                    '--disable-background-timer-throttling',
                    '--disable-backgrounding-occluded-windows',
                    '--disable-renderer-backgrounding',
                ],
            )
            try:
                page = browser.new_page(viewport=VIEW)
                page.on('pageerror', lambda err: print(f'  page error: {err}'))
                page.clock.install(time=NOON)  # noon: no night shade over the pixels
                page.goto(f'{base}/v3/?agents={",".join(AGENTS)}&season=summer&layout=town')
                page.wait_for_function(
                    '() => window.__lodge && window.__lodge.scene && window.__lodge.scene.building'
                    ' && window.__lodge.scene.building.offices'
                    ' && window.__lodge.scene.building.offices.size >= %d' % len(AGENTS),
                    timeout=90_000,
                )
                page.evaluate(GOTO_OVERVIEW)
                settle(page)
                state = page.evaluate(READ_LAYOUT)
                print(f'zoom {state["zoom"]}, rings {state["rings"]}, residents {state["residents"]}')

                # ---- step 2: the A1 floor, on a town worth looking at ------------------
                if abs(state['zoom'] - EXPECTED_ZOOM) > 1e-6:
                    raise Failure(f'2 at {VIEW["width"]}x{VIEW["height"]} the overview zoom is '
                                  f'{state["zoom"]}, expected {EXPECTED_ZOOM}')
                if state['residents'] != len(AGENTS):
                    raise Failure(f'2 the town has {state["residents"]} residents, '
                                  f'expected {len(AGENTS)}')
                if not state['roads'] or not state['pond'] or not state['plaza']:
                    raise Failure('2 the scene layout has no roads, pond or plaza')
                png = page.screenshot()
                img = Image.open(io.BytesIO(png)).convert('RGB')
                page.screenshot(path=os.path.join(workdir, 'town-layout-overview.png'))
                view, zoom = state['view'], state['zoom']
                half = max(3, int(round(TILE * zoom / 2)) - 1)
                print(f'step 2 ok: overview zoom {state["zoom"]} of a {img.width}x{img.height} screen')

                # ---- step 3: the ring road reads as dirt ------------------------------
                fountain = state['fountain']
                tiles = []
                for road in state['roads']:
                    for ty in range(road['y'], road['y'] + road['h']):
                        for tx in range(road['x'], road['x'] + road['w']):
                            if tx == fountain['tx'] and ty == fountain['ty']:
                                continue  # the fountain stands there
                            sx, sy = screen_of(tx, ty, view, zoom)
                            got = share(img, sx, sy, half, dirt)
                            if got is not None:
                                tiles.append((tx, ty, got))
                if len(tiles) < 40:
                    raise Failure(f'3 only {len(tiles)} road tiles are on screen, '
                                  f'expected the whole ring road')
                good = sum(1 for _, _, got in tiles if got >= MIN_DIRT)
                worst = min(got for _, _, got in tiles)
                print(f'step 3: {good}/{len(tiles)} road tiles are dirt-coloured '
                      f'({good / len(tiles):.1%}, worst tile {worst:.0%})')
                if good < len(tiles) * MIN_DIRT_TILES:
                    raise Failure(f'3 only {good / len(tiles):.1%} of {len(tiles)} sampled road '
                                  f'tiles are dirt-coloured, needs {MIN_DIRT_TILES:.0%}')

                # ---- step 4: the old blue-grey road art is gone -----------------------
                old = old_road_share(img)
                print(f'step 4: the old blue-grey road colour covers {old:.4%} of the screen')
                if old >= MAX_OLD_ROAD:
                    raise Failure(f'4 {old:.2%} of the screen is the old blue-grey road colour, '
                                  f'needs under {MAX_OLD_ROAD:.1%}')

                # ---- step 5: plaza stone and pond water ------------------------------
                plaza, cowork, pond = state['plaza'], state['cowork'], state['pond']
                plaza_tiles = [(x, y) for y in (plaza['y'], plaza['y'] + plaza['h'] - 1)
                               for x in range(plaza['x'], plaza['x'] + plaza['w'])]
                plaza_tiles += [(x, y) for x in (plaza['x'], plaza['x'] + plaza['w'] - 1)
                                for y in range(plaza['y'], plaza['y'] + plaza['h'])]
                plaza_tiles = [(x, y) for x, y in plaza_tiles
                               if not in_rect(cowork, x, y)
                               and not (x == fountain['tx'] and y == fountain['ty'])]
                pond_tiles = [(x, y) for y in range(pond['y'], pond['y'] + pond['h'])
                              for x in range(pond['x'], pond['x'] + pond['w'])]

                def sample(tiles, test, floor, what):
                    seen = good = 0
                    for tx, ty in tiles:
                        sx, sy = screen_of(tx, ty, view, zoom)
                        got = share(img, sx, sy, half, test)
                        if got is None:
                            continue
                        seen += 1
                        good += got >= floor
                    print(f'  {what}: {good}/{seen} sampled tiles read as {what}')
                    if seen < 6:
                        raise Failure(f'5 only {seen} {what} tiles are on screen, '
                                      f'expected the whole rect')
                    if good < seen * MIN_DIRT_TILES:
                        raise Failure(f'5 only {good}/{seen} {what} tiles read as {what}')

                sample(pond_tiles, water, MIN_WATER, 'pond water')
                sample(plaza_tiles, stone, MIN_STONE, 'plaza stone')

                # ---- step 6: the fountain stands on the plaza -------------------------
                if not in_rect(plaza, fountain['tx'], fountain['ty']):
                    raise Failure(f'6 the fountain at {fountain} is not inside the plaza {plaza}')
                print(f'step 6 ok: the fountain stands at {fountain["tx"]},{fountain["ty"]} '
                      f'on the plaza {plaza}')

                page.screenshot(path=os.path.join(workdir, 'town-layout-final.png'))
                print(f'screenshots: {workdir}')
                print('TOWN-LAYOUT-BROWSER: PASS')
            finally:
                browser.close()
    finally:
        backend.terminate()
        try:
            backend.wait(timeout=10)
        except subprocess.TimeoutExpired:
            backend.kill()
        log.close()


def main() -> int:
    headless = os.environ.get('TOWN_LAYOUT_CHECK_HEADLESS') == '1'
    workdir = tempfile.mkdtemp(prefix='town-layout-check-')
    try:
        run(workdir, headless)
    except Failure as failure:
        print(f'TOWN-LAYOUT-BROWSER: FAIL {failure}')
        return 1
    except Exception as err:  # noqa: BLE001 - the tick box needs one line, whatever broke
        print(f'TOWN-LAYOUT-BROWSER: FAIL 0 {type(err).__name__}: {err}')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
