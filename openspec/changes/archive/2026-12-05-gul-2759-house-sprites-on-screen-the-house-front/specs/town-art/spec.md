## ADDED Requirements

### Requirement: Houses are drawn from the generated set
Each house SHALL be drawn from its kind's generated isometric sprite, published from
`assets/generated/town/batches/b1/<kind>_v1.png` to `frontend/v3/assets/town/houses/<kind>.png`
and anchored on its footprint like any house picture. A kind whose sprite did not load MUST use
the `cottage` sprite.

#### Scenario: A manor agent
- **WHEN** the town draws the house of an agent whose house kind is manor, with art on
- **THEN** the house picture is the published manor sprite, 288 px wide, standing on the house's footprint

#### Scenario: A sprite that did not load
- **WHEN** the sprite of a house kind is missing and the cottage sprite loaded
- **THEN** that house is drawn with the cottage sprite

## MODIFIED Requirements

### Requirement: A house stands on its footprint
A house picture SHALL be anchored so that its bottom diamond is the projected diamond of the
house's tile rectangle: for a house of w x h tiles it is (w + h) * 16 px wide, the size the art
generator makes. When no house sprite is loaded (art off, or no sprite file at all), a house MUST
be a plain isometric block in its kind's colour.

#### Scenario: A house of 10 x 8 tiles
- **WHEN** a house of 10 x 8 tiles is drawn
- **THEN** its picture is 288 px wide, its left edge is the left edge of the house rectangle's projected box, and the bottom corner of its footprint diamond, 160 px from that left edge, is the projected bottom corner of the house rectangle

#### Scenario: Art off
- **WHEN** the page opens with `?art=0`
- **THEN** every house is the plain isometric block in its kind's colour
