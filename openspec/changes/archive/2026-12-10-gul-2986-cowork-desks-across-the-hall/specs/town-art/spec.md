## MODIFIED Requirements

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
