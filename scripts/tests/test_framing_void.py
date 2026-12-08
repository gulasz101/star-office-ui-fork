"""scripts/v3/framing_browser_check.py: the void is painted magenta, not guessed (GUL-2971).

The framing browser check used to count "background" as anything within 6 of
`COLORS.background` (#14161F). The town's own dark art is that colour, so at
1440x900 the check saw the town as void.

The contract this file pins down, for the browser script:

- AC-1: `background_share()` counts **only exact** VOID (#FF00FF) pixels; art
  that is dark blue near #14161F contributes nothing.
- AC-2: `paint_void(page)` paints the camera *and* the page background magenta
  before `check_view()` takes its first screenshot, and raises `Failure('3 ...')`
  when the magenta did not take.

Run: uv run pytest scripts/tests/test_framing_void.py -q
"""

from __future__ import annotations

import importlib.util
import inspect
import io
import re
import sys
import types
from pathlib import Path

import pytest
from PIL import Image

REPO = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO / 'scripts' / 'v3' / 'framing_browser_check.py'

VOID = (255, 0, 255)             # #FF00FF: the sentinel void
ART_DARK = (0x14, 0x16, 0x1F)    # COLORS.background in frontend/v3/src/config.js
ART_NEAR = (24, 26, 35)          # within the old +/-6 tolerance of ART_DARK
NOT_QUITE_VOID = (255, 40, 255)  # close to magenta, plainly not it


def _load():
    """Import the browser script without a browser.

    Playwright is not a dependency of the repo (`uv run --with playwright` runs the
    script), so the import is stubbed out here; nothing in this file drives a page.
    """
    if 'playwright.sync_api' not in sys.modules:
        package = types.ModuleType('playwright')
        package.__path__ = []  # a package, so `from playwright.sync_api import ...` resolves
        sync_api = types.ModuleType('playwright.sync_api')
        sync_api.sync_playwright = lambda *a, **k: None
        package.sync_api = sync_api
        sys.modules.setdefault('playwright', package)
        sys.modules['playwright.sync_api'] = sync_api
    spec = importlib.util.spec_from_file_location('framing_browser_check', MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _png(blocks) -> bytes:
    """A 100x100 PNG filled row-major with `blocks` = [(rgb, share), ...]."""
    img = Image.new('RGB', (100, 100))
    pixels = img.load()
    total = img.width * img.height
    filled = 0
    last = blocks[-1][0]
    for colour, share in blocks:
        last = colour
        for _ in range(round(total * share)):
            if filled >= total:
                break
            pixels[filled % img.width, filled // img.width] = colour
            filled += 1
    while filled < total:  # rounding leaves the odd pixel over; it is not the colour under test
        pixels[filled % img.width, filled // img.width] = last
        filled += 1
    buffer = io.BytesIO()
    img.save(buffer, format='PNG')
    return buffer.getvalue()


def _call_paint_void(module, page, tmp_path, label='1440x900'):
    """Call `paint_void` with whatever extra arguments its signature asks for."""
    fn = getattr(module, 'paint_void', None)
    assert callable(fn), 'scripts/v3/framing_browser_check.py has no paint_void()'
    params = [p for p in inspect.signature(fn).parameters.values()
              if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)
              and p.default is inspect.Parameter.empty]
    args = [page]
    for param in params[1:]:
        name = param.name.lower()
        if 'label' in name or 'view' in name or name == 'name':
            args.append(label)
        elif 'shot' in name or 'dir' in name or 'path' in name:
            args.append(str(tmp_path))
        else:
            pytest.fail(f'paint_void() takes a parameter this check cannot supply: {param.name!r}')
    return fn(*args)


class FakePage:
    """A stand-in for a Playwright page: it records calls and hands back a PNG."""

    def __init__(self, png: bytes):
        self.png = png
        self.calls = []

    def evaluate(self, script, *args):
        self.calls.append(('evaluate', script))
        return None

    def screenshot(self, *args, **kwargs):
        self.calls.append(('screenshot', kwargs.get('path')))
        return self.png

    def wait_for_timeout(self, milliseconds):
        self.calls.append(('wait_for_timeout', milliseconds))

    def scripts(self) -> str:
        return ' '.join(call[1] for call in self.calls if call[0] == 'evaluate').lower()

    def order(self, kind: str) -> list[int]:
        return [i for i, call in enumerate(self.calls) if call[0] == kind]


# ---------------------------------------------------------------------------
# AC-1: only exact VOID is background
# ---------------------------------------------------------------------------

def test_void_ac1_background_share_counts_only_exact_void():
    module = _load()
    share = module.background_share

    art = share(_png([(ART_DARK, 1.0)]))
    assert art == pytest.approx(0.0, abs=1e-9), (
        f'the town art colour {ART_DARK} is counted as background: share {art!r};'
        ' only the magenta void may count')

    near = share(_png([(ART_NEAR, 1.0)]))
    assert near == pytest.approx(0.0, abs=1e-9), (
        f'a colour {ART_NEAR} near the old {ART_DARK} is still counted as background: {near!r}')

    void = share(_png([(VOID, 1.0)]))
    assert void == pytest.approx(1.0, abs=1e-9), f'pure #FF00FF is not counted as void: {void!r}'

    almost = share(_png([(NOT_QUITE_VOID, 1.0)]))
    assert almost == pytest.approx(0.0, abs=1e-9), (
        f'{NOT_QUITE_VOID} is near magenta but not #FF00FF, yet it counts: {almost!r}')

    mixed = share(_png([(ART_DARK, 0.5), (ART_NEAR, 0.1), (VOID, 0.4)]))
    assert mixed == pytest.approx(0.4, abs=0.01), (
        f'a 40 % void / 60 % dark art screen reports {mixed!r} background, expected 0.40')


# ---------------------------------------------------------------------------
# AC-2: the void is painted before the first screenshot, and checked
# ---------------------------------------------------------------------------

def test_void_ac2_paint_void_paints_before_first_screenshot(tmp_path):
    module = _load()
    page = FakePage(_png([(VOID, 1.0)]))
    _call_paint_void(module, page, tmp_path)

    evaluates, screenshots = page.order('evaluate'), page.order('screenshot')
    assert evaluates, 'paint_void() paints nothing: it never evaluates a script in the page'
    assert screenshots, 'paint_void() never screenshots, so it cannot tell whether the paint took'
    assert evaluates[0] < screenshots[0], (
        f'paint_void() screenshots before it paints (call order: {page.calls!r})')

    scripts = page.scripts()
    assert 'camera' in scripts and 'background' in scripts, (
        f'paint_void() does not set the camera background: {scripts[:400]!r}')
    assert 'body' in scripts, f'paint_void() does not set the page background: {scripts[:400]!r}'
    assert re.search(r'ff00ff|255\s*,\s*0\s*,\s*255', scripts), (
        'paint_void() does not paint #FF00FF (spell it 0xFF00FF, #FF00FF or rgb(255, 0, 255)):'
        f' {scripts[:400]!r}')


def test_void_ac2_paint_void_fails_step_3_when_the_colour_did_not_take(tmp_path):
    module = _load()
    page = FakePage(_png([(ART_DARK, 1.0)]))
    with pytest.raises(module.Failure) as raised:
        _call_paint_void(module, page, tmp_path)
    message = str(raised.value)
    assert message.startswith('3'), (
        f'paint_void() failed with {message!r}; it must report step 3, e.g. '
        "'3 1440x900: the magenta void did not take'")


def test_void_ac2_check_view_paints_before_its_first_screenshot():
    module = _load()
    source = inspect.getsource(module.check_view)
    assert 'paint_void(' in source, 'check_view() never calls paint_void(), so the void is unsigned'
    shots = source.find('screenshot(')
    assert shots != -1, 'check_view() takes no screenshot any more; this contract moved'
    assert source.find('paint_void(') < shots, (
        'check_view() screenshots the view before it paints the magenta void')
