# Sprites without stray pixels

## Why
The shrink from a 1408 px raw to a 32 px sprite picks one source pixel per sprite pixel, so a
single JPEG speck or a pixel of the keyer's pale halo becomes a sprite pixel: stray light dots in
flat faces and on outlines, in the b2 furniture and the b3 loop frames. Fixing the shrink should
not cost a new paid run, because every batch kept its raw pictures.

## What Changes
- `postprocess` and `fit_loop_frame` shrink by majority: map to the set palette at full size,
  then each sprite pixel takes the colour that covers most of its block.
- `generate.py --reprocess <src> --batch <new>` re-makes every sprite of a batch from its saved
  raws into a new batch, with no backend call and no key.
- `loops.json` draws the steam pot and cauldron loops with thick, outlined steam on plain white.

## Impact
- Capability: `art-pipeline` (ADDED).
- Code: `scripts/art/postprocess.py`, `scripts/art/generate.py`, `scripts/art/loops.json`.
  The renderer is unchanged; re-made and redrawn batches are published by a later order.
