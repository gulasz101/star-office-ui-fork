# Cowork: desks across the hall

## Why
Since the cowork's front walls are knee high, the whole floor is visible, but every desk still
sits in a 6x4 block in the back corner and the hall's front half is empty. The target picture
shows a hall full of desks in rows.

## What Changes
- `deskFor` in `frontend/v3/src/town.js` takes desk tiles from one fixed list of 50: rows 1, 3,
  5, 7 and 9 of the cowork, the seat on the tile below each desk, column 6 kept free as an aisle.
  The first 20 desks use every other column, so a small team spreads over the whole hall.
- The four shared spots move to columns 12..13 on the hall's right side, in `SHARED_SPOTS`
  and in `drawCowork`.

## Impact
- Capabilities: `town-layout` (one requirement MODIFIED), `town-art` (one requirement MODIFIED).
- Code: `frontend/v3/src/town.js`, `frontend/v3/src/town-life.js`, `frontend/v3/src/town-view.js`.
