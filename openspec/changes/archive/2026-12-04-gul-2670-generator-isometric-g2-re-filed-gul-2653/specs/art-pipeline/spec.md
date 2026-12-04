## MODIFIED Requirements

### Requirement: Set coherence
Generated sprites SHALL be keyed, fitted to the size of their subject (see "Sprite size follows
the footprint") and mapped to the set palette (`assets/generated/town/set1/palette.json`). Size,
border and colour faults MUST be recorded in the manifest. The owner's eye on the images is the
verdict, not the fault list.

#### Scenario: A house sprite
- **WHEN** a house (footprint 10 x 8 tiles, lift 144) is generated
- **THEN** the shipped PNG is 288x288 px in the set palette, next to its raw image and manifest

#### Scenario: The cowork sprite
- **WHEN** the `cowork` subject (footprint 14 x 12 tiles, lift 112) is generated
- **THEN** the shipped PNG is 416x320 px

## ADDED Requirements

### Requirement: Sprite size follows the footprint
Every subject in `scripts/art/prompts.json` SHALL have a footprint of `w` x `h` tiles and a lift
in px. Its sprite MUST be `(w + h) * 16` px wide and `(w + h) * 8 + lift` px tall: the bounding box
of the footprint in the town's 2:1 isometric projection (one tile is a 32x16 px diamond) plus the
object's height.

#### Scenario: A furniture sprite
- **WHEN** a `bed` (footprint 2 x 1 tiles, lift 32) is generated
- **THEN** the shipped PNG is 48x56 px

### Requirement: Prompts draw the isometric town
Every prompt SHALL carry the camera block of `scripts/art/prompts.json`, which describes a 2:1
isometric view in our own words: a diamond footprint, two front walls meeting at a vertical
corner, light from the top left, no perspective. No prompt MAY ask for a top-down or straight-on
view.

#### Scenario: Pricing any subject
- **WHEN** someone runs `generate.py --dry-run` for any subject
- **THEN** its printed prompt contains the camera block and the word "isometric", and not the
  words "top-down"

### Requirement: Cowork and furniture subjects
`--kinds` SHALL accept `cowork` (a one-storey building shell with no roof and no furniture),
`cowork_desk` (one work desk with its chair and screen) and every furniture name in the
`furniture` object layer of `frontend/v3/maps/interiors/*.json`. A furniture subject's footprint
MUST equal the tile size of that object in the maps.

#### Scenario: Pricing the cowork run
- **WHEN** someone runs `generate.py --backend gemini --kinds cowork,bed --batch x --dry-run`
- **THEN** it prints 2 prompts with the sizes 416x320 and 48x56 and an estimate of 0.13 USD, writes
  no file and makes no network call
