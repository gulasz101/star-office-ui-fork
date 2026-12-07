# camera Specification

## Purpose

How the town is framed and moved. Code: `frontend/v3/src/camera.js` (`CameraRig`),
`src/gestures.js` (`townFraming`, `townOverview`). Browser check:
`scripts/v3/framing_browser_check.py`.

## Requirements

### Requirement: The town fills the window, readably
At start the camera SHALL fill the window with the town (no empty margin of grass beyond the
border) at a zoom where a house is at least 96 screen px wide and a character at least 24 screen px
tall. The start zoom MUST be 0.5 or a whole number, so pixel art stays crisp (`pixelArt: true`).

#### Scenario: A laptop window
- **WHEN** the page opens in a 1440x900 window
- **THEN** houses and characters are readable without zooming and the zoom is a whole number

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
