# house-interiors Specification

## Purpose

How a person sees inside a house. Code: `frontend/v3/src/interiors.js` (pure), the rooms in
`frontend/v3/maps/interiors/`, drawn by `src/town-view.js`. Serves lodge-vision "House interiors
are visible". Browser checks: `scripts/v3/interior_browser_check.py`, `scripts/v3/closed_house_check.py`.

## Requirements

### Requirement: The house front opens on focus or at interior zoom
A house picture SHALL be solid when the town is viewed from outside and SHALL fade out as a whole
while that house is focused, so its room shows on the house footprint; at the interior zoom
(`INTERIOR_ZOOM`) every house picture MUST be gone, so the town reads as a dollhouse.

#### Scenario: Clicking a house
- **WHEN** a person clicks a house at overview zoom
- **THEN** the camera flies to it and only that house's picture fades out, showing its room

#### Scenario: Zooming in on the town
- **WHEN** the camera zoom reaches `INTERIOR_ZOOM`
- **THEN** every house shows its room

### Requirement: A closed house hides its room
A room SHALL be drawn only while its house is open: with the house drawn solid, the room MUST
not show through it, gaps in the house picture included.

#### Scenario: Overview of the town
- **WHEN** the town is at overview zoom with no house focused
- **THEN** no room furniture is visible through any house

### Requirement: The window light belongs to the house
The window light SHALL show only on a closed house: warm when the agent is home, nearly out while
it sleeps, dim otherwise, and gone while the house is open.

#### Scenario: Opening a lit house
- **WHEN** a house whose agent is home is opened
- **THEN** its window light is gone and the room with the agent shows

### Requirement: Rooms come from interior maps
Each house kind SHALL have interior maps in `maps/interiors/` with the spots for every home
activity of that kind, in a few furniture variants, and an agent MUST keep the same variant.
Each standing furniture piece SHALL be drawn from its generated sprite, published to
`frontend/v3/assets/town/furniture/<name>.png`, on its map spot; a piece whose sprite did not
load MUST keep its old room picture. Rugs stay part of the floor.

#### Scenario: An agent cooking at home
- **WHEN** an agent's home activity uses the kitchen spot
- **THEN** its interior has that spot and the character stands on it

#### Scenario: A bed in the room
- **WHEN** a room whose map has a `bed` is drawn with art on
- **THEN** the bed is the published bed sprite, 48 px wide, standing on the bed's tiles from the map
