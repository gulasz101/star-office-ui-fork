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
- **THEN** that house's dialog opens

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
generator makes. When no house sprite is loaded (art off, or no sprite file at all), a house MUST
be a plain isometric block in its kind's colour.

#### Scenario: A house of 10 x 8 tiles
- **WHEN** a house of 10 x 8 tiles is drawn
- **THEN** its picture is 288 px wide, its left edge is the left edge of the house rectangle's projected box, and the bottom corner of its footprint diamond, 160 px from that left edge, is the projected bottom corner of the house rectangle

#### Scenario: Art off
- **WHEN** the page opens with `?art=0`
- **THEN** every house is the plain isometric block in its kind's colour

### Requirement: Houses are drawn from the generated set
Each house SHALL be drawn from its kind's generated isometric sprite, published from
`assets/generated/town/batches/b1/<kind>_v1.png` to `frontend/v3/assets/town/houses/<kind>.png`
and anchored on its footprint like any house picture. A kind whose sprite did not load MUST use
the `cottage` sprite.

#### Scenario: A manor agent
- **WHEN** the town draws the house of an agent whose house kind is manor, with art on
- **THEN** the house picture is the published manor sprite, 288 px wide, standing on the house's footprint

#### Scenario: A sprite that did not load
- **WHEN** the sprite of a house kind is missing and the cottage sprite loaded
- **THEN** that house is drawn with the cottage sprite

### Requirement: The cowork is a building with no roof
The cowork SHALL be drawn from the knee-high cowork shell
`frontend/v3/assets/town/cowork/cowork_knee.png`, anchored on the cowork's 14 x 12 tile rectangle
like a house picture, solid at every zoom and behind every desk and character inside it. Each
desk of the layout SHALL be drawn from the published `cowork_desk` sprite. When the shell did
not load, the cowork MUST be drawn as before: no building, and a plain block per desk.

#### Scenario: Six agents at overview
- **WHEN** the town has six agents and the page opens with art on at overview zoom
- **THEN** the cowork is the knee-high shell, 416 px wide on the cowork rectangle, with six desk sprites inside it and no roof over them

#### Scenario: Zooming in on the cowork
- **WHEN** the camera zoom reaches `INTERIOR_ZOOM`
- **THEN** the cowork shell is still fully opaque

#### Scenario: Art off
- **WHEN** the page opens with `?art=0`
- **THEN** the cowork has no building and each desk is the plain desk block

### Requirement: The knee-high shell is cut from the published shell
The knee-high shell MUST be made by `scripts/art/cowork_knee.py` from the published generated
shell `frontend/v3/assets/town/cowork/cowork.png` without a network call: its two front walls
are cut to 20 px (12 px of wall under the wall's own 8 px top cap), the floor they hid is
filled from the visible floor, the back-left wall's window (generated at the wrong angle) is
replaced by a mirror copy of the first back-right window, and every other pixel stays as
generated.

#### Scenario: The whole floor is visible
- **WHEN** the town draws the cowork with art on
- **THEN** its two front walls are knee high and the wooden floor shows behind them up to the front corner

#### Scenario: Windows follow their wall
- **WHEN** the town draws the cowork with art on
- **THEN** the top and bottom edges of every window on the two back walls slope with the wall it sits in

### Requirement: An agent sits on the cowork chair
Every desk sprite SHALL be placed as the chair it is: mirrored horizontally, 8 px left and 6 px
down of the desk tile's foot point (`DESK_CHAIR = { flipX: true, dx: -8, dy: 6 }` in
`frontend/v3/src/town-view.js`), so that on a desk whose seat is below it the chair's foot lands
on that seat tile's feet line. `coworkDeskPlacement()` MUST be the one place that position comes
from, and `drawCowork()` MUST draw the desk sprite through it with `setFlipX`.

#### Scenario: An agent on its chair
- **WHEN** the town draws the desk of an agent whose seat is below it
- **THEN** the desk sprite is mirrored and its foot stands on the seat tile's feet line, between the seat centre and the desk tile's foot point

#### Scenario: The plain desk block
- **WHEN** the cowork desk sprite did not load
- **THEN** each desk is still the plain desk block standing on its desk tile's foot point

#### Scenario: The shared spots stand where agents meet
- **WHEN** the town draws the cowork with the art on or off
- **THEN** the coffee, rack, bay and books spots are drawn on the first tile of the `wait`, `ops`, `build` and `read` lists of `SHARED_SPOTS`
