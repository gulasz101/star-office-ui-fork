# house-interiors Specification

## Purpose

How a person sees inside a house. Code: `frontend/v3/src/interiors.js` (pure), the rooms in
`frontend/v3/maps/interiors/`, drawn by `src/town-view.js`. Serves lodge-vision "House interiors
are visible". Browser checks: `scripts/v3/interior_browser_check.py`, `scripts/v3/closed_house_check.py`.

## Requirements

### Requirement: A closed house hides its room
A room SHALL never be drawn on the town map: every room and its ambient loops are drawn off the
map at the room offset (`ROOM_OFFSET` tiles in `frontend/v3/src/interiors.js`), and only the
room of the open dialog is visible. Every house picture MUST stay solid at every zoom.

#### Scenario: Overview of the town
- **WHEN** the town is at overview zoom with no dialog open
- **THEN** no room furniture is visible through any house

#### Scenario: Zooming in on the town
- **WHEN** the camera zoom reaches the closest zoom
- **THEN** every house picture is still solid

### Requirement: The window light belongs to the house
The window light SHALL show on every house: warm when the agent is home, nearly out while it
sleeps, dim otherwise.

#### Scenario: A lit house
- **WHEN** an agent is home
- **THEN** its house's window light is warm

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

### Requirement: A house opens in a dialog
Clicking or tapping a house SHALL open a dialog that shows that house's room, drawn by a second
camera at a whole-number zoom, with its furniture, its ambient loops and its resident while the
resident is inside the house, next to the agent's card with its current activity and latest
events. Escape, the dialog's close button or a click outside the dialog MUST close it without
moving the town camera.

#### Scenario: Opening a house
- **WHEN** a person clicks a house at any zoom
- **THEN** a dialog opens with that house's room, its furniture and the agent's card
- **AND** the town camera stays where it was

#### Scenario: The resident at home
- **WHEN** the dialog is open and its agent is inside its house
- **THEN** the agent's character is drawn in the dialog's room in the same pose

#### Scenario: Closing the dialog
- **WHEN** the dialog is open and the person presses Escape
- **THEN** the dialog closes and every house on the map is still closed

### Requirement: The house dialog frames the room without dark space
The house dialog SHALL frame the open room tightly: the room box MUST be as large as the room's
floor and furniture at the dialog's whole-number zoom plus a 16 px margin on each side, and every
part of the box the room does not cover MUST show the slate backdrop `#9fb3b8`, never a dark
fill. The agent's card MUST be an opaque panel only as tall as its content, and the town behind
the dialog MUST be dimmed while the dialog is open.

#### Scenario: Opening a house on a wide screen
- **WHEN** a person opens a house at 1440x900
- **THEN** the room box is the room's size at the dialog zoom plus 16 px on each side
- **AND** around the floor and furniture the box shows only the slate backdrop

#### Scenario: Opening a house on a phone
- **WHEN** a person opens a house at 390x844
- **THEN** the room box is the room's size at zoom 1 plus 16 px on each side
- **AND** the card sits under the room and is only as tall as its text

### Requirement: Steam and bubbles are particles
In a house's room, the steam over the stove and the bubbles over the cauldron SHALL be drawn by
the renderer as small particles rising from the still furniture sprite (`PARTICLE_LOOPS` in
`frontend/v3/src/town-view.js`), not as generated picture frames. The stove and cauldron
pictures MUST stay the same picture while the particles move.

#### Scenario: An agent cooking
- **WHEN** the house dialog is open and its agent cooks at the stove
- **THEN** pale steam rises from the stove's chimney
- **AND** the stove picture does not change

#### Scenario: A room with a cauldron
- **WHEN** the dialog of a house whose room holds a cauldron is open
- **THEN** small bubbles rise from the cauldron's surface
- **AND** the cauldron picture does not change
