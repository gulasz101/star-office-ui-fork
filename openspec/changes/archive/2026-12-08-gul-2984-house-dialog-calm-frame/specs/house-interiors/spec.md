## ADDED Requirements

### Requirement: A room fits a calm frame
The house dialog SHALL size its room box from the room's own drawn bounds, floor and props
alike, at the dialog zoom plus a 16 px margin on every side, and its camera MUST paint the slate
backdrop (`ROOM_BACKDROP`, `#9fb3b8`) round the room while the room canvas paints no fill of its
own. The card next to the room SHALL be an opaque panel only as tall as its content, and the town
behind the dialog MUST be dimmed.

#### Scenario: A prop above the floor
- **WHEN** a house whose room holds a prop standing above its floor is opened
- **THEN** the frame holds the whole room, that prop included, with a 16 px slate margin round it

#### Scenario: The room in the frame
- **WHEN** the dialog is open
- **THEN** the room canvas shows no dark fill, the card is opaque and content-high, and the town behind is dimmed
