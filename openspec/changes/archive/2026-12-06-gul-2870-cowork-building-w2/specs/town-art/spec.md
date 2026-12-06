## ADDED Requirements

### Requirement: The cowork is a building with no roof
The cowork SHALL be drawn from the generated cowork shell, published to
`frontend/v3/assets/town/cowork/cowork.png`, anchored on the cowork's 14 x 12 tile rectangle
like a house picture, solid at every zoom and behind every desk and character inside it. Each
desk of the layout SHALL be drawn from the published `cowork_desk` sprite. When the shell did
not load, the cowork MUST be drawn as before: no building, and a plain block per desk.

#### Scenario: Six agents at overview
- **WHEN** the town has six agents and the page opens with art on at overview zoom
- **THEN** the cowork is the published shell, 416 px wide on the cowork rectangle, with six desk sprites inside it and no roof over them

#### Scenario: Zooming in on the cowork
- **WHEN** the camera zoom reaches `INTERIOR_ZOOM`
- **THEN** the cowork shell is still fully opaque

#### Scenario: Art off
- **WHEN** the page opens with `?art=0`
- **THEN** the cowork has no building and each desk is the plain desk block
