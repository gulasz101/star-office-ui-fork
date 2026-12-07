## MODIFIED Requirements

### Requirement: Pan, zoom and focus
A person SHALL pan by drag or keys, zoom with the wheel or `+`/`-` around the cursor, click a
desk to fly to it, and click a house to open its dialog without moving the camera. Esc MUST close
an open dialog first, and otherwise return the camera to the town view. On touch, one finger MUST
pan and two fingers MUST pinch-zoom.

#### Scenario: Leaving a focused desk
- **WHEN** a desk is focused and the person presses Esc
- **THEN** the camera returns to the town view

#### Scenario: Clicking a house
- **WHEN** a person clicks a house
- **THEN** its dialog opens and the camera does not move
