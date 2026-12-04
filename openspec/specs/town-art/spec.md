# town-art Specification

## Purpose

How the town is drawn: one 2:1 isometric projection for ground, houses, props, characters and
rooms (lodge-vision "One projection per town"). Code: `frontend/v3/src/iso.js`, used by
`src/town-view.js`, `src/character.js`, `src/helpers.js` and `src/camera.js`.

## Requirements

### Requirement: The town is drawn in 2:1 isometric
The town renderer SHALL place every ground tile, house, prop, desk, character and room object
through one projection in `frontend/v3/src/iso.js`: the top corner of tile (tx, ty) is at world px
((tx - ty) * 16, (tx + ty) * 8), so one tile is a 32 x 16 px diamond. Depth MUST sort by the
projected feet, and a click MUST pick the tile under the pointer through the inverse projection.

#### Scenario: A character on a tile
- **WHEN** a character stands on tile (10, 4)
- **THEN** its feet are at world px (96, 120), the centre of that tile's diamond

#### Scenario: Clicking a house
- **WHEN** a person clicks inside the diamond of a house's plot
- **THEN** that house is focused

### Requirement: Ground tiles are diamonds
Ground and room floors SHALL be the published square tiles drawn as 32 x 16 px diamonds with
nearest-neighbour sampling. Every world px inside the camera's bounds that no town tile covers
MUST be grass, so the window never shows the page background.

#### Scenario: The overview
- **WHEN** the page opens at its start zoom
- **THEN** roads show as dirt diamonds and no pixel of the window shows the page background

### Requirement: A house stands on its footprint
A house picture SHALL be anchored so that its bottom diamond is the projected diamond of the
house's tile rectangle: for a house of w x h tiles it is (w + h) * 16 px wide, the size the art
generator makes. Until the generated house art is wired in, a house MUST be a plain isometric
block in its kind's colour.

#### Scenario: A house of 10 x 8 tiles
- **WHEN** a house of 10 x 8 tiles is drawn
- **THEN** its picture is 288 px wide, its left edge is the left edge of the house rectangle's projected box, and the bottom corner of its footprint diamond, 160 px from that left edge, is the projected bottom corner of the house rectangle
