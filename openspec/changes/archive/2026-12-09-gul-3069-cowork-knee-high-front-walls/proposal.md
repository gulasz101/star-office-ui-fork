# Cowork: knee-high front walls

## Why
The generated cowork shell has full-height front walls, although its prompt asked for knee-high
ones. They hide the front half of the floor, so the hall looks half empty and anything placed
there looks like it stands on a wall.

## What Changes
- `scripts/art/cowork_knee.py` makes `frontend/v3/assets/town/cowork/cowork_knee.png` from the
  published shell, offline: the two front walls are cut to 20 px (12 px of wall under the wall's
  own 8 px top cap) and the floor they hid is filled from the visible floor.
- The same script replaces the back-left window, which the generator drew at the wrong angle and
  the cut makes visible, with a mirror copy of the first back-right window.
- The renderer draws the cowork from `cowork_knee.png`; `cowork.png` stays as shipped.

## Impact
- Capabilities: `town-art` (one requirement MODIFIED, one ADDED).
- Code: `scripts/art/cowork_knee.py`, `frontend/v3/src/town-view.js`, the new picture and its manifest.
