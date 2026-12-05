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

# The base this branch was cut from (master 2555397). Only used when the checkout has
# no master ref at all - GitHub's pull_request checkout is depth 1 and fetches the PR
# merge ref, so `git show origin/master:...` is not available there. In the factory
# worktree and on master CI, the git ref is used and these hashes are not.
BASE_REFS = ("origin/master", "refs/remotes/origin/master", "master")
BASE_HASHES = {
    "note": "6189629ec8b9a05b4f11808422ad23c82ffe3209dbfa6d9cbdd3872785d7390c",
    "camera": "fadae9df057ade09c983d7a0ab594f06034975960e76c351f5e8f242becb6d1b",
    "roof": "a5fb26a4d8f54fff2725d0bcc780745f02da04031d9bbe9ddaa0e3b6571b8282",
    "prop_add": "5d889622217dd76711a5e6c2d70fa4a7da1c80460f893ba3e664ea09cc1dd744",
    "cowork_add": "0ff598e3acdbf5961ea14fcb3a2a74333c29e16184eb95a5823ef443e6f65c7b",
    "houses": "819e4ea93ab93f9ee6d346cff26813a86e74dce4df1dba9dff1d8ec92d2ad6e5",
    "props": "f50b816411bdd938ac0e2b20a306f2c6c2c37957456bbb28b41d7069d5a44050",
    "cowork": "fef26c976e87d23f99192ccf9154d8bf8b1646b6de7c72bf77208c3889ba88fe",
    "furniture": "3d6125442e9d93b8cd8506f36c63332aae908f365ae33ceff5e18b50fb333f03",
    "footprints": "9c6eeb3da0206970bab787ae183686bb339e14b70b67e336a4824b00cc9ba273",
}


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
    for ref in BASE_REFS:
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
    # which is what keeps this AC red until green lands the prompts).
    prompts = _load()
    master = _master_prompts()
    failures: list[str] = []

    if master is None:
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
                failures.append(f"{key} changed against master")
    else:
        if list(prompts) != list(master):
            failures.append(f"top-level keys {list(prompts)} != master's {list(master)}")
        for key in master:
            if key not in prompts:
                continue
            if key == "houses":
                if prompts[key] == master["houses"]:
                    failures.append(
                        "houses is unchanged: the one-building rewrite is not in prompts.json"
                    )
                continue
            if prompts[key] != master[key]:
                failures.append(f"{key} changed against master")

    assert not failures, "\n".join(failures)
