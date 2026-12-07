## MODIFIED Requirements

### Requirement: Labels stay readable
Each name label SHALL be 12 px tall on screen at every zoom (`NAMEPLATE_SCREEN_PX` in
`frontend/v3/src/town-view.js`) and MUST not cover the character it names. Two labels shown on
screen MUST never overlap: when a label would overlap a label already shown, it is hidden until
there is room, and labels are placed in the order the agents joined the town.

#### Scenario: Reading a name
- **WHEN** the page opens with three agents
- **THEN** each agent's name is readable next to its character

#### Scenario: Zooming in
- **WHEN** the camera zooms from the overview to the closest zoom
- **THEN** every label stays 12 px tall on screen

#### Scenario: A full cowork
- **WHEN** twelve agents sit at their desks in the cowork
- **THEN** no two labels shown on screen overlap
- **AND** the first agent's label is shown
