"""Red-stage tests for GUL-2955 - loops made from one base picture (C).

Runs the same on the M1 Air and in GitHub CI: no network, no $HOME, no host paths,
every fixture comes from the repo itself, the repo root comes from
`git rev-parse --show-toplevel`, batches go under tmp_path.

The contract these tests pin down (the green stage implements it):

  scripts/art/loops.json
      {"note": str, "edit": str,
       "loops": {name: {"prop": str, "base": "assets/generated/...", "headroom": int,
                        "frames": [str, ...]}}}
      six loops: steam_pot, tv_flicker, paint_dots, cauldron_bubbles, monitor_glow,
      cat_basket_loop. cat_basket_loop has 1 frame, the others 3.

  scripts/art/generate.py
      load_loops(path=LOOPS_PATH) -> dict
      loop_prompt(prompts, loops, name, frame) -> edit + " " + frame line + " " + camera
      loop_size(prompts, loops, name) -> size_for(prompts, prop) with headroom on the height
      run(backend, kinds, out_root, batch, variants=1, prompts=None, seed=0, loops=None)
          a loop kind writes <loop>_v<n>_<f>.{png,raw.png} + .manifest.json, calling
          backend.generate(prompt, seed, reference=base_bytes) once per frame
      dry_run prints `== <loop> frame <f> (loop)`, `size:`, `base:` and counts every frame

  scripts/art/postprocess.py
      fit_loop_frame(frame_bytes, base_bytes, size, headroom) -> RGBA (w, h + headroom),
      the piece's sprite in the bottom h rows, the headroom rows above it

  scripts/art/gemini_backend.py
      generate(prompt, seed, reference=None): with a reference, parts are
      [{"inlineData": {"mimeType": "image/png", "data": <b64>}}, {"text": prompt}]
"""

from __future__ import annotations

import base64
import hashlib
import importlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image


# ---------------------------------------------------------------------------
# repo / module plumbing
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

LOOPS = {
    "steam_pot",
    "tv_flicker",
    "paint_dots",
    "cauldron_bubbles",
    "monitor_glow",
    "cat_basket_loop",
}
SINGLE_FRAME = {"cat_basket_loop"}

# Clean provenance: no game, franchise or view that the town is not drawn in.
BANNED = ("pokemon", "stardew", "top-down", "nintendo", "zelda")

STEAM_SIZE = "32x64"   # stove sprite (32x48) + 16 px of headroom
CAT_SIZE = "32x48"     # cat_basket sprite (32x48), no headroom


def _load(name: str):
    """Import a scripts/art module (and make scripts/ importable for flux_room_gen)."""
    for path in (str(ART), str(REPO / "scripts")):
        if path not in sys.path:
            sys.path.insert(0, path)
    return importlib.import_module(name)


def _cli(args) -> subprocess.CompletedProcess:
    env = {k: v for k, v in os.environ.items() if k != "GEMINI_API_KEY"}
    return subprocess.run(
        [sys.executable, "scripts/art/generate.py", *args],
        cwd=REPO, capture_output=True, text=True, env=env,
    )


def _loops_data() -> dict:
    path = ART / "loops.json"
    assert path.is_file(), (
        "scripts/art/loops.json is missing - the loop prompts and their base pictures "
        "are data, not code (GUL-2955)"
    )
    data = json.loads(path.read_text())
    assert isinstance(data, dict), "loops.json must hold a JSON object"
    return data


def _base_path(loops: dict, name: str) -> Path:
    base = loops["loops"][name]["base"]
    assert isinstance(base, str) and base, f"loop {name} needs a base path"
    assert not Path(base).is_absolute(), f"loop {name} base must be repo-relative: {base}"
    assert ".." not in Path(base).parts, f"loop {name} base may not climb out: {base}"
    assert Path(base).parts[:2] == ("assets", "generated"), (
        f"loop {name} base must live under assets/generated/: {base}"
    )
    path = REPO / base
    assert path.is_file(), f"loop {name} base does not exist: {base}"
    return path


class _RecordingBackend:
    """A fake that records every call and hands the reference picture back as the frame."""

    name = "fake"
    model = "fake-model-1"

    def __init__(self):
        self.calls: list[dict] = []

    def generate(self, prompt: str, seed: int, reference=None) -> bytes:
        self.calls.append({"prompt": prompt, "seed": seed, "reference": reference})
        assert reference is not None, "a loop frame was generated without its base picture"
        return reference


class _FluxNameBackend(_RecordingBackend):
    """A backend that names itself flux; run() must refuse loops for it up front."""

    name = "flux"
    model = "black-forest-labs/FLUX.2-klein-4B"


# ---------------------------------------------------------------------------
# AC-1: the loop data is clean, the camera block is in every frame prompt, the
#       dry run prices every frame and writes nothing
# ---------------------------------------------------------------------------

def test_loop_ac1_data_and_dry_run(tmp_path):
    gen = _load("generate")
    prompts = gen.load_prompts()
    loops = _loops_data()

    edit = loops.get("edit")
    assert isinstance(edit, str) and edit.strip(), "loops.json needs the shared edit block"
    assert isinstance(loops.get("loops"), dict), "loops.json needs a 'loops' object"
    data = loops["loops"]
    assert set(data) == LOOPS, f"loops.json must hold the six loops {sorted(LOOPS)}, got {sorted(data)}"

    for name, loop in data.items():
        prop = loop.get("prop")
        assert isinstance(prop, str) and prop, f"loop {name} needs a prop"
        assert prop in prompts["footprints"], (
            f"loop {name} prop {prop!r} has no footprint in prompts.json"
        )
        _base_path(loops, name)

        headroom = loop.get("headroom")
        assert isinstance(headroom, int) and not isinstance(headroom, bool), (
            f"loop {name} needs an integer headroom, got {headroom!r}"
        )
        assert headroom >= 0, f"loop {name} headroom must be >= 0, got {headroom}"

        frames = loop.get("frames")
        assert isinstance(frames, list) and frames, f"loop {name} needs at least one frame line"
        for frame, line in enumerate(frames):
            assert isinstance(line, str) and line.strip(), (
                f"loop {name} frame {frame} is empty"
            )

    assert len(data["cat_basket_loop"]["frames"]) == 1, "cat_basket_loop has one frame"
    for name in LOOPS - SINGLE_FRAME:
        assert len(data[name]["frames"]) == 3, f"loop {name} has three frames"

    # Clean words: the edit block and every frame line, not the camera block.
    lines = [edit] + [line for loop in data.values() for line in loop["frames"]]
    for line in lines:
        low = line.lower()
        for word in BANNED:
            assert word not in low, f"a loop prompt line names {word!r}: {line!r}"

    camera = prompts["camera"]
    assert "isometric" in camera.lower(), "the prompts.json camera block lost 'isometric'"
    for name, loop in data.items():
        for frame in range(len(loop["frames"])):
            text = gen.loop_prompt(prompts, loops, name, frame)
            assert camera in text, (
                f"{name} frame {frame} does not carry the camera block verbatim"
            )
            assert "isometric" in text.lower(), (
                f"{name} frame {frame} does not say isometric"
            )

    out = tmp_path / "dry"
    proc = _cli([
        "--backend", "gemini", "--kinds", "steam_pot,cat_basket_loop",
        "--batch", "x", "--out-root", str(out), "--dry-run",
    ])
    assert proc.returncode == 0, (
        f"dry run failed (exit {proc.returncode}):\n{proc.stdout}\n{proc.stderr}"
    )
    stdout = proc.stdout

    blocks = re.findall(r"^== .*$", stdout, re.M)
    assert len(blocks) == 4, f"dry run must print 4 frame blocks, got {blocks}"
    for frame in range(3):
        assert f"== steam_pot frame {frame} (loop)" in blocks, (
            f"dry run did not print steam_pot frame {frame}:\n{stdout}"
        )
    assert "== cat_basket_loop frame 0 (loop)" in blocks, (
        f"dry run did not print the cat_basket_loop frame:\n{stdout}"
    )

    assert stdout.count(f"size: {STEAM_SIZE}") == 3, (
        f"steam_pot frames must print 3 x size {STEAM_SIZE}:\n{stdout}"
    )
    assert stdout.count(f"size: {CAT_SIZE}") == 1, (
        f"cat_basket_loop must print size {CAT_SIZE} once:\n{stdout}"
    )

    for name in ("steam_pot", "cat_basket_loop"):
        base = data[name]["base"]
        assert f"base: {base}" in stdout, f"dry run did not print {name}'s base {base}"
        for frame in range(len(data[name]["frames"])):
            assert data[name]["frames"][frame] in stdout, (
                f"dry run did not print {name} frame {frame}'s prompt"
            )

    assert "ESTIMATE: 4 images, 0.27 USD" in stdout, (
        f"the estimate line is wrong:\n{stdout}"
    )

    written = [p for p in out.rglob("*") if p.is_file()] if out.exists() else []
    assert written == [], f"the dry run wrote {len(written)} file(s): {written}"


# ---------------------------------------------------------------------------
# AC-2: each frame is cut like the prop's sprite plus headroom, every frame
#       carries its base, the manifest is full, bad bases and flux refuse first
# ---------------------------------------------------------------------------

def test_loop_ac2_frames_line_up_and_refusals(tmp_path):
    gen = _load("generate")
    pp = _load("postprocess")
    prompts = gen.load_prompts()
    loops = _loops_data()

    out = tmp_path / "L"
    fake = _RecordingBackend()
    gen.run(fake, kinds=["steam_pot", "cat_basket_loop"], out_root=out, batch="L1")
    batch = out / "L1"

    frame_counts = {
        name: len(loops["loops"][name]["frames"])
        for name in ("steam_pot", "cat_basket_loop")
    }
    for name, count in frame_counts.items():
        for frame in range(count):
            stem = f"{name}_v1_{frame}"
            assert (batch / f"{stem}.png").is_file(), f"missing {stem}.png"
            assert (batch / f"{stem}.raw.png").is_file(), f"missing {stem}.raw.png"
            assert (batch / f"{stem}.png.manifest.json").is_file(), (
                f"missing {stem}.png.manifest.json"
            )

    total = sum(frame_counts.values())
    assert len(fake.calls) == total, f"expected {total} backend calls, got {len(fake.calls)}"

    # Every frame call carried its loop's base picture and its own frame prompt.
    expected = []
    for name in ("steam_pot", "cat_basket_loop"):
        base_bytes = _base_path(loops, name).read_bytes()
        for frame in range(frame_counts[name]):
            expected.append(
                (gen.loop_prompt(prompts, loops, name, frame), base_bytes)
            )
    assert [c["prompt"] for c in fake.calls] == [text for text, _ in expected], (
        "a frame was sent a prompt that is not edit + frame line + camera"
    )
    assert [c["reference"] for c in fake.calls] == [data for _, data in expected], (
        "a frame was sent without its loop's base picture"
    )

    steam_seeds = {c["seed"] for c in fake.calls[: frame_counts["steam_pot"]]}
    assert len(steam_seeds) == 1, (
        f"all steam_pot frames share one seed, got {sorted(steam_seeds)}"
    )

    # A frame from the unchanged base is the prop's sprite in the bottom rows.
    steam_base = _base_path(loops, "steam_pot").read_bytes()
    piece = pp.postprocess(steam_base, size=(32, 48))
    for frame in range(frame_counts["steam_pot"]):
        path = batch / f"steam_pot_v1_{frame}.png"
        img = Image.open(path)
        img.load()
        assert img.size == (32, 64), f"{path.name} is {img.size}, want (32, 64)"
        img = img.convert("RGBA")
        px = img.load()
        opaque = [
            (x, y) for y in range(16) for x in range(32) if px[x, y][3] != 0
        ]
        assert opaque == [], (
            f"{path.name}: {len(opaque)} headroom pixel(s) are not transparent, "
            f"e.g. {opaque[0]}"
        )
        assert img.crop((0, 16, 32, 64)).tobytes() == piece.tobytes(), (
            f"{path.name}: the bottom 48 rows are not the stove's sprite"
        )

    cat_base = _base_path(loops, "cat_basket_loop").read_bytes()
    cat = Image.open(batch / "cat_basket_loop_v1_0.png")
    cat.load()
    assert cat.size == (32, 48), f"the cat frame is {cat.size}, want (32, 48)"
    assert cat.convert("RGBA").tobytes() == pp.postprocess(cat_base, size=(32, 48)).tobytes(), (
        "the cat frame is not the cat_basket's sprite"
    )

    manifest = json.loads((batch / "steam_pot_v1_0.png.manifest.json").read_text())
    plain_keys = {
        "kind", "variant", "backend", "model", "prompt", "seed", "size",
        "raw", "png", "palette", "created_at", "faults",
    }
    loop_keys = {"loop", "frame", "prop", "base", "base_sha256", "headroom"}
    missing = (plain_keys | loop_keys) - set(manifest)
    assert missing == set(), f"the loop manifest is missing {sorted(missing)}"

    assert manifest["loop"] == "steam_pot"
    assert manifest["frame"] == 0
    assert manifest["prop"] == "stove"
    assert manifest["base"] == loops["loops"]["steam_pot"]["base"]
    assert manifest["base_sha256"] == hashlib.sha256(steam_base).hexdigest(), (
        "base_sha256 is not the sha256 of the base picture"
    )
    assert manifest["headroom"] == 16
    assert manifest["kind"] == "steam_pot"
    assert tuple(manifest["size"]) == (32, 64)
    assert manifest["backend"] == "fake"
    assert manifest["model"] == fake.model
    assert manifest["prompt"] == fake.calls[0]["prompt"]
    assert manifest["seed"] == fake.calls[0]["seed"]
    assert manifest["raw"] == "steam_pot_v1_0.raw.png"
    assert manifest["png"] == "steam_pot_v1_0.png"
    assert isinstance(manifest["faults"], list)

    # A base outside assets/generated/ is refused before anything is written or called.
    outside = json.loads(json.dumps(loops))
    outside["loops"]["steam_pot"]["base"] = "../outside.png"
    dirty = _RecordingBackend()
    out2 = tmp_path / "R"
    with pytest.raises(SystemExit) as excinfo:
        gen.run(dirty, kinds=["steam_pot"], out_root=out2, batch="R1", loops=outside)
    assert excinfo.value.code == 1, "a base outside assets/generated/ must exit 1"
    assert not (out2 / "R1").exists(), "a refused run created its batch directory"
    assert dirty.calls == [], "a refused run called the backend"

    # The flux backend cannot edit a reference picture; refuse it before any call.
    flux = _FluxNameBackend()
    out3 = tmp_path / "F"
    with pytest.raises(SystemExit) as excinfo:
        gen.run(flux, kinds=["steam_pot"], out_root=out3, batch="F1", loops=loops)
    assert excinfo.value.code == 1, "a flux loop run must exit 1"
    assert not (out3 / "F1").exists(), "a refused flux run created its batch directory"
    assert flux.calls == [], "a refused flux run called the backend"


# ---------------------------------------------------------------------------
# AC-3: the Gemini backend sends exactly one inline PNG reference before the
#       text when given one, and today's body when not
# ---------------------------------------------------------------------------

def test_loop_ac3_gemini_sends_the_reference():
    gb = _load("gemini_backend")
    key = "AIzaSENTINEL-not-a-real-secret-0000"
    answer = b"\x89PNG\r\n\x1a\nfake-reply"
    bodies: list[dict] = []

    def transport(url, headers, body):
        bodies.append(json.loads(body))
        payload = {"candidates": [{"content": {"parts": [
            {"inlineData": {"mimeType": "image/png",
                            "data": base64.b64encode(answer).decode()}},
        ]}}]}
        return 200, {"Content-Type": "application/json"}, json.dumps(payload).encode()

    backend = gb.GeminiBackend(key, transport=transport)
    reference = b"PNGBYTES"
    data = backend.generate("p", 1, reference=reference)

    assert data == answer, "the backend did not return the reply image"
    parts = bodies[0]["contents"][0]["parts"]
    assert len(parts) == 2, f"a reference request carries two parts, got {parts}"
    assert parts[0] == {
        "inlineData": {
            "mimeType": "image/png",
            "data": base64.b64encode(reference).decode(),
        }
    }, f"the reference is not the first part as an inline PNG: {parts[0]}"
    assert parts[1] == {"text": "p"}, f"the prompt is not the second part: {parts[1]}"
    assert key not in json.dumps(bodies[0]), "the key leaked into the request body"

    backend.generate("p", 1)
    assert bodies[1] == {
        "contents": [{"parts": [{"text": "p"}]}],
        "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
    }, f"the no-reference body changed: {bodies[1]}"
    assert "inlineData" not in json.dumps(bodies[1]), (
        "a request without a reference must not carry an inline image"
    )
    assert key not in json.dumps(bodies[1]), "the key leaked into the request body"
