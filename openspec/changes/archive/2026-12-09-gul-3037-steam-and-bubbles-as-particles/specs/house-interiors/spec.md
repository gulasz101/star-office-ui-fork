## ADDED Requirements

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
