#!/usr/bin/env python3
"""Red-stage check for GUL-2663: the town-layout spec describes the ring-road town.

This file sits under the archive target for the change (``tests/`` beside where green adds
``proposal.md``, ``tasks.md`` and ``specs/town-layout/spec.md``). Until green copies the delta
into ``openspec/specs/town-layout/spec.md`` the old street-grid text is still there and this
check fails. It lives under the change's ``tests/`` directory so the red stage adds only a
test path inside the work order's ``allowedPaths``.

Run from anywhere:  python3 <this file>
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

CHANGE_ID = "gul-2663-town-layout-ring-road-l1-re-filed-gul-26"

# Phrases the MODIFIED/ADDED requirements of the archived delta put in the spec.
REQUIRED = (
    "ring 1 holds 18 plots, ring 2 holds 28 and ring 3 holds 38",
    "stone plaza of 54 x 26 tiles",
    "a fountain MUST stand in the plaza's open part",
    "one 2-tile dirt ring road just inside its band of plots",
    "one gate road MUST run from the plaza's bottom edge",
    "Trees SHALL stand in clumps of 3 to 6",
    "one pond in the bottom-left corner of the ring 1 band",
)


def repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "scripts" / "openspec_check.py").is_file():
            return parent
    raise SystemExit("FAIL cannot find the repo root above %s" % here)


def main() -> int:
    root = repo_root()

    # AC-1: the change is archived and the main spec carries its delta word for word.
    proc = subprocess.run(
        [sys.executable, "scripts/openspec_check.py", "--change", CHANGE_ID, "--ac", "AC-1"],
        cwd=root,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )
    sys.stdout.write(proc.stdout)
    if proc.returncode != 0:
        print("FAIL town-layout spec does not yet carry the archived change delta")
        return 1

    # The substance green must land, so a green that only renames the change cannot pass.
    spec_path = root / "openspec" / "specs" / "town-layout" / "spec.md"
    spec = " ".join(spec_path.read_text(encoding="utf-8").split())
    for phrase in REQUIRED:
        if phrase not in spec:
            print("FAIL town-layout spec is missing %r" % phrase)
            return 1

    print("PASS town-layout spec describes the ring-road town")
    return 0


if __name__ == "__main__":
    sys.exit(main())
