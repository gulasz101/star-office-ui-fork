## ADDED Requirements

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
