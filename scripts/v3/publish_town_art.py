#!/usr/bin/env python3
"""Publish Lodge town art set 1 into the served v3 static tree (GUL-2336).

Same shape as `publish_cats_art.py` and `publish_lodge_art.py`: `assets/generated/town/set1/`
is the record (a PNG and its `.manifest.json` next to it), and the browser can only load what
the Flask app serves out of `frontend/`, so this copies every tile and prop into
`frontend/v3/assets/town/{tiles,props}/` and writes `frontend/v3/assets/town/index.json`.

GUL-2759 (W1): the 11 B1 house sprites are published too, one per `HOUSE_KINDS` kind, from
`assets/generated/town/batches/b1/<kind>_v1.png` to `frontend/v3/assets/town/houses/<kind>.png`
(byte for byte, with its `.manifest.json`; the `.raw.png` files stay behind).

GUL-2819 (W2): the B2 batch's cowork shell (`cowork_v1.png`), its desk (`cowork_desk_v1.png`)
and the 29 standing furniture pieces (`<name>_v1.png`, the room maps' furniture minus the rugs)
go to `frontend/v3/assets/town/cowork/` and `frontend/v3/assets/town/furniture/`. The 7 town
props and the `.raw.png` files of that batch are not published here.

The copy is byte-identical; `--check` writes nothing and exits 1 on any missing or changed
file, so the gate can prove the served set still matches the generated one. `index.json` holds
only what both sides derive from the files (sha256, byte size, pixel size), so it does not
change just because the check ran again.

Usage::

    python3 scripts/v3/publish_town_art.py           # copy + verify + index
    python3 scripts/v3/publish_town_art.py --check    # verify only, write nothing
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(REPO, "assets", "generated", "town", "set1")
HOUSE_SRC = os.path.join(REPO, "assets", "generated", "town", "batches", "b1")
COWORK_SRC = os.path.join(REPO, "assets", "generated", "town", "batches", "b2")
DST = os.path.join(REPO, "frontend", "v3", "assets", "town")
KINDS = ("tiles", "props")
# the 11 house kinds, in HOUSE_KINDS order (frontend/v3/src/town.js:21)
HOUSE_KINDS = (
    "manor", "mystery", "ops", "workshop", "watchtower",
    "library", "writer", "career", "atelier", "sandstone", "cottage",
)
# GUL-2819 (W2): the B2 cowork pictures, published as they are named in the renderer
COWORK_NAMES = ("cowork", "cowork_desk")
# the 29 standing furniture names of the room maps, alphabetical (rug_blue is a rug: it stays
# part of the floor, and the 7 town props are not room furniture)
FURNITURE_NAMES = (
    "armchair", "bed", "book_piles", "cat_basket", "cauldron", "cork_board", "couch",
    "easel", "ironing_board", "knitting_chair", "lectern", "logbook_desk", "monitors",
    "old_map", "piano", "plant_a", "potted_palms", "scroll_table", "shelf",
    "sketch_table", "soldering_bench", "stove", "table_2chairs", "telescope_window", "tv",
    "typewriter_desk", "window_seat", "workbench", "writing_desk",
)
KIND_OF_FOLDER = {
    "tiles": "tile", "props": "prop", "houses": "house", "cowork": "cowork", "furniture": "furniture",
}
# GUL-2424 generated a `*_v2.png` rework of the set 1 tiles and props into SRC but never adopted
# it: the served tree and index.json still hold the v1 files. Adopting the rework replaces every
# served tile, which is that order's change, not a publisher side effect — so skip a source whose
# name carries a `_v2` or later version suffix until it is adopted here.
UNADOPTED = re.compile(r"_v[2-9]\d*(?:\.png)?(?:\.manifest\.json)?$")


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def pairs():
    """(source, destination) repo-relative paths, for every PNG and its manifest."""
    out = []
    base = os.path.relpath(SRC, REPO).replace(os.sep, "/")
    for kind in KINDS:
        folder = os.path.join(SRC, kind)
        if not os.path.isdir(folder):
            continue
        for name in sorted(os.listdir(folder)):
            if not name.endswith(".png") or UNADOPTED.search(name):
                continue
            out.append((f"{base}/{kind}/{name}", f"{kind}/{name}"))
            manifest = f"{name}.manifest.json"
            if os.path.exists(os.path.join(folder, manifest)):
                out.append((f"{base}/{kind}/{manifest}", f"{kind}/{manifest}"))
    house_base = os.path.relpath(HOUSE_SRC, REPO).replace(os.sep, "/")
    for kind in HOUSE_KINDS:
        name = f"{kind}_v1.png"
        if not os.path.exists(os.path.join(HOUSE_SRC, name)):
            continue
        out.append((f"{house_base}/{name}", f"houses/{kind}.png"))
        manifest = f"{name}.manifest.json"
        if os.path.exists(os.path.join(HOUSE_SRC, manifest)):
            out.append((f"{house_base}/{manifest}", f"houses/{kind}.png.manifest.json"))
    b2_base = os.path.relpath(COWORK_SRC, REPO).replace(os.sep, "/")
    for name in COWORK_NAMES:
        source = f"{name}_v1.png"
        if not os.path.exists(os.path.join(COWORK_SRC, source)):
            continue
        out.append((f"{b2_base}/{source}", f"cowork/{name}.png"))
        manifest = f"{source}.manifest.json"
        if os.path.exists(os.path.join(COWORK_SRC, manifest)):
            out.append((f"{b2_base}/{manifest}", f"cowork/{name}.png.manifest.json"))
    for name in FURNITURE_NAMES:
        source = f"{name}_v1.png"
        if not os.path.exists(os.path.join(COWORK_SRC, source)):
            continue
        out.append((f"{b2_base}/{source}", f"furniture/{name}.png"))
        manifest = f"{source}.manifest.json"
        if os.path.exists(os.path.join(COWORK_SRC, manifest)):
            out.append((f"{b2_base}/{manifest}", f"furniture/{name}.png.manifest.json"))
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check", action="store_true", help="verify the served copy, write nothing")
    args = ap.parse_args()

    if not os.path.isdir(SRC):
        print(f"no generated set at {SRC}", file=sys.stderr)
        return 2

    from PIL import Image

    entries = []
    mismatches = []
    for src_rel, dst_rel in pairs():
        src = os.path.join(REPO, src_rel)
        dst = os.path.join(DST, dst_rel)
        if not args.check:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(src, dst)
        if not os.path.exists(dst):
            mismatches.append(f"not published: {dst_rel}")
            continue
        if sha256(src) != sha256(dst):
            mismatches.append(f"byte mismatch: {dst_rel}")
        if not src_rel.endswith(".png"):
            continue
        width, height = Image.open(src).size
        folder = dst_rel.split("/", 1)[0]
        name = dst_rel.rsplit("/", 1)[-1][:-4]
        entries.append({
            "name": name,
            "kind": KIND_OF_FOLDER[folder],
            "folder": folder,
            "file": f"assets/town/{dst_rel}",
            "source": src_rel,
            "sha256": sha256(src),
            "bytes": os.path.getsize(src),
            "width": width,
            "height": height,
        })

    index = {
        "pack": "town-set1",
        "set": "town",
        "issue": "GUL-2336",
        "consumer": "frontend/v3/src/town-view.js (ground tiles, props, fountain sheet, houses, cowork and room furniture)",
        "generated_from": "assets/generated/town/set1 (tiles, props), batches/b1 (houses), batches/b2 (cowork, furniture)",
        "model": "black-forest-labs/FLUX.2-klein-4B",
        "view": "top-down 3/4",
        "tile_px": [32, 32],
        "palette": "office-01 (assets/generated/town/set1/palette.json)",
        "fountain_sheet": {
            "file": "assets/town/props/fountain_anim.png",
            "frames": 3,
            "frame_px": [32, 32],
            "note": "96x32 strip: load as a spritesheet and play it on the fountain",
        },
        "files": entries,
    }

    index_path = os.path.join(DST, "index.json")
    if args.check:
        if not os.path.exists(index_path):
            mismatches.append("index.json is missing")
        else:
            with open(index_path) as fh:
                have = json.load(fh)
            listed = {(f["folder"], f["name"]): f for f in have.get("files", [])}
            for entry in entries:
                got = listed.get((entry["folder"], entry["name"]))
                if got is None:
                    mismatches.append(f"index.json does not list {entry['folder']}/{entry['name']}")
                    continue
                for field in ("file", "sha256", "bytes", "width", "height"):
                    if got.get(field) != entry[field]:
                        mismatches.append(
                            f"index.json {entry['folder']}/{entry['name']}: {field} "
                            f"is {got.get(field)!r}, expected {entry[field]!r}"
                        )
            if len(listed) != len(entries):
                mismatches.append(f"index.json lists {len(listed)} files, expected {len(entries)}")
    else:
        with open(index_path, "w") as fh:
            json.dump(index, fh, indent=2)
            fh.write("\n")
        print(f"published {len(entries)} files to {DST}")

    if mismatches:
        print("MISMATCH:")
        for m in mismatches:
            print(f"  - {m}")
        return 1
    print(f"OK: {len(entries)} files, every served copy byte-identical to its source")
    return 0


if __name__ == "__main__":
    sys.exit(main())
