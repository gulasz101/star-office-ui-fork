"""Red-stage tests for GUL-2670 - the art generator draws the isometric town (G2).

Companion of test_artgen.py (GUL-2601). Same hygiene rules: no $HOME, no host paths,
every fixture is built here at check time, the repo root comes from `git rev-parse
--show-toplevel`, so the M1 Air and GitHub CI see the same result.

The contract these tests pin down (green implements it, spec in GUL-2670):

  scripts/art/prompts.json
      camera      2:1 isometric, in our own words, no game names
      roof / prop_add / cowork_add          the three add-on blocks
      footprints  name -> [w, h, lift]      one entry per subject
      houses / props / cowork / furniture   the four subject sections

  scripts/art/postprocess.py
      TILE_W = 32, TILE_H = 16
      sprite_size([w, h, lift]) -> ((w + h) * 16, (w + h) * 8 + lift)

  scripts/art/generate.py
      dry_run() prints `size: <w>x<h>` per subject and keeps the ESTIMATE line
      run() fits each subject to sprite_size(footprints[name]) and writes that size
      into the manifest, without the top-down camera guard.

  scripts/art/perspective.py is gone: it flagged exactly the isometric shapes now wanted.
"""

from __future__ import annotations

import importlib
import json
import re
import socket
import subprocess
import sys
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image, ImageDraw

# The style-block rules of art-pipeline "Clean provenance": our own words only.
GAME_NAMES = ("pokemon", "stardew", "zelda", "animal crossing", "harvest moon", "rpg maker")

# Footprints and sizes straight from the GUL-2670 rulings.
EXPECTED_SIZES = {
    "cottage": (288, 288),    # houses: 10 x 8 tiles, lift 144
    "cowork": (416, 320),     # 14 x 12 tiles, lift 112
    "rug_blue": (48, 24),     # 2 x 1 tiles, lift 0
    "bed": (48, 56),          # 2 x 1 tiles, lift 32
}


# ---------------------------------------------------------------------------
# repo / module plumbing (same shape as test_artgen.py)
# ---------------------------------------------------------------------------

def _repo_root() -> Path:
    out = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=Path(__file__).resolve().parent,
        capture_output=True, text=True, check=True,
    )
    return Path(out.stdout.strip()).resolve()


REPO = _repo_root()
ART = REPO / "scripts" / "art"
SECTIONS = ("houses", "props", "cowork", "furniture")


def _load(name: str):
    """Import a scripts/art module (and make scripts/ importable for gen_office01_art)."""
    for path in (str(ART), str(REPO / "scripts")):
        if path not in sys.path:
            sys.path.insert(0, path)
    return importlib.import_module(name)


def _prompts() -> dict:
    return json.loads((ART / "prompts.json").read_text())


def _subjects(data: dict) -> dict[str, str]:
    """(section, name) -> expanded prompt, for every subject in the four sections."""
    out: dict[tuple[str, str], str] = {}
    for section in SECTIONS:
        block = data.get(section)
        assert isinstance(block, dict) and block, (
            f"prompts.json needs a non-empty {section!r} section, got {type(block).__name__}"
        )
        for name, text in block.items():
            assert isinstance(text, str) and text.strip(), f"{section}/{name} is an empty prompt"
            out[(section, name)] = text
    return out


def _set1_palette() -> dict[str, tuple[int, int, int]]:
    sys.path.insert(0, str(REPO / "scripts" / "v3"))
    base = importlib.import_module("gen_office01_art")
    return {name: rgb for (name, _hex), rgb in zip(base.PALETTE, base.PALETTE_RGB)}


def _house_jpeg(w: int = 640, h: int = 512) -> bytes:
    """A JPEG on white: gable roof and front wall, in the set-1 palette."""
    pal = _set1_palette()
    img = Image.new("RGB", (w, h), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.polygon([(90, 230), (320, 120), (550, 230)], fill=pal["wood_dark"])
    draw.rectangle([110, 230, 530, 470], fill=pal["wood"])
    draw.rectangle([380, 360, 450, 470], fill=pal["wood_deep"])
    buf = BytesIO()
    img.save(buf, "JPEG", quality=95)
    return buf.getvalue()


def _map_furniture() -> dict[str, set[tuple[int, int]]]:
    """name -> {(w, h)} tile footprints, from the `furniture` layer of every interior map."""
    maps = REPO / "frontend" / "v3" / "maps" / "interiors"
    found: dict[str, set[tuple[int, int]]] = {}
    for path in sorted(maps.glob("*.json")):
        data = json.loads(path.read_text())
        for layer in data.get("layers", []):
            if layer.get("name") != "furniture":
                continue
            for obj in layer.get("objects", []):
                name = obj.get("name")
                width, height = obj.get("width"), obj.get("height")
                assert name, f"{path.name}: a furniture object has no name"
                assert width and height, f"{path.name}: furniture {name} has no size"
                assert width % 32 == 0 and height % 32 == 0, (
                    f"{path.name}: furniture {name} is {width}x{height}, not on the 32 px tile grid"
                )
                found.setdefault(name, set()).add((width // 32, height // 32))
    return found


def _asks_for_top_down(text: str) -> bool:
    """True when a prompt ASKS for a top-down view.

    A negation ("This is NOT a top-down view") is not a request - the camera block the
    spec mandates carries that sentence - so only an unnegated mention counts.
    """
    low = text.lower()
    for match in re.finditer(r"top[- ]?down", low):
        before = low[max(0, match.start() - 16):match.start()]
        if not re.search(r"\b(not|never|no)\b", before):
            return True
    return False


# ---------------------------------------------------------------------------
# AC-1: the isometric camera block and the add-on of every expanded prompt
# ---------------------------------------------------------------------------

def test_iso_ac1_camera_block():
    data = _prompts()

    camera = data.get("camera")
    assert isinstance(camera, str) and camera.strip(), "prompts.json needs the camera block"
    low = camera.lower()
    assert "isometric" in low, f"the camera block is not isometric:\n{camera}"
    assert "2:1" in camera, f"the camera block does not name the 2:1 projection:\n{camera}"
    assert "diamond" in low, (
        f"the camera block does not describe the diamond footprint:\n{camera}"
    )
    assert "3/4" not in camera, f"the camera block still asks for the old 3/4 view:\n{camera}"
    assert "not an isometric" not in low, (
        f"the camera block still denies being isometric:\n{camera}"
    )
    assert not _asks_for_top_down(camera), (
        f"the camera block still asks for a top-down view:\n{camera}"
    )
    named = [name for name in GAME_NAMES if name in low]
    assert not named, f"the camera block names {named}; prompts use our own words only"

    roof = data.get("roof")
    prop_add = data.get("prop_add")
    cowork_add = data.get("cowork_add")
    for key, text in (("roof", roof), ("prop_add", prop_add), ("cowork_add", cowork_add)):
        assert isinstance(text, str) and text.strip(), f"prompts.json needs the {key} block"

    subjects = _subjects(data)
    for (section, name), text in subjects.items():
        assert camera in text, (
            f"{section}/{name} does not carry the camera block verbatim"
        )
        if name == "cowork":
            addon, label = cowork_add, "cowork_add"
        elif section == "houses":
            addon, label = roof, "roof"
        else:
            addon, label = prop_add, "prop_add"
        assert addon in text, f"{section}/{name} does not carry the {label} block"
        named = [game for game in GAME_NAMES if game in text.lower()]
        assert not named, (
            f"{section}/{name} names {named}; prompts use our own words only"
        )


# ---------------------------------------------------------------------------
# AC-2: footprint + lift per subject, the sprite_size formula, the cowork and
#       the map furniture, and the dry run
# ---------------------------------------------------------------------------

def test_iso_ac2_sizes_and_subjects(tmp_path, monkeypatch, capsys):
    post = _load("postprocess")
    sprite_size = getattr(post, "sprite_size", None)
    assert callable(sprite_size), (
        "scripts/art/postprocess.py needs sprite_size(footprint) -> (width, height)"
    )
    assert (post.TILE_W, post.TILE_H) == (32, 16), (
        f"a tile must stay a 32x16 px diamond, got {(post.TILE_W, post.TILE_H)}"
    )

    # the formula of the ruling, at the three sizes it names
    assert sprite_size([10, 8, 144]) == EXPECTED_SIZES["cottage"], (
        f"sprite_size([10, 8, 144]) is {sprite_size([10, 8, 144])}, "
        f"want {EXPECTED_SIZES['cottage']}"
    )
    assert sprite_size([14, 12, 112]) == EXPECTED_SIZES["cowork"], (
        f"sprite_size([14, 12, 112]) is {sprite_size([14, 12, 112])}, "
        f"want {EXPECTED_SIZES['cowork']}"
    )
    assert sprite_size([2, 1, 32]) == EXPECTED_SIZES["bed"], (
        f"sprite_size([2, 1, 32]) is {sprite_size([2, 1, 32])}, want {EXPECTED_SIZES['bed']}"
    )
    assert sprite_size([3, 2, 10]) == ((3 + 2) * 16, (3 + 2) * 8 + 10), (
        "sprite_size is not (w + h) * 16 x (w + h) * 8 + lift"
    )

    data = _prompts()
    subjects = _subjects(data)
    footprints = data.get("footprints")
    assert isinstance(footprints, dict) and footprints, (
        "prompts.json needs a 'footprints' object: name -> [w, h, lift]"
    )
    for (section, name), _text in subjects.items():
        assert name in footprints, f"{section}/{name} has no footprint in prompts.json"
        fp = footprints[name]
        assert isinstance(fp, (list, tuple)) and len(fp) == 3, (
            f"footprint of {name} must be [w, h, lift], got {fp!r}"
        )
        assert all(isinstance(v, int) and v >= 0 for v in fp), (
            f"footprint of {name} must be three non-negative ints, got {fp!r}"
        )

    # the cowork shell and its desk are their own subjects
    assert "cowork" in data["cowork"], "prompts.json needs the cowork subject"
    assert "cowork_desk" in data["cowork"], "prompts.json needs the cowork_desk subject"
    assert list(footprints["cowork"])[:2] == [14, 12], (
        f"cowork footprint must be the 14x12 map footprint, got {footprints['cowork']}"
    )

    # every furniture piece of the maps is a subject with the map's footprint
    furniture = _map_furniture()
    assert furniture, "no furniture found in frontend/v3/maps/interiors/*.json"
    for name, sizes in sorted(furniture.items()):
        assert name in data["furniture"], (
            f"furniture {name} from the interior maps is not a prompts.json subject"
        )
        assert name in footprints, f"furniture {name} has no footprint"
        fp = list(footprints[name])
        assert len(sizes) == 1, f"furniture {name} has conflicting map sizes: {sorted(sizes)}"
        (w, h) = next(iter(sizes))
        assert fp[:2] == [w, h], (
            f"furniture {name} footprint is {fp[:2]}, the maps say {w}x{h} tiles"
        )

    # the dry run prints the size per subject and the estimate, with no file and no network
    def _no_network(*args, **kwargs):
        raise AssertionError("the dry run opened a socket")

    monkeypatch.setattr(socket, "socket", _no_network)
    monkeypatch.setattr(socket, "create_connection", _no_network)

    gen = _load("generate")
    out = tmp_path / "dry"
    before = sorted(p for p in (REPO / "assets" / "generated").rglob("*") if p.is_file())
    code = gen.main([
        "--backend", "gemini", "--kinds", "cowork,bed",
        "--batch", "x", "--dry-run", "--out-root", str(out),
    ])
    assert code == 0, f"the dry run exited {code}"
    printed = capsys.readouterr().out
    assert "size: 416x320" in printed, f"the dry run did not print the cowork size:\n{printed}"
    assert "size: 48x56" in printed, f"the dry run did not print the bed size:\n{printed}"
    assert "ESTIMATE: 2 images, 0.13 USD" in printed, (
        f"the dry run did not print the estimate:\n{printed}"
    )
    assert not out.exists() or not any(out.rglob("*")), "the dry run wrote files"
    after = sorted(p for p in (REPO / "assets" / "generated").rglob("*") if p.is_file())
    assert before == after, "the dry run wrote under assets/generated"


# ---------------------------------------------------------------------------
# AC-3: the fake-backend run writes each sprite at its subject size, and the
#       top-down camera guard is gone
# ---------------------------------------------------------------------------

def test_iso_ac3_run_sizes(tmp_path):
    gen = _load("generate")
    jpeg = _house_jpeg()
    calls = []

    class FakeBackend:
        name = "fake"
        model = "fake-model-1"

        def generate(self, prompt, seed):
            calls.append((prompt, seed))
            return jpeg

    kinds = ["cottage", "cowork", "rug_blue"]
    out = tmp_path / "out"
    manifests = gen.run(FakeBackend(), kinds=kinds, out_root=out, batch="b1", variants=1)
    assert len(manifests) == len(kinds), (
        f"expected {len(kinds)} manifests, got {len(manifests)}"
    )
    assert len(calls) == len(kinds), f"generate() was called {len(calls)} times for {len(kinds)} subjects"

    batch = out / "b1"
    for kind in kinds:
        want = EXPECTED_SIZES[kind]
        png = batch / f"{kind}_v1.png"
        assert png.is_file(), f"missing {png.name} in {sorted(p.name for p in batch.iterdir())}"
        assert Image.open(png).size == want, (
            f"{png.name} is {Image.open(png).size}, want {want}"
        )

        manifest = batch / f"{png.name}.manifest.json"
        assert manifest.is_file(), f"missing {manifest.name}"
        meta = json.loads(manifest.read_text())
        assert list(meta["size"]) == list(want), (
            f"{manifest.name} says size {meta['size']}, want {list(want)}"
        )
        faults = " ".join(str(f) for f in meta.get("faults", []))
        assert "bottom_edge" not in faults and "roof_skew" not in faults, (
            f"{manifest.name} carries a removed camera-guard fault: {faults}"
        )

    assert not (ART / "perspective.py").exists(), (
        "scripts/art/perspective.py still exists; the top-down camera guard must be gone"
    )
