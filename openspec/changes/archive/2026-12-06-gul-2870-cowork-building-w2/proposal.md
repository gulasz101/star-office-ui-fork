# Cowork building (W2)

## Why
The town is isometric and the B2 art is in the repo (PR #31), but the cowork is still a few
desk blocks on the plaza and every room is furnished with the old square props. This change
puts the cowork building, its desks and the room furniture on screen, so the main picture at
overview starts to look like the target picture.

## What Changes
- The B2 cowork shell, the cowork desk and the 29 standing furniture pieces are published into
  the served tree, `frontend/v3/assets/town/cowork/` and `frontend/v3/assets/town/furniture/`.
- The cowork is drawn as a roofless building on its 14 x 12 tiles, solid at every zoom, with
  one generated desk per desk of the layout; with art off it stays as today.
- Each standing piece of room furniture is drawn from its generated sprite on the same map
  spot; a piece whose sprite did not load keeps today's picture. Rugs do not change.

## Impact
- Capabilities: `town-art` (ADDED), `house-interiors` (MODIFIED).
- Code: `frontend/v3/src/town-view.js`, `frontend/v3/src/main.js`, `scripts/v3/publish_town_art.py`.
