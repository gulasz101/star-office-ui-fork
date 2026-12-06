## MODIFIED Requirements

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
