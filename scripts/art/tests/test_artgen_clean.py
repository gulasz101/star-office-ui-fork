"""Red-stage tests for GUL-3008 - sprites without stray pixels, batches re-made from raws.

Companion of test_artgen.py / test_artgen_iso.py / test_artgen_loops.py. Same hygiene:
no $HOME, no host paths, nothing read from outside the repo, the repo root comes from
`git rev-parse --show-toplevel`, every fixture is built here at check time, batches live
under pytest's tmp_path. So the M1 Air and GitHub CI see the same result.

The contract these tests pin down (the green stage implements it):

  scripts/art/postprocess.py
      postprocess(bytes, size) and fit_loop_frame(frame, base, size, headroom) shrink by
      MAJORITY, not by picking one source pixel. A single stray pixel, or a 1 px pale
      line, inside a flat area must not survive into the sprite; a half-transparent block
      keeps its own opaque colour (the alpha composite must not wash it out); and one
      real 1408x768 raw still fits in under 10 s.

  scripts/art/generate.py
      --reprocess SRC --batch NEW [--out-root DIR] [--backend ...]
          re-cuts every sprite of the existing batch directory SRC from the .raw.png next
          to it, into out-root/NEW, with no backend, no key and no network. SRC is left
          byte-for-byte alone. Refuses (exit 1, nothing written): a NEW that already
          holds files, an SRC that does not exist, a loop frame whose recorded
          base_sha256 no longer matches the base file, and --reprocess with --dry-run.

  scripts/art/loops.json
      steam_pot and cauldron_bubbles ask for thick, outlined steam on plain white; every
      other loop and top-level key stays exactly as it was.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw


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


def _load(name: str):
    for path in (str(ART), str(REPO / "scripts")):
        if path not in sys.path:
            sys.path.insert(0, path)
    import importlib

    return importlib.import_module(name)


def _cli(args, env_extra=None) -> subprocess.CompletedProcess:
    """Run generate.py with no API key and no flux interpreter in the environment.

    A --reprocess run must not need either; a run that builds any backend dies here.
    """
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in ("GEMINI_API_KEY", "SOU_FLUX_PYTHON")
    }
    env.update(env_extra or {})
    return subprocess.run(
        [sys.executable, "scripts/art/generate.py", *args],
        cwd=REPO, capture_output=True, text=True, env=env,
    )


def _tree_hashes(directory: Path) -> dict:
    return {
        p.relative_to(directory).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(directory.rglob("*"))
        if p.is_file()
    }


# ---------------------------------------------------------------------------
# fixtures: built here, at check time, from one helper each
# ---------------------------------------------------------------------------

CANVAS = (200, 200)
SQUARE = (40, 40, 160, 160)   # a flat square, well inside the frame border
SPECK = (200, 70, 60)         # one stray pixel of a colour the flat square never has
PALE = (238, 239, 241)        # a pale 1 px ring: above WHITE_MIN, so only majority drops it
WHITE = (255, 255, 255)

# A sprite tiny enough that every source block of the shrink is many pixels wide.
TINY = (32, 32)


def _png(img: Image.Image) -> bytes:
    buf = BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def _flat_colour(pp) -> tuple:
    """A set-1 palette colour, so the quantiser at the end of postprocess is a no-op."""
    return tuple(pp.PALETTE_RGB[8])


def _square(colour, specks=False, ring=None) -> Image.Image:
    """A flat square on plain white; optional 1 px specks and a 1 px pale ring inside it."""
    img = Image.new("RGB", CANVAS, WHITE)
    draw = ImageDraw.Draw(img)
    draw.rectangle([SQUARE[0], SQUARE[1], SQUARE[2] - 1, SQUARE[3] - 1], fill=colour)
    if specks:
        # Single pixels on a diagonal: no two touch, so no downscale block can find more
        # than one of them - a majority drops them, nearest sampling keeps some.
        for i in range(SQUARE[0] + 4, SQUARE[2] - 4, 2):
            img.putpixel((i, i), SPECK)
    if ring is not None:
        draw.rectangle(
            [SQUARE[0] + 12, SQUARE[1] + 12, SQUARE[2] - 13, SQUARE[3] - 13],
            outline=ring, width=1,
        )
    return img


def _block(pp, alpha: int):
    """A solid square block of one palette colour, drawn at `alpha`; (colour, png)."""
    colour = tuple(pp.PALETTE_RGB[20])
    img = Image.new("RGBA", CANVAS, WHITE + (255,))
    ImageDraw.Draw(img).rectangle([50, 50, 149, 149], fill=colour + (alpha,))
    return colour, _png(img)


def _strays(sprite: Image.Image, colour) -> list:
    """Pixels that are not `colour`: exactly the stray pixels the shrink must not make."""
    out = []
    for y in range(sprite.size[1]):
        for x in range(sprite.size[0]):
            r, g, b, a = sprite.convert("RGBA").getpixel((x, y))
            if a and (r, g, b) != tuple(colour):
                out.append(((x, y), (r, g, b, a)))
    return out


# ---------------------------------------------------------------------------
# AC-1: the shrink is a majority vote, and a real raw fits in the time budget
# ---------------------------------------------------------------------------

def test_clean_ac1_majority_shrink_drops_specks_and_pale_ring():
    pp = _load("postprocess")
    colour = _flat_colour(pp)

    clean = pp.postprocess(_png(_square(colour)), size=TINY)
    dirty = pp.postprocess(_png(_square(colour, specks=True, ring=PALE)), size=TINY)

    # The fixture has to be a flat square in, a flat square out - otherwise the
    # comparison below proves nothing.
    assert not _strays(clean, colour), (
        "fixture: the flat square did not come back as one colour: "
        f"{_strays(clean, colour)[:3]}"
    )
    clean_opaque = sum(1 for p in clean.convert("RGBA").getdata() if p[3])
    assert clean_opaque > 200, f"fixture: the flat square shrank to {clean_opaque} px"

    strays = _strays(dirty, colour)
    assert not strays, (
        f"{len(strays)} stray pixel(s) survived postprocess' downscale, e.g. {strays[:3]}: "
        "the shrink must take the majority of each source block, not one source pixel"
    )
    dirty_opaque = sum(1 for p in dirty.convert("RGBA").getdata() if p[3])
    assert abs(dirty_opaque - clean_opaque) <= 8, (
        f"the sprite changed shape: {dirty_opaque} opaque px, the flat one has {clean_opaque}"
    )

    frame = pp.fit_loop_frame(
        _png(_square(colour, specks=True, ring=PALE)), _png(_square(colour)), TINY, 8
    )
    frame_strays = _strays(frame, colour)
    assert not frame_strays, (
        f"fit_loop_frame kept {len(frame_strays)} stray pixel(s), e.g. {frame_strays[:3]}: "
        "loop frames shrink by the same majority as the piece they belong to"
    )
    frame_opaque = sum(1 for p in frame.convert("RGBA").getdata() if p[3])
    assert frame_opaque > 200, f"the loop frame lost the piece: {frame_opaque} opaque px"


def test_clean_ac1_half_transparent_block_keeps_its_colour():
    pp = _load("postprocess")
    colour, semi_png = _block(pp, 128)
    _same_colour, opaque_png = _block(pp, 255)

    semi = pp.postprocess(semi_png, size=TINY)
    opaque = pp.postprocess(opaque_png, size=TINY)

    assert semi.convert("RGBA").tobytes() == opaque.convert("RGBA").tobytes(), (
        "a half-transparent block came out different from the same block drawn opaque: "
        "the alpha composite washed the colour out instead of keeping it"
    )
    kept = sum(1 for p in semi.convert("RGBA").getdata() if p[3] and p[:3] == colour)
    assert kept >= 100, (
        f"only {kept} px kept the block's colour {colour}; the 50%-alpha block washed "
        "out to a blend"
    )


def test_clean_ac1_one_real_raw_under_ten_seconds():
    pp = _load("postprocess")
    raw_path = REPO / "assets" / "generated" / "town" / "batches" / "b2" / "stove_v1.raw.png"
    assert raw_path.is_file(), f"the fixture raw is missing: {raw_path}"

    raw = raw_path.read_bytes()
    started = time.monotonic()
    sprite = pp.postprocess(raw, size=(32, 48))
    elapsed = time.monotonic() - started

    assert sprite.size == (32, 48), f"the raw was not fitted: {sprite.size}"
    assert elapsed < 10.0, (
        f"{raw_path.name} took {elapsed:.1f} s to post-process; the budget is 10 s"
    )


# ---------------------------------------------------------------------------
# AC-2: --reprocess re-makes a batch from its own raws, and refuses the bad cases
# ---------------------------------------------------------------------------

LOOP = "cat_basket_loop"   # one frame, headroom 0: the cheapest loop to re-cut


class _FakeBackend:
    """A backend that returns the same picture for every prompt: no key, no network."""

    name = "fake"
    model = "fake-model"

    def __init__(self, data: bytes):
        self.data = data
        self.calls = []

    def generate(self, prompt, seed, reference=None):
        self.calls.append((prompt, seed, reference))
        return self.data


def _source_batch(tmp_path: Path):
    """A batch with one house sprite and one loop frame, made through generate.run."""
    pp = _load("postprocess")
    gen = _load("generate")
    out = tmp_path / "batches"
    raw = _png(_square(_flat_colour(pp), specks=True))
    gen.run(_FakeBackend(raw), kinds=["cottage", LOOP], out_root=out, batch="src")
    src = out / "src"
    assert (src / "cottage_v1.raw.png").is_file(), "fixture: no house raw was written"
    assert (src / f"{LOOP}_v1_0.raw.png").is_file(), "fixture: no loop raw was written"
    return out, src


def test_clean_ac2_reprocess_remakes_from_raws_without_a_backend(tmp_path):
    out, src = _source_batch(tmp_path)
    before = _tree_hashes(src)

    # No GEMINI_API_KEY in the environment: a run that needs one cannot succeed.
    proc = _cli(["--reprocess", str(src), "--batch", "fresh", "--out-root", str(out)])
    assert proc.returncode == 0, (
        f"--reprocess failed (exit {proc.returncode}) with no key:\n"
        f"{proc.stdout}\n{proc.stderr}"
    )
    target = out / "fresh"
    assert target.is_dir(), f"--reprocess wrote no batch directory: {proc.stdout}"

    raws = sorted(src.glob("*.raw.png"))
    assert len(raws) >= 2, f"fixture: the source batch holds {len(raws)} raw(s)"
    for raw in raws:
        name = raw.name[: -len(".raw.png")]
        got = target / f"{name}.png"
        assert got.is_file(), (
            f"--reprocess did not re-make {name}.png; it wrote "
            f"{sorted(p.name for p in target.iterdir())}"
        )
        assert Image.open(got).convert("RGBA").tobytes() == (
            Image.open(src / f"{name}.png").convert("RGBA").tobytes()
        ), f"{name}.png was not re-cut from {raw.name} the way the batch was made"

        manifest = target / f"{name}.png.manifest.json"
        assert manifest.is_file(), f"--reprocess wrote no manifest for {name}.png"
        old = json.loads((src / f"{name}.png.manifest.json").read_text())
        new = json.loads(manifest.read_text())
        for key in ("kind", "png", "raw", "size", "loop", "frame", "base", "base_sha256"):
            if key not in old:
                continue
            assert new.get(key) == old[key], (
                f"the re-made manifest changed {key}: {new.get(key)!r} != {old[key]!r}"
            )

    assert _tree_hashes(src) == before, "--reprocess modified the source batch"

    # --backend flux with no SOU_FLUX_PYTHON: a run that builds a backend cannot succeed.
    proc = _cli([
        "--reprocess", str(src), "--batch", "fresh-flux",
        "--out-root", str(out), "--backend", "flux",
    ])
    assert proc.returncode == 0, (
        f"--reprocess built a backend (flux, no interpreter in the environment) and "
        f"failed with exit {proc.returncode}:\n{proc.stdout}\n{proc.stderr}"
    )
    assert (out / "fresh-flux").is_dir(), "--reprocess --backend flux wrote no batch"


def test_clean_ac2_refusals(tmp_path):
    out, src = _source_batch(tmp_path)
    proc = _cli(["--reprocess", str(src), "--batch", "done", "--out-root", str(out)])
    assert proc.returncode == 0, f"fixture: the first --reprocess failed:\n{proc.stderr}"
    done = _tree_hashes(out / "done")

    def refuse(args, why):
        result = _cli(args)
        assert result.returncode != 0, (
            f"--reprocess accepted {why} (exit 0); it must refuse:\n{result.stdout}"
        )
        return result

    # 1. an existing target: a batch is write-once, re-processing included
    refuse(
        ["--reprocess", str(src), "--batch", "done", "--out-root", str(out)],
        "an existing target batch",
    )
    assert _tree_hashes(out / "done") == done, "a refused run overwrote the target batch"

    # 2. a missing source
    refuse(
        ["--reprocess", str(out / "no-such-batch"), "--batch", "never", "--out-root", str(out)],
        "a missing source batch",
    )
    assert not (out / "never").exists(), "a refused run created a target batch"

    # 3. a loop frame whose base picture changed since the batch was made
    moved = tmp_path / "moved"
    shutil.copytree(src, moved)
    loop_manifest = moved / f"{LOOP}_v1_0.png.manifest.json"
    data = json.loads(loop_manifest.read_text())
    data["base_sha256"] = "0" * 64
    loop_manifest.write_text(json.dumps(data, indent=2) + "\n")
    refuse(
        ["--reprocess", str(moved), "--batch", "rebuilt", "--out-root", str(out)],
        "a loop frame whose base no longer matches its recorded base_sha256",
    )
    assert not (out / "rebuilt").exists(), "a refused run created a target batch"

    # 4. --dry-run: it prints prompts and never writes, so the two cannot be combined
    refuse(
        ["--reprocess", str(src), "--batch", "dry", "--out-root", str(out), "--dry-run"],
        "--reprocess together with --dry-run",
    )
    assert not (out / "dry").exists(), "a refused --dry-run created a batch"


# ---------------------------------------------------------------------------
# AC-3: thick outlined steam on plain white, and nothing else moves
# ---------------------------------------------------------------------------

def _digest(value) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


# scripts/art/loops.json at master 8813643, per key: what the GUL-3008 rewrite must leave
# alone. Note and edit are shared by every loop; the four other loops are untouched.
BASE_TOP = {
    "note": "158e0f07c25229a7e009548e85469fc82c197d8ec32f0ddf6d88346a862880ec",
    "edit": "832b721e13e9dcc10089ab6c02e212c06a463d91c17cf976a72dbadefd7e1176",
}
BASE_LOOPS = {
    "tv_flicker": "bad55ce8f01c37ff26ef3e09c1cd7d990226235ae70cec1704aa443e83edbb3d",
    "paint_dots": "a0a92d633e15de395a622f5d5544e46f721a2352344b7bfa339c9fffe3017dac",
    "monitor_glow": "f9d4e4089d059d7c43a1958c9aef886c7605dcbcddff43fdb09c09617e2d3db9",
    "cat_basket_loop": "e534f73050cfae8ffd56948f3abc0a7c6763433d627c2f6d01d72f501ce578c6",
}
STEAM_LOOPS = {
    # the steam loops keep their prop, base picture and headroom; only frames change
    "steam_pot": ("stove", "assets/generated/town/batches/b2/stove_v1.raw.png", 16),
    "cauldron_bubbles": ("cauldron", "assets/generated/town/batches/b2/cauldron_v1.raw.png", 16),
}


def test_clean_ac3_steam_loops_are_thick_outlined_and_rest_unchanged():
    loops = json.loads((ART / "loops.json").read_text())
    data = loops["loops"]
    failures: list[str] = []

    if list(loops) != ["note", "edit", "loops"]:
        failures.append(f"top-level keys {list(loops)} != ['note', 'edit', 'loops']")
    for key, want in BASE_TOP.items():
        got = _digest(loops.get(key))
        if got != want:
            failures.append(f"loops.json {key!r} changed ({got} != {want})")

    for name, want in BASE_LOOPS.items():
        if name not in data:
            failures.append(f"loop {name} is gone")
            continue
        got = _digest(data[name])
        if got != want:
            failures.append(f"loop {name} changed but GUL-3008 only touches the steam loops")

    for name, (prop, base, headroom) in STEAM_LOOPS.items():
        loop = data.get(name)
        if loop is None:
            failures.append(f"loop {name} is gone")
            continue
        if (loop.get("prop"), loop.get("base"), loop.get("headroom")) != (prop, base, headroom):
            failures.append(
                f"loop {name} moved: prop/base/headroom is "
                f"{loop.get('prop')!r}/{loop.get('base')!r}/{loop.get('headroom')!r}, "
                f"want {prop!r}/{base!r}/{headroom!r}"
            )
        frames = loop.get("frames")
        if not isinstance(frames, list) or len(frames) != 3:
            failures.append(f"loop {name} must keep its three frames, got {frames!r}")
            continue
        for index, line in enumerate(frames):
            low = str(line).lower()
            if "thick" not in low:
                failures.append(f"{name} frame {index} does not ask for THICK steam: {line!r}")
            if "outline" not in low and "outlined" not in low:
                failures.append(f"{name} frame {index} does not ask for an OUTLINE: {line!r}")
            if "white" not in low:
                failures.append(f"{name} frame {index} does not ask for it on plain WHITE: {line!r}")
            smoke = ("steam",) if name == "steam_pot" else ("steam", "vapour")
            if not any(word in low for word in smoke):
                failures.append(f"{name} frame {index} does not say what rises: {line!r}")

    assert not failures, "loops.json does not do AC-3:\n  " + "\n  ".join(failures)
