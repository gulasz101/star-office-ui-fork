## MODIFIED Requirements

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

## ADDED Requirements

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
