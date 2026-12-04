# Generator isometric (G2)

## Why
The owner chose an isometric town on GUL-2572 (2026-12-04). The generator still asks for a
top-down 3/4 view, fits every sprite to the house size 320x256, and knows only houses and yard
props. The paid runs B1 (houses) and B2 (cowork and furniture) need the isometric camera, a size
per subject, and subjects for the cowork and the room furniture.

## What Changes
- The camera block in `scripts/art/prompts.json` describes a 2:1 isometric view in our own words.
- Every subject has a footprint in tiles and a lift; its sprite size follows from them.
- New subjects: the cowork shell, the cowork desk, and every furniture piece the interior maps use.
- The top-down camera guard (`scripts/art/perspective.py`) is removed; size, border and colour
  faults stay in the manifest.
