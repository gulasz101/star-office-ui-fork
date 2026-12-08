# House dialog: replace the dark empty spaces with a tasteful room frame

## Why
The house dialog (GUL-2954, GUL-2976) opens a room, but the second camera paints `#1b1410`
round it and the room is sized from the floor picture alone, so every prop standing above the
floor is cropped and everything the room does not cover is a dark slab. The card beside it is
still semi-transparent and stretched to the room's height, so the dark shows through it too.
The owner asked for a tasteful room frame instead of those dark empty spaces (GUL-2984).

## What Changes
- A room is measured by its own drawn bounds (floor and every prop), not by its floor picture.
- The dialog's room box is those bounds at the dialog zoom plus a 16 px margin on every side,
  and the camera viewport is the box minus that margin.
- The camera paints a slate backdrop (`ROOM_BACKDROP`, `#9fb3b8`) round the room; the room
  canvas keeps no fill of its own, the card is an opaque panel only as tall as its content, and
  the town behind the dialog is dimmed.

## Impact
- Capabilities: `house-interiors` (ADDED).
- Code: `frontend/v3/src/interiors.js`, `frontend/v3/src/house-dialog.js`,
  `frontend/v3/index.html`.
- Tests: `frontend/v3/tests/house-dialog-frame.test.mjs` (FRAME AC-1, FRAME AC-2).
