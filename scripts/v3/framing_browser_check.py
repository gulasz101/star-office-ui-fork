#!/usr/bin/env python3
"""Framing browser check (GUL-2584 AC-4): does the Lodge town really fill the window?

The Node tests prove the framing arithmetic. They cannot prove the page uses it: the camera
has to land on the I1 overview zooms (0.5 at 1280x800, 1 at 1440x900 and 1920x1080), the town
has to reach the right-hand edge of the screen instead of ending in a black void, a house, a
character and a name label have to stay readable, the drag has to pan, and the town page must
not pay for the corridor's art. So this script starts the real backend, opens the real `/v3/`
page in a headed Chromium and looks at the real screen. Tile-to-world px comes from the one
projection the page exposes as `window.__lodge.iso` (GUL-2703).

Playwright is not a project dependency and CI has no display, so `scripts/check.sh` never
runs this; the check is:

    PLAYWRIGHT_BROWSERS_PATH=/Users/paperclip/Library/Caches/ms-playwright \\
        uv run --with playwright python scripts/v3/framing_browser_check.py

Steps (the numbers are the ones the ticket uses):

  1. start `backend/app.py` on a free port with a throwaway SQLite database, wait for `/v3/`
  2. 1280x800: the overview lands on zoom 0.5, centred on the town's own focus, and that
     focus is `iso.tileCentre` of the plaza's centre
  3. the camera shows only world, never the void: the camera and the page are painted the
     sentinel magenta #FF00FF first (GUL-2971), and the right 40 % of the screen holds fewer
     than 2 % of it
  4. a house is >= 96, a character >= 24 and a name label >= 12 screen px, and the label is
     drawn from the resident's own name
  5. zooming out by hand stops at the overview zoom and the right 40 % is still filled
  6. dragging pans the camera and stays inside the world
  7. 1440x900 and 1920x1080 repeat steps 2-6 at the I1 zoom 1
  8. request accounting: the town page fetches no corridor-only file and no more than 190
     files, while the corridor page still fetches its own room maps

It prints `FRAMING-BROWSER: PASS` and exits 0, or `FRAMING-BROWSER: FAIL <step> <what it saw>`
and exits 1. The screenshots in the temp dir show what it saw.

Nothing here writes to the repo tree: the database, the screenshots and the backend log all
live in a temporary directory that is printed and kept only until the process exits.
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
AGENTS = [f'agent-{i}' for i in range(6)]
WARSAW = timezone(timedelta(hours=1))  # 2026-12-01 is CET (+01:00)
NOON = datetime(2026, 12, 1, 12, 0, 0, tzinfo=WARSAW)

# The void the town must never show, painted by `paint_void()` before the check reads pixels.
# It is a sentinel, not COLORS.background (#14161F in frontend/v3/src/config.js): the town's
# own dark art is that colour, so counting it as void made the check blind (GUL-2971).
VOID = (255, 0, 255)  # #FF00FF
VOID_HEX = 0xFF00FF
VOID_CSS = '#FF00FF'
MAX_BACKGROUND_SHARE = 0.02
RIGHT_SHARE = 0.40  # "the right 40 % has < 2 % background pixels"
# The town's ground grew its own plaza and pond sets (GUL-2612 AC-5: 18 published tiles), so
# the budget that started at 170 for the office-era town moved up by those tiles;
# what this step is really guarding is the *corridor-only* files below.
MAX_REQUESTS = 190
# files only the corridor building draws: its own room maps, the per-room prop art, the Lodge
# and garage tiles, the seven cat coats and the season art (lodge.js). The town has its own
# ground, props, interiors and season weather (GUL-2584).
CORRIDOR_ONLY = (
    'maps/rooms/',
    'assets/lodge/',
    'assets/garage/',
    'assets/seasons/',
    'assets/cats/',
    'assets/office-01/tiles.png',
    'assets/office-01/props/',
    'assets/serverroom/',
    'assets/factory/',
    'assets/mystery/',
    'assets/tokenden/',
    'assets/career/',
    'assets/writer/',
)
MIN_HOUSE_PX = 96
MIN_CHAR_PX = 24
MIN_LABEL_PX = 12
# view, expected overview zoom (I1: 0.5 on the laptop, 1 on the two bigger screens)
VIEWS = [
    ('1280x800', {'width': 1280, 'height': 800}, 0.5),
    ('1440x900', {'width': 1440, 'height': 900}, 1),
    ('1920x1080', {'width': 1920, 'height': 1080}, 1),
]


class Failure(Exception):
    """A check step that did not pass; the message is the `FAIL <step> ...` text."""


# ---------------------------------------------------------------------------
# Backend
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
        'DATABASE_URL': f'sqlite:///{os.path.join(workdir, "framing-check.db")}',
        'PYTHONUNBUFFERED': '1',
    })
    proc = subprocess.Popen(
        [sys.executable, os.path.join(REPO, 'backend', 'app.py')],
        cwd=REPO, env=env, stdout=log, stderr=subprocess.STDOUT,
    )
    return proc, port, log


# ---------------------------------------------------------------------------
# Chromium
# ---------------------------------------------------------------------------

def chromium_executable() -> str:
    """The newest headed Chromium build Playwright's browser cache holds.

    The script does not pin a Playwright version (it runs with `uv run --with playwright`),
    so it finds the browser itself and hands it to Playwright through `executable_path`.
    """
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
    raise Failure('2 no Chromium build under PLAYWRIGHT_BROWSERS_PATH (run `npx playwright install chromium`)')


# ---------------------------------------------------------------------------
# Pixels
# ---------------------------------------------------------------------------

def background_share(png: bytes, left: float = 1 - RIGHT_SHARE) -> float:
    """Fraction of the given columns that are the exact void sentinel, #FF00FF.

    Only the magenta `paint_void()` puts on the camera counts, so the town's dark art -
    which sits on the old #14161F - contributes nothing however dark it is.
    """
    with Image.open(io.BytesIO(png)) as img:
        img = img.convert('RGB')
        crop = img.crop((int(img.width * left), 0, img.width, img.height))
    colours = crop.getcolors(1 << 22)
    total = crop.width * crop.height
    if not total:
        return 0.0
    if colours is None:  # a very busy crop: fall back to a per-pixel scan
        pixels = crop.load()
        hits = sum(1 for y in range(crop.height) for x in range(crop.width)
                   if pixels[x, y] == VOID)
        return hits / total
    return sum(count for count, colour in colours if colour == VOID) / total


# ---------------------------------------------------------------------------
# Scene readers (run inside the page)
# ---------------------------------------------------------------------------

SCENE = 'window.__lodge && window.__lodge.scene'

READ_FRAMING = """
() => {
  const scene = %s;
  const cam = scene.cameras.main;
  const town = scene.building;
  const view = cam.worldView;
  const world = town.worldBounds;
  const resident = [...town.offices.values()][0] || null;
  const label = resident && resident.nameplate ? resident.nameplate : null;
  const sprite = resident && resident.character ? resident.character.sprite : null;
  const c = town.layout.centre;
  return {
    zoom: cam.zoom,
    scrollX: cam.scrollX,
    scrollY: cam.scrollY,
    mode: scene.rig ? scene.rig.mode : null,
    view: { x: view.x, y: view.y, w: view.width, h: view.height },
    world: { x: world.x, y: world.y, w: world.width, h: world.height },
    focus: town.overviewFocus,
    isoFocus: window.__lodge.iso.tileCentre(c.x, c.y),
    houseWidth: town.houseWidth,
    houseScreen: town.houseWidth * cam.zoom,
    charScreen: sprite ? sprite.displayHeight * cam.zoom : null,
    charVisible: sprite ? (sprite.visible && sprite.alpha > 0) : null,
    label: label ? {
      text: label.text,
      fontSize: parseFloat(label.style.fontSize),
      screen: parseFloat(label.style.fontSize) * label.scaleY * cam.zoom,
      visible: label.visible && label.alpha > 0,
    } : null,
    residents: [...town.offices.keys()],
  };
}
""" % SCENE

PAINT_VOID = """
() => {
  const scene = %s;
  const cam = scene.cameras.main;
  cam.setBackgroundColor(0xFF00FF);
  document.body.style.background = '#FF00FF';
  document.documentElement.style.background = '#FF00FF';
  return {
    camera: cam.backgroundColor ? cam.backgroundColor.color : null,
    body: document.body.style.background,
  };
}
""" % SCENE

SETTLE = """
() => {
  const cam = %s.cameras.main;
  return { zoom: cam.zoom, x: cam.worldView.x, y: cam.worldView.y, sx: cam.scrollX, sy: cam.scrollY };
}
""" % SCENE

GOTO_OVERVIEW = '%s.rig.overview(true)' % SCENE
ZOOM_OUT = """
(times) => {
  const rig = %s.rig;
  for (let i = 0; i < times; i++) rig.zoomStep(-1);
  return rig.cam.zoom;
}
""" % SCENE


def paint_void(page, label: str, shots: str = '.') -> None:
    """Paint the camera and the page #FF00FF and prove the paint took (step 3).

    A void pixel is then a pixel this check painted, never a dark piece of the town's own
    art, and step 3 can tell the two apart. The screenshot is the evidence it took.
    """
    state = page.evaluate(PAINT_VOID)
    page.wait_for_timeout(120)
    png = page.screenshot(path=os.path.join(shots, f'{label}-0-void.png'), full_page=False)
    if background_share(png, left=0.0) > 0:
        return
    painted = state if isinstance(state, dict) else {}
    if painted.get('camera') == VOID_HEX or VOID_CSS.lower() in str(painted.get('body', '')).lower():
        return  # the town covers every pixel here; the page still carries the sentinel
    raise Failure(f'3 {label}: the magenta void did not take: camera {painted.get("camera")},'
                  f' page {painted.get("body")}')


def settle(page, timeout: float = 12.0) -> dict:
    """Wait until the camera stops flying, then return where it landed."""
    last = None
    still = 0
    deadline = time.time() + timeout
    while time.time() < deadline:
        page.wait_for_timeout(250)
        now = page.evaluate(SETTLE)
        if last and all(abs(now[k] - last[k]) < 0.01 for k in ('zoom', 'x', 'y')):
            still += 1
            if still >= 2:
                return now
        else:
            still = 0
        last = now
    return last


def open_town(page, base: str, layout: str) -> list[str]:
    """Load a v3 page, wait for the camera to settle, and return the files it requested."""
    requested: list[str] = []
    page.on('request', lambda req: requested.append(req.url))

    def note_console(msg):
        if msg.type in ('error', 'warning'):
            print(f'  page {msg.type}: {msg.text}')

    page.on('console', note_console)
    page.on('pageerror', lambda err: print(f'  page error: {err}'))
    page.clock.install(time=NOON)  # noon: no night shade over the pixels this check reads
    page.goto(f'{base}/v3/?agents={",".join(AGENTS)}&season=summer&layout={layout}')
    page.wait_for_function(
        '() => window.__lodge && window.__lodge.scene && window.__lodge.scene.building'
        ' && window.__lodge.scene.building.offices && window.__lodge.scene.building.offices.size >= %d'
        % len(AGENTS),
        timeout=90_000,
    )
    page.wait_for_timeout(1500)
    settle(page)
    paths = []
    for url in requested:
        if not url.startswith(base):
            continue
        path = url[len(base):]
        paths.append(path[len('/v3/'):] if path.startswith('/v3/') else path)
    return paths


# ---------------------------------------------------------------------------
# The check
# ---------------------------------------------------------------------------

def check_view(page, label: str, expected_zoom: float, shots: dict) -> None:
    """Steps 2-6 for one viewport size: the town is filled, readable, bounded and pannable."""
    page.evaluate(GOTO_OVERVIEW)
    landed = settle(page)
    paint_void(page, label, shots)
    state = page.evaluate(READ_FRAMING)
    print(f'{label}: zoom {state["zoom"]} view {state["view"]} world {state["world"]}')

    # ---- step 2: the overview lands on the town's clean zoom, inside the world ------------
    if abs(state['zoom'] - expected_zoom) > 1e-6:
        raise Failure(f'2 {label}: the overview zoom is {expected_zoom}, the camera is at {state["zoom"]}')
    if state['mode'] != 'overview':
        raise Failure(f'2 {label}: the camera is in {state["mode"]} mode, not overview')
    if len(state['residents']) != len(AGENTS):
        raise Failure(f'2 {label}: the town has {len(state["residents"])} residents, expected {len(AGENTS)}')
    view, world = state['view'], state['world']
    eps = 0.5
    if not (view['x'] >= world['x'] - eps and view['y'] >= world['y'] - eps
            and view['x'] + view['w'] <= world['x'] + world['w'] + eps
            and view['y'] + view['h'] <= world['y'] + world['h'] + eps):
        raise Failure(f'2 {label}: the camera shows past the world: view {view} world {world}')
    focus = state['focus']
    if not (view['x'] - eps <= focus['x'] <= view['x'] + view['w'] + eps
            and view['y'] - eps <= focus['y'] <= view['y'] + view['h'] + eps):
        raise Failure(f'2 {label}: the view {view} does not hold the town focus {focus}')
    iso_focus = state['isoFocus']
    if abs(iso_focus['x'] - focus['x']) > eps or abs(iso_focus['y'] - focus['y']) > eps:
        raise Failure(f'2 {label}: window.__lodge.iso.tileCentre gives {iso_focus}, '
                      f'but the overview focuses {focus}')
    print(f'step 2 ok ({label}): overview zoom {state["zoom"]} holds the cowork centre {focus}')

    # ---- step 3: the right of the screen is town, not void --------------------------------
    png = page.screenshot(path=os.path.join(shots, f'{label}-1-overview.png'), full_page=False)
    share = background_share(png)
    print(f'step 3 ({label}): background share on the right {RIGHT_SHARE:.0%} is {share:.4f}')
    if share >= MAX_BACKGROUND_SHARE:
        raise Failure(f'3 {label}: {share:.1%} of the right {RIGHT_SHARE:.0%} is background (needs < {MAX_BACKGROUND_SHARE:.0%})')

    # ---- step 4: readable house, character and label -------------------------------------
    if state['houseScreen'] < MIN_HOUSE_PX - 1e-6:
        raise Failure(f'4 {label}: a house is {state["houseScreen"]:.1f} screen px (needs {MIN_HOUSE_PX})')
    if not state['charVisible']:
        raise Failure(f'4 {label}: the resident character is not visible')
    if state['charScreen'] is None or state['charScreen'] < MIN_CHAR_PX - 1e-6:
        raise Failure(f'4 {label}: a character is {state["charScreen"]} screen px (needs {MIN_CHAR_PX})')
    label_state = state['label']
    if not label_state or not label_state['visible']:
        raise Failure(f'4 {label}: the resident name label is not visible: {label_state}')
    if label_state['text'] != AGENTS[0]:
        raise Failure(f'4 {label}: the name label reads {label_state["text"]!r}, expected {AGENTS[0]!r}')
    if label_state['screen'] < MIN_LABEL_PX - 1e-6:
        raise Failure(f'4 {label}: the {label_state["fontSize"]}px label is {label_state["screen"]:.1f} screen px'
                      f' (needs {MIN_LABEL_PX})')
    print(f'step 4 ok ({label}): house {state["houseScreen"]:.0f}px, character {state["charScreen"]:.0f}px,'
          f' label {label_state["text"]!r} {label_state["screen"]:.1f}px')

    # ---- step 5: zooming out by hand stops at the overview zoom --------------------------
    page.evaluate(ZOOM_OUT, 4)
    zoomed = settle(page)
    after = page.evaluate(READ_FRAMING)
    print(f'step 5 ({label}): after four zoom-out steps the zoom is {after["zoom"]}')
    if abs(after['zoom'] - expected_zoom) > 1e-6:
        raise Failure(f'5 {label}: zooming out left the camera at {after["zoom"]}, not the overview {expected_zoom}')
    png = page.screenshot(path=os.path.join(shots, f'{label}-2-zoomed-out.png'), full_page=False)
    share = background_share(png)
    print(f'step 5 ({label}): background share after zooming out is {share:.4f}')
    if share >= MAX_BACKGROUND_SHARE:
        raise Failure(f'5 {label}: {share:.1%} of the right {RIGHT_SHARE:.0%} is background after zooming out')

    # ---- step 6: dragging pans, still inside the world ----------------------------------
    page.mouse.move(page.viewport_size['width'] / 2, page.viewport_size['height'] / 2)
    page.mouse.down()
    for i in range(1, 9):
        page.mouse.move(page.viewport_size['width'] / 2 + i * 18, page.viewport_size['height'] / 2 + i * 10)
        page.wait_for_timeout(30)
    page.mouse.up()
    page.wait_for_timeout(400)
    dragged = page.evaluate(READ_FRAMING)
    moved = ((dragged['scrollX'] - after['scrollX']) ** 2 + (dragged['scrollY'] - after['scrollY']) ** 2) ** 0.5
    print(f'step 6 ({label}): drag moved the camera {moved:.1f} world px, mode {dragged["mode"]}')
    if moved < 10:
        raise Failure(f'6 {label}: the drag moved the camera {moved:.1f} world px, so dragging does not pan')
    dv = dragged['view']
    if not (dv['x'] >= dragged['world']['x'] - eps and dv['y'] >= dragged['world']['y'] - eps
            and dv['x'] + dv['w'] <= dragged['world']['x'] + dragged['world']['w'] + eps
            and dv['y'] + dv['h'] <= dragged['world']['y'] + dragged['world']['h'] + eps):
        raise Failure(f'6 {label}: the drag left the world: view {dv} world {dragged["world"]}')
    page.screenshot(path=os.path.join(shots, f'{label}-3-dragged.png'), full_page=False)
    print(f'step 6 ok ({label}): dragging pans and stays inside the town')


def run(workdir: str, headless: bool) -> None:
    shots = workdir
    backend, port, log = start_backend(workdir)
    base = f'http://127.0.0.1:{port}'
    try:
        wait_for(f'{base}/v3/')
        executable = chromium_executable()
        print(f'backend on {base}, chromium: {executable}')
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=executable,
                headless=headless,
                args=[
                    '--disable-background-timer-throttling',
                    '--disable-backgrounding-occluded-windows',
                    '--disable-renderer-backgrounding',
                ],
            )
            try:
                # ---- steps 2-7: the town fills the screen at both sizes -------------------
                page = browser.new_page(viewport=VIEWS[0][1])
                try:
                    requested = open_town(page, base, 'town')
                    for label, viewport, zoom in VIEWS:
                        if page.viewport_size != viewport:
                            page.set_viewport_size(viewport)
                            page.wait_for_timeout(600)
                        check_view(page, label, zoom, shots)
                    page.close()

                    # ---- step 8: the town page pays for the town, the corridor for itself ---
                    town_paths = [p for p in requested if p]
                    corridor_files = [p for p in town_paths if any(p.startswith(f) for f in CORRIDOR_ONLY)]
                    groups = {}
                    for p in town_paths:
                        parts = [s for s in p.split('/') if s]
                        key = '/'.join(parts[:4]) if parts[:2] == ['v3', 'assets'] or parts[:1] == ['maps'] else '/'.join(parts[:3])
                        if parts[:1] == ['v3']:
                            key = '/'.join(parts[:4])
                        groups[key] = groups.get(key, 0) + 1
                    print(f'step 8: the town page requested {len(town_paths)} files:')
                    for key, count in sorted(groups.items(), key=lambda kv: -kv[1]):
                        print(f'  {count:3d} {key}')
                    if corridor_files:
                        raise Failure('8 the town page fetched corridor-only files: '
                                      + ', '.join(sorted(set(corridor_files))[:6]))
                    if len(town_paths) > MAX_REQUESTS:
                        raise Failure(f'8 the town page fetched {len(town_paths)} files (needs <= {MAX_REQUESTS})')
                    print(f'step 8 ok: the town page fetches no corridor-only file and stays under {MAX_REQUESTS}')

                    corridor = browser.new_page(viewport=VIEWS[0][1])
                    try:
                        corridor_paths = open_town(corridor, base, 'corridor')
                    finally:
                        corridor.close()
                    maps = [p for p in corridor_paths if p.startswith('maps/rooms/')]
                    if not maps:
                        raise Failure('8 the corridor page no longer fetches its room maps: '
                                      + ', '.join(sorted(corridor_paths)[:8]))
                    print(f'step 8 ok: the corridor page still fetches its {len(maps)} room maps')
                    print(f'screenshots: {shots}')
                    print('FRAMING-BROWSER: PASS')
                finally:
                    if not page.is_closed():
                        page.close()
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
    headless = os.environ.get('FRAMING_CHECK_HEADLESS') == '1'
    workdir = tempfile.mkdtemp(prefix='framing-check-')
    try:
        run(workdir, headless)
    except Failure as failure:
        print(f'FRAMING-BROWSER: FAIL {failure}')
        return 1
    except Exception as err:  # noqa: BLE001 - the tick box needs one line, whatever broke
        print(f'FRAMING-BROWSER: FAIL 0 {type(err).__name__}: {err}')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
