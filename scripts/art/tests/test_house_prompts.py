"""Red-stage tests for GUL-2763 - house prompts: one building, no yard (B1 prompt fix).

Companion of test_artgen_iso.py (GUL-2670). Same hygiene rules: no $HOME, no host
paths, nothing read from outside the repo, the repo root comes from `git rev-parse
--show-toplevel`, so the M1 Air and GitHub CI see the same result.

The contract these tests pin down (spec in GUL-2763, change
`gul-2763-house-prompts-one-building-no-yard-b1-pr`, capability `art-pipeline`):

  scripts/art/prompts.json `houses`
      every prompt is
          "A pixel-art house exterior: " + <new subject line from the ruling> + " "
          + ONE_BUILDING + " " + camera + " " + roof + " " + style
      the subject line names nothing on the ground around the house (no yard,
      garden, courtyard, patio, drive, fence, shed, plinth, lawn, palms,
      "outside"/"beside"/"around")
      the camera block, the roof block and the style text are byte for byte master's
  the rest of prompts.json (`note`, `camera`, `roof`, `prop_add`, `cowork_add`,
  `props`, `cowork`, `furniture`, `footprints`) is byte for byte master's.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path

PREFIX = "A pixel-art house exterior: "
ONE_BUILDING = (
    "Exactly one building stands in the frame, with nothing on the ground around it."
)

# From the GUL-2763 ruling "the exact new subject lines", in master's kind order.
SUBJECTS = {
    "manor": "a big two-storey manor with a flag on the roof, a bay window with a desk "
    "visible inside, brick walls, tall chimneys and a slate gable roof.",
    "mystery": "a crooked timber cabin with green lanterns hanging from the porch eaves "
    "and a sagging shingle gable roof.",
    "ops": "a low concrete bunker with server racks seen through a wide window and a flat "
    "metal roof carrying a radio mast and an antenna dish.",
    "workshop": "a garage house with a roller door, tools hanging on the front wall and a "
    "corrugated iron gable roof.",
    "watchtower": "a single tall round stone tower with a lookout window, a telescope on a "
    "balcony and a conical slate roof.",
    "library": "a cottage with book-filled windows, a reading nook in a bay window and a "
    "steep gable roof.",
    "writer": "a small loft cottage with paper piles in the window, a cork board on the "
    "wall and a mossy gable roof.",
    "career": "a neat townhouse with a ficus at the door, a brass door knocker and a clean "
    "tiled gable roof.",
    "atelier": "a studio with wide windows showing easels inside and a flat glass roof.",
    "sandstone": "a sandstone villa with tall arched windows and a flat sandstone roof.",
    "cottage": "a plain farm cottage with a porch, a front door, shuttered windows and a "
    "thatched gable roof.",
}

# Nothing on the ground around the house (GUL-2763).
GROUND = re.compile(
    r"\b(yard|garden|courtyard|patio|drive|driveway|fence|shed|plinth|lawn|palms?"
    r"|outside|beside|around)\b",
    re.IGNORECASE,
)

# The base this branch was cut from (master 2555397) is data, not a git ref: on every
# branch cut from master - every factory worktree, GitHub's pull_request merge checkout -
# `origin/master` IS the branch point, so a ref-based AC-2 can never see the rewrite and
# goes red on master itself (GUL-2795). The pin lives next to this file.
from test_prompts_base_pinned import BASE_HASHES  # noqa: E402


# ---------------------------------------------------------------------------
# repo / fixture plumbing (same shape as test_artgen_iso.py)
# ---------------------------------------------------------------------------

def _repo_root() -> Path:
    out = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=Path(__file__).resolve().parent,
        capture_output=True, text=True, check=True,
    )
    return Path(out.stdout.strip()).resolve()


REPO = _repo_root()
PROMPTS = REPO / "scripts" / "art" / "prompts.json"


def _load() -> dict:
    return json.loads(PROMPTS.read_text())


def _master_prompts() -> dict | None:
    """prompts.json at master, or None when the checkout carries no master ref."""
    for ref in ("origin/master", "refs/remotes/origin/master", "master"):
        out = subprocess.run(
            ["git", "show", f"{ref}:scripts/art/prompts.json"],
            cwd=REPO, capture_output=True, text=True,
        )
        if out.returncode == 0 and out.stdout.strip():
            return json.loads(out.stdout)
    return None


def _digest(value) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


# ---------------------------------------------------------------------------
# HP AC-1: one building, no yard, camera/roof/style untouched
# ---------------------------------------------------------------------------

def test_hp_ac1_house_prompts():
    prompts = _load()
    houses = prompts["houses"]
    camera = prompts["camera"]
    roof = prompts["roof"]
    master = _master_prompts()

    failures: list[str] = []

    if list(houses) != list(SUBJECTS):
        failures.append(
            f"house kinds/order {list(houses)} != {list(SUBJECTS)}"
        )
    if master is not None and list(houses) != list(master["houses"]):
        failures.append(
            f"house kinds/order {list(houses)} != master's {list(master['houses'])}"
        )

    for kind, subject in SUBJECTS.items():
        prompt = houses.get(kind)
        if not isinstance(prompt, str):
            failures.append(f"{kind}: missing from houses")
            continue
        if not prompt.startswith(PREFIX):
            failures.append(f"{kind}: does not start with {PREFIX!r}")
            continue

        # The subject line: everything between the prefix and the added sentence.
        end = prompt.find(" " + ONE_BUILDING)
        subject_line = prompt[len(PREFIX):end if end != -1 else prompt.find(" Strict geometry")]
        if subject_line != subject:
            failures.append(
                f"{kind}: subject line is not the ruling's line: {subject_line!r}"
            )
        ground = GROUND.search(subject_line)
        if ground:
            failures.append(
                f"{kind}: subject line names ground around the house: {ground.group(0)!r}"
            )
        if ONE_BUILDING not in prompt:
            failures.append(f"{kind}: missing the one-building sentence")
        elif not prompt.startswith(PREFIX + subject + " " + ONE_BUILDING + " " + camera):
            failures.append(
                f"{kind}: one-building sentence is not between the subject line and the camera"
            )
        count = prompt.count(roof)
        if count != 1:
            failures.append(f"{kind}: roof block appears {count} times, not once")

        if master is not None:
            was = master["houses"].get(kind, "")
            if camera not in prompt:
                failures.append(f"{kind}: camera block missing")
            elif camera not in was:
                failures.append(f"{kind}: camera block missing on master")
            else:
                now_tail = prompt.split(camera, 1)[1]
                was_tail = was.split(camera, 1)[1]
                if now_tail != was_tail:
                    failures.append(
                        f"{kind}: text after the camera block (roof and style) differs from master"
                    )

    assert not failures, "\n".join(failures)


# ---------------------------------------------------------------------------
# HP AC-2: only `houses` changes; everything else stays master's
# ---------------------------------------------------------------------------

def test_hp_ac2_rest_unchanged():
    # The one edit this work order makes is the `houses` section, so AC-2 pins both
    # halves of "only houses changed": the other sections are untouched and `houses`
    # has actually been rewritten (on the base tree the second half is what fails,
    # which is what keeps this AC red until green lands the prompts). The base comes
    # from the pinned BASE_HASHES, never from a git ref (GUL-2795).
    prompts = _load()
    failures: list[str] = []

    if list(prompts) != list(BASE_HASHES):
        failures.append(f"top-level keys {list(prompts)} != {list(BASE_HASHES)}")
    for key, digest in BASE_HASHES.items():
        if key not in prompts:
            continue
        if key == "houses":
            if _digest(prompts[key]) == digest:
                failures.append(
                    "houses is unchanged: the one-building rewrite is not in prompts.json"
                )
            continue
        if _digest(prompts[key]) != digest:
            failures.append(f"{key} changed against the pinned base")

    assert not failures, "\n".join(failures)
