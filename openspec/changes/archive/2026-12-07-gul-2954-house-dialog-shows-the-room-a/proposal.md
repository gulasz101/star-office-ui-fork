# House dialog shows the room

## Why
The owner ruled on GUL-2915 that a house on the map stays closed at every zoom and that a
click on a house opens a dialog with its room and what the agent is doing. Today a click flies
the camera to the house and fades it away, and at zoom 2 every house on the map opens.

## What Changes
- Rooms are drawn off the map, far below the town, never on a house footprint.
- Clicking or tapping a house opens a dialog: a second camera shows that house's room with its
  furniture and resident, next to the agent's card (current activity and latest events).
- Escape, the close button or a click outside the dialog closes it; the camera does not move.
- House pictures never fade; the window light no longer depends on an open house.

## Impact
- Capabilities: `house-interiors` (REMOVED, ADDED, MODIFIED), `camera` (MODIFIED),
  `town-art` (MODIFIED).
- Code: `frontend/v3/src/interiors.js`, `town-view.js`, `camera.js`, `card.js`, `main.js`,
  new `house-dialog.js`, `frontend/v3/index.html`.
