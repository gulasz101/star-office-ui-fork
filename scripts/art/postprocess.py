#!/usr/bin/env python3
"""Turn one generated JPEG into a Lodge town house sprite (GUL-2601, AC-2).

The three steps are deliberately separate, because each has its own failure mode:

  key      flood fill from the frame border over the near-white background, so the
           white INSIDE a window frame (unreachable from the border) survives. A plain
           "make white transparent" pass eats every window pane - the fixture in
           scripts/art/tests/test_artgen.py has an enclosed white window for exactly
           that reason.
  fit      shrink into the house footprint, aspect preserved, bottom-anchored, with one
           transparent pixel of margin on every edge. The shrink is a MAJORITY vote
           (`shrink_majority`, GUL-3008): the picture is mapped to the palette at full
           size, then each sprite pixel takes the colour that covers most of its block of
           source pixels. Nearest sampling would pick one source pixel per sprite pixel,
           so a single JPEG speck or a pixel of the keyer's pale halo becomes a sprite
           pixel - the stray dots the owner saw on the b2/b3 contact sheets.
  palette  the shared set-1 palette, applied by the existing quantiser in
           scripts/v3/gen_office01_art.py - imported, never copied. That module owns
           the palette (it is what the shipped office/town art was quantised through),
           so a second copy here would be a second source of truth.

Sprite size: the town is drawn in one 2:1 isometric projection, so a tile is a 32 x 16 px
diamond (`TILE_W`, `TILE_H`; frontend/v3/src/iso.js) and a `w` x `h` tile footprint covers
`(w + h) * 16` x `(w + h) * 8` px on screen. A subject's sprite adds its lift (the object's
height in px) on top of that box, so the renderer can place it by its footprint alone:
`sprite_size([10, 8, 144])` is the 288 x 288 px cottage.
"""

from __future__ import annotations

import sys
from io import BytesIO
from pathlib import Path

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
V3_SCRIPTS = REPO_ROOT / "scripts" / "v3"
if str(V3_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(V3_SCRIPTS))

# The one palette. `gen_office01_art` declares it once for every v3 asset (AC3 of SOU-158).
import gen_office01_art as base  # noqa: E402  (path set up above)

# One tile of the town: a 32 x 16 px diamond in the 2:1 isometric projection.
TILE_W = 32
TILE_H = 16


def sprite_size(footprint) -> tuple[int, int]:
    """`[w, h, lift]` in tiles and px -> the sprite's (width, height) in px.

    The screen bounding box of a w x h tile diamond is (w + h) half-tiles wide and
    (w + h) quarter-tiles tall; the lift is the object's own height above that box.
    """
    w, h, lift = footprint
    return ((w + h) * (TILE_W // 2), (w + h) * (TILE_H // 2) + lift)


# The house subject (10 x 8 tiles, lift 144) is the default everywhere: it is what a
# caller that names no subject gets, and it is the size the renderer places a house at.
HOUSE_FOOTPRINT = sprite_size([10, 8, 144])

PALETTE = {name: rgb for (name, _hex), rgb in zip(base.PALETTE, base.PALETTE_RGB)}
PALETTE_RGB = list(PALETTE.values())
PALETTE_NAME = "office-01 set 1 (scripts/v3/gen_office01_art.py PALETTE, 32 colours)"

# A pixel counts as background when it is (nearly) white. 232 rather than 255: a JPEG
# background is not flat, and the generator's "pure white" is never quite pure. The
# flood fill is what keeps this safe - the tolerance only ever reaches pixels connected
# to the frame border.
WHITE_MIN = 232

# The previous town art set (GUL-2494) asked FLUX for a magenta key instead of white.
# Kept as a fallback so a backend that ignores the white instruction still keys out.
MAGENTA = (255, 0, 255)
MAGENTA_TOL = 60


def _is_background(rgb) -> bool:
    r, g, b = rgb[:3]
    if r >= WHITE_MIN and g >= WHITE_MIN and b >= WHITE_MIN:
        return True
    return (
        abs(r - MAGENTA[0]) <= MAGENTA_TOL
        and g <= MAGENTA_TOL
        and abs(b - MAGENTA[2]) <= MAGENTA_TOL
    )


def key_background(img: Image.Image) -> Image.Image:
    """Flood fill the background from the frame border and make it transparent.

    Only background-coloured pixels CONNECTED to the border are cleared, so an enclosed
    white window pane (surrounded by a dark frame) stays opaque.
    """
    img = img.convert("RGBA")
    px = img.load()
    w, h = img.size

    seen = bytearray(w * h)
    stack = [(x, 0) for x in range(w)]
    stack += [(x, h - 1) for x in range(w)]
    stack += [(0, y) for y in range(h)]
    stack += [(w - 1, y) for y in range(h)]

    while stack:
        x, y = stack.pop()
        if not (0 <= x < w and 0 <= y < h):
            continue
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        if not _is_background(px[x, y]):
            continue
        px[x, y] = (0, 0, 0, 0)
        stack.append((x + 1, y))
        stack.append((x - 1, y))
        stack.append((x, y + 1))
        stack.append((x, y - 1))
    return img


def shrink_majority(img: Image.Image, size) -> Image.Image:
    """Shrink an RGBA picture to exactly `size` by the majority of each source block.

    The picture is palette-mapped and its alpha binarised at full size first, so the vote
    is between palette colours and transparency only - never between two blends. Each
    output pixel takes the value that covers most of its block of source pixels, so one
    speck in a flat face, or one pixel of the keyer's pale halo on an outline, loses the
    vote instead of becoming the sprite pixel.

    Ties: an opaque colour beats transparency (outlines stay), then the darker colour wins
    (lowest r + g + b), then the one first in PALETTE_RGB. A purely transparent block, and
    a block whose colours tie on all of the above, are settled by the same ordering.
    """
    q = base.quantise(img.convert("RGBA"), palette=PALETTE_RGB)
    cw, ch = q.size
    nw, nh = size
    src = q.load()
    out = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
    dst = out.load()
    order = {rgb: index for index, rgb in enumerate(PALETTE_RGB)}
    clear = (0, 0, 0, 0)

    for j in range(nh):
        ya = j * ch // nh
        yb = max(ya + 1, (j + 1) * ch // nh)
        for i in range(nw):
            xa = i * cw // nw
            xb = max(xa + 1, (i + 1) * cw // nw)
            counts: dict = {}
            for y in range(ya, yb):
                for x in range(xa, xb):
                    r, g, b, a = src[x, y]
                    value = (r, g, b, 255) if a else clear
                    counts[value] = counts.get(value, 0) + 1
            dst[i, j] = min(
                counts,
                key=lambda v: (
                    -counts[v],
                    0 if v[3] else 1,
                    v[0] + v[1] + v[2],
                    order.get(v[:3], len(order)),
                ),
            )
    return out


def _fit_metrics(img: Image.Image, size):
    """The bbox, content crop and placement `fit` uses; one source for both callers."""
    img = img.convert("RGBA")
    w, h = size
    inner_w, inner_h = max(1, w - 2), max(1, h - 2)

    bbox = img.getchannel("A").getbbox()
    content = img.crop(bbox) if bbox else img
    cw, ch = content.size
    if cw == 0 or ch == 0:  # pragma: no cover - an empty image has no bbox
        return bbox, content, 0, 0, max(1, (w - 1) // 2), h - 1

    scale = min(inner_w / cw, inner_h / ch)
    nw = max(1, min(inner_w, int(round(cw * scale))))
    nh = max(1, min(inner_h, int(round(ch * scale))))
    return bbox, content, nw, nh, max(1, (w - nw) // 2), h - 1 - nh


def fit(img: Image.Image, size=HOUSE_FOOTPRINT) -> Image.Image:
    """Scale the content into `size` with NEAREST, bottom-anchored, 1 px transparent border.

    The border is part of the sprite contract: the renderer puts the house on a tile lot,
    and an opaque edge pixel would bleed over the grass when the sprite is placed on a
    tile boundary. So the content is fitted into (w - 2, h - 2) and pasted one pixel in.
    """
    _bbox, content, nw, nh, x0, y0 = _fit_metrics(img, size)
    if nw == 0 or nh == 0:  # pragma: no cover - an empty image has no bbox
        return Image.new("RGBA", size, (0, 0, 0, 0))

    resized = content.resize((nw, nh), Image.NEAREST)
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    out.paste(resized, (x0, y0), resized)
    return out


def _fit_majority(img: Image.Image, size) -> Image.Image:
    """The `fit` placement (same bbox, same 1 px transparent border) with a majority shrink."""
    _bbox, content, nw, nh, x0, y0 = _fit_metrics(img, size)
    if nw == 0 or nh == 0:  # pragma: no cover - an empty image has no bbox
        return Image.new("RGBA", size, (0, 0, 0, 0))

    scaled = shrink_majority(content, (nw, nh))
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    out.paste(scaled, (x0, y0), scaled)
    return out


def postprocess(jpeg_bytes: bytes, size=HOUSE_FOOTPRINT) -> Image.Image:
    """JPEG bytes -> keyed, fitted, palette-locked RGBA sprite of exactly `size`."""
    raw = Image.open(BytesIO(jpeg_bytes))
    raw.load()
    keyed = key_background(raw)
    fitted = _fit_majority(keyed, size)
    # quantise() also binarises alpha, so no semi-transparent halo can survive as an
    # off-palette blend, and it zeroes the RGB of transparent pixels.
    return base.quantise(fitted, palette=PALETTE_RGB)


def fit_loop_frame(frame_bytes: bytes, base_bytes: bytes, size, headroom: int) -> Image.Image:
    """Cut a loop frame exactly like the base's sprite, with `headroom` px above it.

    The base picture decides the placement: the frame is cropped to the base's alpha bbox
    and pasted where `fit(base, size)` pastes the piece, so an unchanged frame is the
    piece's own sprite. `headroom` rows sit above it for steam or vapour; the top of the
    frame (above the base's bbox) is scaled into them.
    """
    frame = key_background(Image.open(BytesIO(frame_bytes)))
    base_img = key_background(Image.open(BytesIO(base_bytes)))
    if frame.size != base_img.size:
        frame = frame.resize(base_img.size, Image.NEAREST)

    w, h = size
    bbox, _content, nw, nh, x0, y0 = _fit_metrics(base_img, size)
    out = Image.new("RGBA", (w, h + headroom), (0, 0, 0, 0))
    if bbox is None or nw == 0 or nh == 0:  # pragma: no cover - a base has content
        return base.quantise(out, palette=PALETTE_RGB)

    resized = shrink_majority(frame.crop(bbox), (nw, nh))
    out.paste(resized, (x0, y0 + headroom), resized)

    if headroom > 0:
        left, top, right, bottom = bbox
        # `e` is the part of the base's own height that the headroom rows would cover.
        e = round(headroom * (bottom - top) / nh)
        band = frame.crop((left, max(0, top - e), right, top))
        if band.height >= 1:
            band = shrink_majority(band, (nw, headroom))
            out.paste(band, (x0, y0), band)

    return base.quantise(out, palette=PALETTE_RGB)


def check_sprite(img: Image.Image, size=HOUSE_FOOTPRINT) -> list[str]:
    """Report "size" / "border" / "colour" faults. Empty list means the sprite is usable."""
    faults: list[str] = []

    if tuple(img.size) != tuple(size):
        faults.append(
            f"size: {img.size[0]}x{img.size[1]}, want {size[0]}x{size[1]}"
        )
        # Border and palette checks on a wrong-sized canvas are noise, not evidence.
        return faults

    img = img.convert("RGBA")
    w, h = img.size
    px = img.load()

    border = [(x, 0) for x in range(w)]
    border += [(x, h - 1) for x in range(w)]
    border += [(0, y) for y in range(h)]
    border += [(w - 1, y) for y in range(h)]
    opaque_border = [p for p in border if px[p[0], p[1]][3] != 0]
    if opaque_border:
        faults.append(
            f"border: {len(opaque_border)} border pixel(s) are not transparent, "
            f"e.g. {opaque_border[0]}"
        )

    palette = set(PALETTE_RGB)
    off = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if (r, g, b) not in palette:
                off.append(((x, y), (r, g, b)))
    if off:
        faults.append(
            f"colour: {len(off)} pixel(s) outside the set-1 palette, e.g. {off[0]}"
        )
    return faults
