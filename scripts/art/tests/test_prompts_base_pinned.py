"""The pinned base for scripts/art/tests/test_house_prompts.py (GUL-2795).

`test_hp_ac2_rest_unchanged` used to read its base tree out of git:

    BASE_REFS = ("origin/master", "refs/remotes/origin/master", "master")

A work order branch is cut from master, and GitHub's pull_request checkout fetches
the merge ref, so on almost every checkout `origin/master` *is* the branch point.
There `houses` can never look rewritten and `test_hp_ac2` is structurally red even
on master itself - which is how GUL-2763 came back red after merge.

So the base is data, not a git ref: the digests below are `scripts/art/prompts.json`
at the GUL-2763 base (master 2555397). `test_house_prompts.py` imports BASE_HASHES
from here and compares only against them, so the answer is the same on the M1 Air,
in a base-cut worktree, in GitHub CI and on master.

Hygiene, same as the rest of the suite: no $HOME, no host paths, nothing read from
outside the repo. The repo root comes from `git rev-parse --show-toplevel` and the
one sandbox this file builds lives in a `tempfile.mkdtemp()` folder that is removed
again, so both machines see the same result.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

# scripts/art/prompts.json at master 2555397, sha256 of each section printed with
# json.dumps(..., sort_keys=True, ensure_ascii=False). `houses` is the one section
# the GUL-2763 rewrite (one building, no yard) is allowed to change.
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


def _repo_root() -> Path:
    out = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=Path(__file__).resolve().parent,
        capture_output=True, text=True, check=True,
    )
    return Path(out.stdout.strip()).resolve()


REPO = _repo_root()
PROMPTS = REPO / "scripts" / "art" / "prompts.json"
TESTS = REPO / "scripts" / "art" / "tests"


def _digest(value) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


# ---------------------------------------------------------------------------
# HP AC-2 (pin): the pinned base is the base tree plus the one rewrite
# ---------------------------------------------------------------------------

def test_hp_base_pinned_is_the_base_tree():
    prompts = json.loads(PROMPTS.read_text())
    failures: list[str] = []

    if list(prompts) != list(BASE_HASHES):
        failures.append(f"top-level keys {list(prompts)} != pinned {list(BASE_HASHES)}")
    changed = [
        key for key, digest in BASE_HASHES.items()
        if key in prompts and _digest(prompts[key]) != digest
    ]
    if changed != ["houses"]:
        failures.append(
            "sections differing from the pinned base are "
            f"{changed}, not exactly ['houses']: the pin is not the GUL-2763 base"
        )

    assert not failures, "\n".join(failures)


# ---------------------------------------------------------------------------
# HP AC-2: the comparison survives origin/master pointing at HEAD
# ---------------------------------------------------------------------------

def test_hp_ac2_ignores_git_master():
    """Run test_hp_ac2 in a clone whose origin/master is the branch point.

    That is the shape of every factory worktree and of every base-cut branch: the
    git ref resolves and its prompts.json is byte for byte HEAD's. A test that
    compares against the ref reports "houses is unchanged" and goes red on master
    (GUL-2795); a test that compares against BASE_HASHES reports the rewrite and
    passes.
    """
    sandbox = Path(tempfile.mkdtemp(prefix="hp-base-pin-"))
    try:
        art = sandbox / "repo" / "scripts" / "art"
        tests = art / "tests"
        # the whole test dir: whatever helper test_house_prompts.py imports comes too
        shutil.copytree(TESTS, tests, ignore=shutil.ignore_patterns("__pycache__"))
        shutil.copy2(TESTS.parent / "conftest.py", art / "conftest.py")
        shutil.copy2(PROMPTS, art / "prompts.json")

        def git(*args: str) -> subprocess.CompletedProcess:
            return subprocess.run(
                ["git", "-C", str(art.parent.parent), *args],
                capture_output=True, text=True,
            )

        for step in (
            ("init", "-q", "-b", "main"),
            ("add", "-A"),
            ("-c", "user.name=hp", "-c", "user.email=hp@example.invalid",
             "commit", "-q", "-m", "base"),
            ("update-ref", "refs/remotes/origin/master", "HEAD"),
        ):
            out = git(*step)
            assert out.returncode == 0, f"git {' '.join(step)} failed: {out.stderr}"

        out = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider",
             "-k", "test_hp_ac2", "scripts/art/tests/test_house_prompts.py"],
            cwd=sandbox / "repo", capture_output=True, text=True,
        )
        assert out.returncode == 0, (
            "test_hp_ac2 goes red when origin/master is the branch point, so it is "
            "still reading the base from git instead of BASE_HASHES:\n"
            + out.stdout[-3000:] + out.stderr[-2000:]
        )
    finally:
        shutil.rmtree(sandbox, ignore_errors=True)
