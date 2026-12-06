# Agent sits on the cowork chair

## Why
An agent that arrives at its desk sits on the seat (C), but the published `cowork_desk` sprite is
drawn once per desk on the desk tile and unmirrored. The chair and the agent are two tiles apart,
so the town reads as a person sitting on the floor next to a desk facing the wrong way.

## What Changes
- The desk sprite is placed as the chair it is: mirrored, 8 px left and 6 px down of the desk
  tile's foot point (`DESK_CHAIR`), which lands its foot on the seat tile's feet line.
- `coworkDeskPlacement()` is the one place that position comes from, and `drawCowork()` draws the
  sprite through it with `setFlipX`; the plain desk block and the four shared spots stay put.

## Impact
- Capabilities: `town-art` (ADDED).
- Code: `frontend/v3/src/town-view.js`.
