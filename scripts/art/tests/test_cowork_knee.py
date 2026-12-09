"""Red-stage tests for GUL-3069 - Cowork: knee-high front walls (B2a, re-filed).

Re-filed from GUL-2966 (same work, same pixel hashes, same ACs); red stage on GUL-3070.
Companion of the work order's spec document. This file IS the contract for the green stage:

  scripts/art/cowork_knee.py
      WALL_H = 91, KNEE = 12, CAP = 8, POST = 10, CX = 209, CY = 217
      back_base(x) -> 222.5 - x / 2 for x < 208, else 13 + x / 2
      cut_front_walls(src) -> (new RGBA image, misses), misses == 3
      fix_left_window(src, cut) -> a new RGBA image
      the CLI writes cowork_knee.png and cowork_knee.png.manifest.json, no network

The pixel hashes below are from the spec's reference run. Hygiene is the same as the rest of
the suite: no $HOME, no host paths, every path comes from the repo root via
`git rev-parse --show-toplevel`, so the M1 Air and GitHub CI see the same result.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest
from PIL import Image

COWORK = "frontend/v3/assets/town/cowork/cowork.png"
KNEE = "frontend/v3/assets/town/cowork/cowork_knee.png"
COWORK_MANIFEST = COWORK + ".manifest.json"
KNEE_MANIFEST = KNEE + ".manifest.json"

# px hashes of Image.tobytes() after .convert("RGBA"), straight from the spec's reference run
COWORK_HASH = "bcd16098d2b99745163a19abbe1e1ca262c4472920097deb8761637751f944e4"
CUT_HASH = "693494e304e40692f13783737a8365949e117c5c338f8799751313f927a0b113"
KNEE_HASH = "4f772669c16cc9c1f0dc3bdfbff33b1506052a426648042608bdcf12de08d342"

SIZE = (416, 320)                 # the cowork's 14 x 12 tiles, 32 px wide each
WALL_H, KNEE_H, CAP, POST = 91, 12, 8, 10
CORNER_COLUMN = 212               # the front corner
FLOOR_SHARE = 0.85                # "the hidden floor is now floor"
COWORK_FLOOR_SHARE = 0.20         # ... and was not floor before the cut
WINDOW_BOX = (54, 91, 108, 195)   # columns, columns, rows, rows: the wrong-angle left window
POST_PROCESS = (
    "scripts/art/cowork_knee.py: front walls cut to 20 px (12 px wall + 8 px cap), "
    "hidden floor filled from the visible floor; back-left window replaced by a mirror of "
    "the first back-right window"
)


# ---------------------------------------------------------------------------
# repo / module / picture plumbing
# ---------------------------------------------------------------------------

def _repo_root() -> Path:
    out = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=Path(__file__).resolve().parent,
        capture_output=True, text=True, check=True,
    )
    return Path(out.stdout.strip()).resolve()


REPO = _repo_root()


def _knee():
    """Import scripts/art/cowork_knee.py the way the rest of this folder imports its modules."""
    art = str(REPO / "scripts" / "art")
    if art not in sys.path:
        sys.path.insert(0, art)
    try:
        return importlib.import_module("cowork_knee")
    except Exception as err:  # noqa: BLE001 - the message is the check's whole value
        pytest.fail(f"scripts/art/cowork_knee.py must import: {type(err).__name__}: {err}")


def _pixels(path: Path) -> Image.Image:
    if not path.exists():
        pytest.fail(f"{path.relative_to(REPO)} is missing")
    return Image.open(path).convert("RGBA")


def _digest(img: Image.Image) -> str:
    return hashlib.sha256(img.convert("RGBA").tobytes()).hexdigest()


def _cols_and_feet(img: Image.Image) -> tuple[list[int], dict[int, int]]:
    """The painted columns and each column's foot, measured on cowork.png as in cut_front_walls."""
    w, h = img.size
    s = img.load()
    cols = [x for x in range(w) if any(s[x, y][3] for y in range(h))]
    assert cols, "cowork.png has painted columns"
    feats = {x: max(y for y in range(h) if s[x, y][3]) for x in cols}
    return cols, feats


def _band_rows(fb: dict[int, int], x: int) -> range:
    """The rows the cut rewrites in column x: fb[x]-91 .. fb[x]-12."""
    return range(fb[x] - WALL_H, fb[x] - KNEE_H + 1)


# ---------------------------------------------------------------------------
# AC-1 - the file, the cut and the window fix are the spec's reference run
# ---------------------------------------------------------------------------

def test_knee_ac1_pixels():
    src = _pixels(REPO / COWORK)
    assert src.size == SIZE, f"cowork.png is {SIZE}, got {src.size}"
    assert _digest(src) == COWORK_HASH, "cowork.png is unchanged from the published shell"

    knee = _knee()
    for name in ("cut_front_walls", "fix_left_window", "back_base"):
        assert callable(getattr(knee, name, None)), f"cowork_knee.py defines {name}()"
    assert knee.WALL_H == WALL_H and knee.KNEE == KNEE_H and knee.CAP == CAP and knee.POST == POST

    cut, misses = knee.cut_front_walls(src)
    assert isinstance(misses, int), f"cut_front_walls returns (image, misses), misses was {type(misses).__name__}"
    assert cut.size == SIZE, f"the cut is {SIZE}, got {cut.size}"
    assert _digest(cut) == CUT_HASH, "the cut is the reference cut (pinned pixel hash)"
    assert misses == 3, f"the cut leaves 3 pixels unchanged, got {misses}"
    assert _digest(src) == COWORK_HASH, "cut_front_walls does not mutate cowork.png"

    fixed = knee.fix_left_window(src, cut)
    assert fixed.size == SIZE, f"the window fix is {SIZE}, got {fixed.size}"
    assert _digest(fixed) == KNEE_HASH, "cut + window fix is the reference knee-high shell"

    shipped = _pixels(REPO / KNEE)
    assert shipped.mode == "RGBA", f"cowork_knee.png is RGBA, got {shipped.mode}"
    assert shipped.size == SIZE, f"cowork_knee.png is {SIZE}, got {shipped.size}"
    assert _digest(shipped) == KNEE_HASH, "cowork_knee.png is the reference knee-high shell"
    assert _digest(fixed) == _digest(shipped), "fix_left_window(cowork.png, cut) reproduces cowork_knee.png"


# ---------------------------------------------------------------------------
# AC-2 - only the front walls and the left window changed, and the floor now shows
# ---------------------------------------------------------------------------

def test_knee_ac2_floor_shows():
    src = _pixels(REPO / COWORK)
    shipped = _pixels(REPO / KNEE)
    assert shipped.size == SIZE, f"cowork_knee.png is {SIZE}, got {shipped.size}"
    s, k = src.load(), shipped.load()
    _, fb = _cols_and_feet(src)
    xmin, xmax = min(fb), max(fb)
    knee = _knee()
    back_base = knee.back_base
    h = src.size[1]

    # (a) every pixel outside the front-wall band and the left window box is untouched
    outside = 0
    for x in range(src.size[0]):
        band = set(_band_rows(fb, x)) if x in fb else set()
        in_box = WINDOW_BOX[0] <= x <= WINDOW_BOX[1]
        for y in range(h):
            if y in band and xmin + POST <= x <= xmax - POST:
                continue
            if in_box and WINDOW_BOX[2] <= y <= WINDOW_BOX[3]:
                continue
            outside += 1
            assert k[x, y] == s[x, y], (
                f"pixel ({x}, {y}) is outside the front-wall band and the left window box "
                f"but changed: {s[x, y]} -> {k[x, y]}"
            )
    assert outside > 0, "the comparison covers pixels"

    # the visible floor's colours: each at least 5 % of the floor cowork.png already shows
    region = [
        s[x, y]
        for x in fb
        for y in range(h)
        if 0 <= y < h and back_base(x) + 2 < y < fb[x] - WALL_H
    ]
    assert region, "cowork.png shows some floor above the front walls"
    counts = Counter(region)
    floor = {colour for colour, n in counts.items() if n / len(region) >= 0.05}
    assert len(floor) >= 3, f"the visible floor has at least 3 plank colours, found {len(floor)}"

    # (b) the floor the front walls hid is floor now, and was not floor before
    hidden = [
        (x, y)
        for x in range(xmin + POST, xmax - POST + 1)
        for y in range(fb[x] - WALL_H, fb[x] - 20 + 1)
        if 0 <= y < h and y > back_base(x) + 1
    ]
    assert hidden, "the cut has a hidden-floor band to fill"
    knee_share = sum(1 for x, y in hidden if k[x, y] in floor) / len(hidden)
    src_share = sum(1 for x, y in hidden if s[x, y] in floor) / len(hidden)
    assert knee_share >= FLOOR_SHARE, (
        f"at least {FLOOR_SHARE:.0%} of the hidden floor is floor in cowork_knee.png, "
        f"got {knee_share:.0%}"
    )
    assert src_share <= COWORK_FLOOR_SHARE, (
        f"at most {COWORK_FLOOR_SHARE:.0%} of that band is floor in cowork.png, got {src_share:.0%}"
    )

    # (c) the front corner shows floor now and showed wall before
    corner = [y for y in range(fb[CORNER_COLUMN] - 80, fb[CORNER_COLUMN] - 21 + 1) if 0 <= y < h]
    assert corner, "column 212 has rows above its foot"
    corner_share = sum(1 for y in corner if k[CORNER_COLUMN, y] in floor) / len(corner)
    corner_before = sum(1 for y in corner if s[CORNER_COLUMN, y] in floor)
    assert corner_share >= FLOOR_SHARE, (
        f"at least {FLOOR_SHARE:.0%} of column 212 above the foot is floor, got {corner_share:.0%}"
    )
    assert corner_before == 0, f"column 212 showed no floor before the cut, got {corner_before} px"

    # (d) the left window is the first back-right window, mirrored onto the left wall
    for sx in range(226, 251):
        for sy in range(60, 128):
            if 62 + (sx - 226) / 2 <= sy <= 111 + (sx - 226) / 2:
                assert k[309 - sx, sy + 55] == s[sx, sy], (
                    f"the mirrored window pixel ({309 - sx}, {sy + 55}) must equal ({sx}, {sy})"
                )


def test_knee_ac2_manifest():
    if not (REPO / KNEE_MANIFEST).exists():
        pytest.fail(f"{KNEE_MANIFEST} is missing")
    src_manifest = json.loads((REPO / COWORK_MANIFEST).read_text())
    manifest = json.loads((REPO / KNEE_MANIFEST).read_text())

    expected = {
        "kind": "cowork",
        "source": COWORK,
        "source_manifest": COWORK_MANIFEST,
        "model": src_manifest["model"],
        "prompt": src_manifest["prompt"],
        "seed": src_manifest["seed"],
        "size": list(SIZE),
        "post_process": POST_PROCESS,
    }
    missing = set(expected) - set(manifest)
    assert not missing, (
        f"the manifest records every field AC-2 names: missing {sorted(missing)}, "
        f"got {sorted(manifest)}"
    )
    for key, value in expected.items():
        assert manifest[key] == value, f"manifest {key!r} is {value!r}, got {manifest[key]!r}"
