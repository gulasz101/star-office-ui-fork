# Name labels stay small and apart

## Why
Name labels are drawn in world pixels, so zooming in makes them huge: at zoom 2 a label is
52 px tall. In the cowork the agents sit one tile apart and their labels pile up in one
unreadable heap over the desks.

## What Changes
- Every name label is 12 px tall on screen at every zoom.
- A label that would overlap a label already shown is hidden until there is room; the agent
  that joined the town first keeps its label.

## Impact
- Capabilities: `camera` (MODIFIED).
- Code: `frontend/v3/src/town-view.js`, `scripts/v3/framing_browser_check.py`.
