# Isometric renderer (I1)

## Why
The owner chose an isometric town (GUL-2572, 2026-12-04; lodge-vision "One projection per town").
The renderer still draws every tile, house, prop, character and room top-down, so no isometric
art can be wired in. This change moves the town renderer to one 2:1 isometric projection, with the
art we already have, so the house and cowork art (W1, W2) has a place to land.

## What Changes
- New module `frontend/v3/src/iso.js`: one projection from tiles to world px and its inverse.
- Ground, room floors, houses, props, fences, desks, characters and bots are placed through it.
- Ground and room floors are the published square tiles drawn as 32x16 diamonds.
- Until W1, a house is a plain isometric block in its kind's colour, standing on its footprint.
- A click picks the tile under the pointer through the inverse projection.
- New capability `town-art`.
