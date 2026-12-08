# Loops made from one base picture

## Why
The room loops (steam, tv flicker, paint, cauldron, monitor glow, cat) are top-down FLUX frames
in an isometric town, their prompts name two games, and each frame was drawn on its own, so the
frames do not match each other or the furniture under them.

## What Changes
- `scripts/art/loops.json` describes each loop in our own words: its furniture piece, its base
  picture (the piece's own isometric raw image) and one line per frame.
- `generate.py` makes a loop by editing the base picture once per frame with Gemini, and cuts
  every frame exactly like the piece's sprite, with optional space above it for steam.
- The Gemini backend can send one reference image; the FLUX backend refuses loops.

## Impact
- Capability: `art-pipeline` (ADDED).
- Code: `scripts/art/generate.py`, `scripts/art/postprocess.py`, `scripts/art/gemini_backend.py`,
  `scripts/art/loops.json`. The renderer is unchanged; the frames are published by a later order.
