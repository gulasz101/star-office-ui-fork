## MODIFIED Requirements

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
