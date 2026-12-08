#!/usr/bin/env python3
"""Lodge town sprite generator (GUL-2601 / B-tool of GUL-2572).

One image in, one house or prop sprite out, with the provenance the art rules require
(AGENTS.md: model, prompt, seed, post-process, next to every generated file).

    # what it would cost, and the exact prompts - no key, no network, no files
    uv run python scripts/art/generate.py --backend gemini \\
        --kinds cottage,manor --batch b0 --variants 2 --dry-run

    # the real thing (the key is read from the environment, never a flag)
    GEMINI_API_KEY=... uv run python scripts/art/generate.py \\
        --backend gemini --kinds cottage --batch b0 --variants 2

    # FLUX fallback: runs scripts/art/flux_worker.py under the Mac venv interpreter
    SOU_FLUX_PYTHON=~/.venvs/sou-flux/bin/python \\
        uv run python scripts/art/generate.py --backend flux --kinds cottage --batch f0

Backends: Gemini first (gemini-3.1-flash-image held the camera in 6/6 calls, GUL-2581),
FLUX.2-klein-4B as the fallback that needs no network and no paid key.

Output, per image, under <out-root>/<batch>/:
    <kind>_v<n>.png             the sprite: keyed, fitted to its subject's size, set-1 palette
    <kind>_v<n>.raw.png         the untouched generation
    <kind>_v<n>.png.manifest.json   model, prompt, seed, size, palette, size/border/colour faults

A batch directory is write-once. A second run into the same batch refuses (exit 1)
BEFORE it calls the backend: re-running a batch must never silently mix two generations
under one manifest set, and it must never cost money for images it then overwrites.

Prompts are data, not code: scripts/art/prompts.json holds the camera block, the roof
nudge, the props add, the cowork add and one subject line per house kind, yard prop, cowork
part and interior furniture piece. The camera block is repeated verbatim in every prompt on
purpose - that repetition IS the style lock.

Every subject has a footprint of w x h tiles and a lift in px in the same file, and its
sprite is `sprite_size(footprint)` (postprocess.py): the bounding box of its footprint in the
town's 2:1 isometric projection plus the object's height.

Ambient loops are a second kind of subject: scripts/art/loops.json names each loop, the
furniture piece it sits on, its base picture and one line per frame. A loop frame is an edit
of that base picture (sent as the reference with every frame prompt) and is cut exactly like
the piece's sprite plus its headroom, so the frames match each other and the piece they are
drawn over.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

from PIL import Image

ART_DIR = Path(__file__).resolve().parent
REPO_ROOT = ART_DIR.parents[1]
PROMPTS_PATH = ART_DIR / "prompts.json"
LOOPS_PATH = ART_DIR / "loops.json"
DEFAULT_OUT_ROOT = REPO_ROOT / "assets" / "generated" / "town" / "batches"

from postprocess import (  # noqa: E402  (same directory, plain module import)
    HOUSE_FOOTPRINT,
    PALETTE_NAME,
    check_sprite,
    fit_loop_frame,
    postprocess,
    sprite_size,
)

# Measured, not guessed: GUL-2581 spent ~$0.40 on six gemini-3.1-flash-image calls.
PRICE_PER_IMAGE_USD = 0.067

GEMINI_MODEL = "gemini-3.1-flash-image"
FLUX_MODEL = "black-forest-labs/FLUX.2-klein-4B"
DEFAULT_FLUX_PYTHON = "~/.venvs/sou-flux/bin/python"

PROMPT_KEYS = (
    "camera",
    "roof",
    "prop_add",
    "cowork_add",
    "houses",
    "props",
    "cowork",
    "furniture",
    "footprints",
)

# The four subject sections: a kind is looked up in all of them, in this order.
SECTIONS = ("houses", "props", "cowork", "furniture")


def _die(message: str):
    """Exit 1 with the message on stderr.

    SystemExit(1) rather than SystemExit(message): the factory's checks compare the exit
    code, and a string makes the code the string.
    """
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(1)


# ---------------------------------------------------------------------------
# prompts
# ---------------------------------------------------------------------------

def load_prompts(path=PROMPTS_PATH) -> dict:
    path = Path(path)
    if not path.is_file():
        _die(f"{path} is missing - the prompts are data, see scripts/art/prompts.json")
    data = json.loads(path.read_text())
    missing = [key for key in PROMPT_KEYS if key not in data]
    if missing:
        _die(f"{path.name} is missing {missing}")
    if not data["houses"]:
        _die(f"{path.name} has no house prompts")
    return data


def load_loops(path=LOOPS_PATH) -> dict:
    path = Path(path)
    if not path.is_file():
        _die(f"{path} is missing - the loop prompts are data, see scripts/art/loops.json")
    data = json.loads(path.read_text())
    if not isinstance(data, dict) or not isinstance(data.get("loops"), dict):
        _die(f"{path.name} needs a 'loops' object")
    if not isinstance(data.get("edit"), str) or not data["edit"].strip():
        _die(f"{path.name} needs the shared 'edit' block")
    return data


def section_of(prompts: dict, name: str):
    """The section a subject lives in, or None when prompts.json does not know it."""
    for section in SECTIONS:
        if name in prompts[section]:
            return section
    return None


def prompt_for(prompts: dict, name: str) -> str:
    section = section_of(prompts, name)
    if not section:
        known = sorted(n for section in SECTIONS for n in prompts[section])
        _die(f"no prompt for {name!r}; known subjects: {', '.join(known)}")
    return prompts[section][name]


def footprint_for(prompts: dict, name: str) -> tuple[int, int, int]:
    """(w, h, lift) for one subject; a subject without one is an error, not a guess."""
    footprint = prompts["footprints"].get(name)
    if not footprint:
        _die(f"no footprint for {name!r} in prompts.json - every subject needs [w, h, lift]")
    return tuple(footprint)


def size_for(prompts: dict, name: str) -> tuple[int, int]:
    return sprite_size(footprint_for(prompts, name))


def loop_prompt(prompts: dict, loops: dict, name: str, frame: int) -> str:
    """The shared edit block, then one frame line, then the camera block verbatim."""
    return (
        loops["edit"]
        + " "
        + loops["loops"][name]["frames"][frame]
        + " "
        + prompts["camera"]
    )


def loop_size(prompts: dict, loops: dict, name: str) -> tuple[int, int]:
    """The prop's sprite size with the loop's headroom added to the height."""
    loop = loops["loops"][name]
    width, height = size_for(prompts, loop["prop"])
    return (width, height + loop["headroom"])


def _loop_base(loops: dict, name: str) -> Path:
    """The base picture: a repo-relative file under assets/generated/, nothing else."""
    raw = loops["loops"][name].get("base")
    if not isinstance(raw, str) or not raw:
        _die(f"loop {name} needs a base picture")
    rel = Path(raw)
    if rel.is_absolute() or ".." in rel.parts or rel.parts[:2] != ("assets", "generated"):
        _die(f"loop {name} base must be a repo-relative file under assets/generated/: {raw}")
    path = REPO_ROOT / rel
    if not path.is_file():
        _die(f"loop {name} base does not exist: {raw}")
    return path


def _loop_plan(prompts: dict, loops: dict, name: str):
    """(prop, base path, loop size) for one loop, checked before any output exists."""
    loop = loops["loops"][name]
    prop = loop.get("prop")
    if not isinstance(prop, str) or not prop or prop not in prompts["footprints"]:
        _die(f"loop {name} needs a prop with a footprint in prompts.json")
    headroom = loop.get("headroom")
    if not isinstance(headroom, int) or isinstance(headroom, bool) or headroom < 0:
        _die(f"loop {name} needs a headroom of 0 or more")
    return prop, _loop_base(loops, name), loop_size(prompts, loops, name)


def _kind_list(raw, prompts, loops=None):
    loop_names = list((loops or {}).get("loops", {}))
    if raw:
        names = [part.strip() for part in raw.split(",") if part.strip()]
    else:
        names = list(prompts["houses"])
    known = set(loop_names) | {
        name for section in SECTIONS for name in prompts[section]
    }
    unknown = [n for n in names if n not in known]
    if unknown:
        _die(
            f"unknown kind(s) {unknown} - see scripts/art/prompts.json and "
            f"scripts/art/loops.json; known: {', '.join(sorted(known))}"
        )
    return names


# ---------------------------------------------------------------------------
# backends
# ---------------------------------------------------------------------------

class FluxBackend:
    """FLUX fallback: one worker subprocess per image, under its own interpreter.

    The interpreter is checked in __init__, i.e. before any batch directory exists, so a
    missing venv is a clear error and never a half-written batch.
    """

    name = "flux"
    model = FLUX_MODEL

    def __init__(self, python=None, worker=None):
        python = python or os.environ.get("SOU_FLUX_PYTHON") or DEFAULT_FLUX_PYTHON
        python = os.path.expanduser(python)
        if not (Path(python).is_file() and os.access(python, os.X_OK)):
            _die(
                f"flux backend needs its interpreter at {python} - set SOU_FLUX_PYTHON "
                f"to the venv python that has torch + diffusers (the interpreter is "
                f"missing or not executable)"
            )
        self.python = python
        self.worker = Path(worker) if worker else ART_DIR / "flux_worker.py"
        # run() sets this to the subject's size, so the worker paints the right canvas.
        self.size = HOUSE_FOOTPRINT

    def generate(self, prompt: str, seed: int, reference=None) -> bytes:
        if reference is not None:
            _die("loops need --backend gemini: every frame edits the loop's base picture")
        with tempfile.TemporaryDirectory(prefix="sou-art-flux-") as tmp:
            job = Path(tmp) / "job.json"
            out = Path(tmp) / "raw.png"
            job.write_text(
                json.dumps(
                    {"prompt": prompt, "seed": seed, "size": list(self.size)}
                )
            )
            proc = subprocess.run(
                [self.python, str(self.worker), "--job", str(job), "--out", str(out)],
                capture_output=True,
                text=True,
            )
            if proc.returncode != 0 or not out.is_file():
                detail = (proc.stderr or proc.stdout or "").strip()[-600:]
                _die(f"flux worker failed (exit {proc.returncode}): {detail}")
            return out.read_bytes()


def make_backend(name: str):
    if name == "flux":
        return FluxBackend()
    if name == "gemini":
        from gemini_backend import GeminiBackend  # imported late: a dry run needs no key

        return GeminiBackend(os.environ.get("GEMINI_API_KEY", ""))
    _die(f"unknown backend {name!r}")


# ---------------------------------------------------------------------------
# the run
# ---------------------------------------------------------------------------

def _seed_for(seed: int, index: int, variant: int) -> int:
    """Deterministic and readable: kind index * 100 + variant."""
    return seed + index * 100 + (variant - 1)


def _set_backend_size(backend, size) -> None:
    """Tell a backend that paints on its own canvas (FLUX) the subject's size.

    Duck-typed on purpose: the Gemini path and the fakes in the tests take a prompt and a
    seed only, so a `size` attribute is a capability, not part of the backend contract.
    """
    if hasattr(backend, "size"):
        backend.size = size


def run(
    backend, kinds, out_root, batch, variants=1, prompts=None, seed=0, loops=None
) -> list[dict]:
    """Generate `variants` images per kind into <out_root>/<batch>; return the manifests.

    A sprite is fitted to `sprite_size(footprint)` of its own subject. A loop kind writes
    one frame set per variant, every frame cut like its prop's sprite plus the loop's
    headroom, and every frame generated from the loop's base picture as the reference.
    Raises SystemExit(1) when the batch already holds files or a loop is unusable, before
    any generate() call.
    """
    prompts = prompts or load_prompts()
    loops = loops if loops is not None else load_loops()
    out_root = Path(out_root)
    batch_dir = out_root / batch
    loop_data = loops["loops"]

    # Every subject is resolved up front: an unknown kind, a missing footprint or an
    # unusable loop base is an error before a batch directory exists and long before a
    # backend is called.
    plan = []
    for kind in kinds:
        if kind in loop_data:
            prop, base, size = _loop_plan(prompts, loops, kind)
            plan.append((kind, prop, base, size))
        else:
            plan.append((kind, None, None, size_for(prompts, kind)))

    if any(prop is not None for _, prop, _, _ in plan) and backend.name == "flux":
        _die("loops need --backend gemini: every frame edits the loop's base picture")

    if batch_dir.exists():
        existing = [p for p in batch_dir.rglob("*") if p.is_file()]
        if existing:
            _die(
                f"{batch_dir} already holds {len(existing)} file(s); a batch is "
                f"write-once - use a new --batch name instead of overwriting generation"
            )
    batch_dir.mkdir(parents=True, exist_ok=True)

    manifests: list[dict] = []
    for index, (kind, prop, base, size) in enumerate(plan):
        if prop is not None:
            loop = loop_data[kind]
            headroom = loop["headroom"]
            prop_size = size_for(prompts, prop)
            base_bytes = base.read_bytes()
            base_sha256 = hashlib.sha256(base_bytes).hexdigest()

            for variant in range(1, variants + 1):
                image_seed = _seed_for(seed, index, variant)
                for frame in range(len(loop["frames"])):
                    text = loop_prompt(prompts, loops, kind, frame)
                    data = backend.generate(text, image_seed, reference=base_bytes)

                    raw = Image.open(BytesIO(data))
                    raw.load()
                    raw_name = f"{kind}_v{variant}_{frame}.raw.png"
                    raw.save(batch_dir / raw_name)

                    sprite = fit_loop_frame(data, base_bytes, prop_size, headroom)
                    png_name = f"{kind}_v{variant}_{frame}.png"
                    sprite.save(batch_dir / png_name)

                    faults = check_sprite(sprite, size=size)

                    manifest = {
                        "kind": kind,
                        "variant": variant,
                        "backend": backend.name,
                        "model": backend.model,
                        "prompt": text,
                        "seed": image_seed,
                        "size": list(size),
                        "raw": raw_name,
                        "png": png_name,
                        "palette": PALETTE_NAME,
                        "created_at": datetime.now(timezone.utc).isoformat(),
                        "faults": faults,
                        "loop": kind,
                        "frame": frame,
                        "prop": prop,
                        "base": loop["base"],
                        "base_sha256": base_sha256,
                        "headroom": headroom,
                    }
                    manifest_path = batch_dir / f"{png_name}.manifest.json"
                    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
                    manifests.append(manifest)

                    flag = "" if not faults else f"  [{len(faults)} fault(s): {faults[0]}]"
                    print(f"[out] {batch_dir / png_name}  seed={image_seed}{flag}")
            continue

        text = prompt_for(prompts, kind)
        _set_backend_size(backend, size)
        for variant in range(1, variants + 1):
            image_seed = _seed_for(seed, index, variant)
            data = backend.generate(text, image_seed)

            raw = Image.open(BytesIO(data))
            raw.load()
            raw_name = f"{kind}_v{variant}.raw.png"
            raw.save(batch_dir / raw_name)

            sprite = postprocess(data, size=size)
            png_name = f"{kind}_v{variant}.png"
            sprite.save(batch_dir / png_name)

            faults = check_sprite(sprite, size=size)

            manifest = {
                "kind": kind,
                "variant": variant,
                "backend": backend.name,
                "model": backend.model,
                "prompt": text,
                "seed": image_seed,
                "size": list(size),
                "raw": raw_name,
                "png": png_name,
                "palette": PALETTE_NAME,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "faults": faults,
            }
            manifest_path = batch_dir / f"{png_name}.manifest.json"
            manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
            manifests.append(manifest)

            flag = "" if not faults else f"  [{len(faults)} fault(s): {faults[0]}]"
            print(f"[out] {batch_dir / png_name}  seed={image_seed}{flag}")

    return manifests


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def dry_run(prompts, kinds, variants, backend, out_root, batch, loops=None) -> int:
    loops = loops if loops is not None else load_loops()
    loop_data = loops["loops"]
    count = 0
    for kind in kinds:
        if kind in loop_data:
            count += len(loop_data[kind]["frames"]) * variants
        else:
            count += variants

    print(f"# backend: {backend}   batch: {Path(out_root) / batch}")
    print(f"# {count} image(s) = {len(kinds)} kind(s) x {variants} variant(s)")
    for kind in kinds:
        if kind in loop_data:
            loop = loop_data[kind]
            width, height = loop_size(prompts, loops, kind)
            for variant in range(1, variants + 1):
                for frame in range(len(loop["frames"])):
                    print(f"\n== {kind} frame {frame} (loop)")
                    print(f"size: {width}x{height}")
                    print(f"base: {loop['base']}")
                    print(loop_prompt(prompts, loops, kind, frame))
            continue

        section = section_of(prompts, kind) or "?"
        label = section[:-1] if section.endswith("s") else section
        width, height = size_for(prompts, kind)
        print(f"\n== {kind} ({label})")
        print(f"size: {width}x{height}")
        print(prompt_for(prompts, kind))
    print(
        f"\nESTIMATE: {count} images, "
        f"{count * PRICE_PER_IMAGE_USD:.2f} USD "
        f"(gemini at {PRICE_PER_IMAGE_USD:.3f} USD/image, GUL-2581)"
    )
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--backend", choices=("gemini", "flux"), default="gemini")
    parser.add_argument(
        "--kinds", default=None, help="comma separated kinds/props; default: every house"
    )
    parser.add_argument("--batch", required=True, help="batch name under --out-root")
    parser.add_argument("--variants", type=int, default=1)
    parser.add_argument("--out-root", default=str(DEFAULT_OUT_ROOT))
    parser.add_argument("--seed", type=int, default=0, help="base seed (kind i, variant n -> seed + 100i + n - 1)")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="print every prompt and the cost estimate; no key, no network, no files",
    )
    args = parser.parse_args(argv)

    prompts = load_prompts()
    loops = load_loops()
    kinds = _kind_list(args.kinds, prompts, loops)
    if args.variants < 1:
        _die("--variants must be at least 1")

    if args.dry_run:
        return dry_run(
            prompts, kinds, args.variants, args.backend, args.out_root, args.batch, loops
        )

    # The flux interpreter check happens here, before run() creates the batch directory.
    backend = make_backend(args.backend)
    manifests = run(
        backend,
        kinds,
        out_root=args.out_root,
        batch=args.batch,
        variants=args.variants,
        prompts=prompts,
        seed=args.seed,
        loops=loops,
    )

    faults = sum(1 for m in manifests if m["faults"])
    print(
        f"\n{len(manifests)} sprite(s) in {Path(args.out_root) / args.batch}; "
        f"{len(manifests) - faults} clean, {faults} with size/border/colour faults"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
