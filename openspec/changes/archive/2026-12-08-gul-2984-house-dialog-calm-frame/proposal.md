# House dialog: the room on a calm ground

## Why
The owner on GUL-2984: the house dialog opens, but the room sits in dark empty space (a navy
rectangle behind the floor, a dark band round the room, a half-empty dark card).

## What Changes
- The room canvas is transparent outside the floor.
- The room box fits the room's floor and furniture at the dialog zoom plus a 16 px margin; the
  ground round the room is slate blue `#9fb3b8`.
- The agent's card is opaque and only as tall as its content; the town behind the dialog is dimmed.

## Impact
- Capabilities: `house-interiors` (ADDED).
- Code: `frontend/v3/src/interiors.js`, `house-dialog.js`, `town-view.js`, `frontend/v3/index.html`,
  `frontend/v3/tests/cowork-building.test.mjs` (one pinned function leaves W2's list).
