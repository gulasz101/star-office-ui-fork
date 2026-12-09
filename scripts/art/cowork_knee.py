"""Make the knee-high cowork shell from the published one (GUL-2966, B2a).

The generated cowork `frontend/v3/assets/town/cowork/cowork.png` has full-height front walls,
although its prompt asked for walls cut down to knee height. They hide the front half of the
floor, so desks, spots and characters drawn there look like they stand on a wall.

This module makes a second shell from the first one, offline: `cut_front_walls()` cuts the two
front walls down to 20 px (12 px of wall under the wall's own 8 px top cap) and fills the floor
they hid with the floor that is already visible; `fix_left_window()` replaces the back-left
window (generated at the wrong angle, and only visible once the front wall is gone) with a mirror
copy of the first back-right window. The published file stays as it is.

    uv run python scripts/art/cowork_knee.py

writes `cowork_knee.png` and its manifest next to `cowork.png`. No network, no API key.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
COWORK_DIR = ROOT / "frontend" / "v3" / "assets" / "town" / "cowork"
SRC = COWORK_DIR / "cowork.png"
SRC_MANIFEST = COWORK_DIR / "cowork.png.manifest.json"
OUT = COWORK_DIR / "cowork_knee.png"
OUT_MANIFEST = COWORK_DIR / "cowork_knee.png.manifest.json"

# the picture's measurements, px, x right and y down (GUL-2966 spec, "Ruling: the cut is
# exactly this algorithm")
WALL_H, KNEE, CAP, POST, CX, CY = 91, 12, 8, 10, 209, 217
LEFT_SHIFTS = range(48, 241, 16)    # back-left wall: copy from (x + 2j, y - j)
RIGHT_SHIFTS = range(54, 241, 16)   # back-right wall: copy from (x - 2j, y - j)
STEPS = sorted(
    ((16 * (a - b), 8 * (a + b)) for a in range(-14, 15) for b in range(-14, 15) if (a, b) != (0, 0)),
    key=lambda t: (t[0] ** 2 + 4 * t[1] ** 2, t),
)

POST_PROCESS = (
    "scripts/art/cowork_knee.py: front walls cut to 20 px (12 px wall + 8 px cap), "
    "hidden floor filled from the visible floor; back-left window replaced by a mirror of "
    "the first back-right window"
)


def back_base(x: float) -> float:
    """The y of the back walls' foot in column x."""
    return 222.5 - x / 2 if x < 208 else 13 + x / 2


def cut_front_walls(src: Image.Image) -> tuple[Image.Image, int]:
    """Cut the two front walls to knee height; returns (new RGBA image, missed pixels)."""
    W, H = src.size
    S = src.load()
    cols = [x for x in range(W) if any(S[x, y][3] for y in range(H))]
    xmin, xmax = cols[0], cols[-1]
    fb = {x: max(y for y in range(H) if S[x, y][3]) for x in cols}   # each column's foot

    def in_cut(x, y):
        return xmin + POST <= x <= xmax - POST and KNEE + CAP <= fb[x] - y <= WALL_H

    def visible_floor(x, y):
        return (xmin + POST <= x <= xmax - POST and 0 <= y < H
                and back_base(x) + 2 < y < fb[x] - WALL_H)

    out = src.copy()
    O = out.load()
    misses = 0
    for x in range(xmin + POST, xmax - POST + 1):
        for d in range(KNEE, KNEE + CAP):            # the cap moves down onto the knee wall
            O[x, fb[x] - d] = S[x, fb[x] - (d + WALL_H - CAP + 1 - KNEE)]
        for d in range(KNEE + CAP, WALL_H + 1):      # everything above it is cut
            y = fb[x] - d
            px = None
            if y > back_base(x) + 1:                 # floor: mirror through the centre, else a tile step
                for sx, sy in [(2 * CX - x, 2 * CY - y)] + [(x + dx, y + dy) for dx, dy in STEPS]:
                    if sx in fb and visible_floor(sx, sy):
                        px = S[sx, sy]
                        break
            else:                                    # back wall seen past the corner: copy along the wall
                for j in (LEFT_SHIFTS if x < CX else RIGHT_SHIFTS):
                    sx, sy = (x + 2 * j if x < CX else x - 2 * j), y - j
                    if (sx in fb and 0 <= sy < H and not in_cut(sx, sy)
                            and sy <= back_base(sx) and S[sx, sy][3]):
                        px = S[sx, sy]
                        break
            if px is None:
                misses += 1
            else:
                O[x, y] = px
    return out, misses


def fix_left_window(src: Image.Image, cut: Image.Image) -> Image.Image:
    """Paint the wrong-angle left window out, then mirror the first back-right window in."""
    S, K = src.load(), cut.load()
    out = cut.copy()
    O = out.load()
    for x in range(54, 92):                        # paint the wrong-angle window out with the plain panel
        for y in range(108, int(back_base(x)) - 3):
            O[x, y] = K[x + 64, y - 32]
    for sx in range(226, 251):                     # mirror the first back-right window onto the left wall
        for sy in range(60, 128):
            if 62 + (sx - 226) / 2 <= sy <= 111 + (sx - 226) / 2:
                O[309 - sx, sy + 55] = S[sx, sy]
    return out


def manifest(src_manifest: dict) -> dict:
    """The new file's provenance: the source, and the source's model, prompt and seed."""
    return {
        "kind": "cowork",
        "source": SRC.relative_to(ROOT).as_posix(),
        "source_manifest": SRC_MANIFEST.relative_to(ROOT).as_posix(),
        "model": src_manifest["model"],
        "prompt": src_manifest["prompt"],
        "seed": src_manifest["seed"],
        "size": [416, 320],
        "post_process": POST_PROCESS,
    }


def main() -> int:
    src = Image.open(SRC).convert("RGBA")
    cut, misses = cut_front_walls(src)
    knee = fix_left_window(src, cut)
    if knee.size != src.size:
        print(f"cowork_knee.png: the cut is {knee.size}, expected {src.size}", file=sys.stderr)
        return 1

    changed = sum(1 for a, b in zip(src.getdata(), knee.getdata()) if a != b)
    if OUT.exists():
        shipped = Image.open(OUT).convert("RGBA")
        if shipped.size == knee.size and shipped.tobytes() == knee.tobytes():
            print(f"cowork_knee.png: {changed} px changed, {misses} missed (unchanged, not rewritten)")
            return 0
        print("cowork_knee.png: the shipped file differs; shipped files stay", file=sys.stderr)
        return 1

    OUT.parent.mkdir(parents=True, exist_ok=True)
    knee.save(OUT)
    OUT_MANIFEST.write_text(
        json.dumps(manifest(json.loads(SRC_MANIFEST.read_text())), indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"cowork_knee.png: {changed} px changed, {misses} missed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
