# art-pipeline Specification

## Purpose

How Lodge art is made so it ships cleanly and looks like one set. Code: `scripts/art/generate.py`,
`scripts/art/prompts.json`, `scripts/art/loops.json`, `scripts/art/postprocess.py`. Art lives under `assets/generated/`.
Serves lodge-vision "Coherent pixel art". Paid runs go to Andrzej.

## Requirements

### Requirement: One generator for all art
New art SHALL be generated through `scripts/art/generate.py` with `--backend gemini` (the main
engine, the official Gemini API) or `--backend flux` (FLUX.2-klein-4B, the local fallback), so
prompts, palette, size checks and manifests stay in one place. `--dry-run` MUST print the prompts
and the cost and call nothing.

#### Scenario: Pricing a batch
- **WHEN** someone runs `uv run python scripts/art/generate.py --backend gemini --kinds cottage --batch b0 --dry-run`
- **THEN** it prints the prompts and the cost, writes no file and makes no network call

### Requirement: Keys only from the environment
The Gemini key SHALL be read only from the `GEMINI_API_KEY` environment variable: never a flag, a
file in the repo, a manifest or a log.

#### Scenario: Running without a key
- **WHEN** a real Gemini run starts without `GEMINI_API_KEY`
- **THEN** it stops before any call and says the variable is missing

### Requirement: Provenance next to every file
Every generated file SHALL have a manifest next to it with the model, prompt, seed and
post-processing. A batch directory MUST be write-once: a second run into it refuses before calling
a backend, and shipped files MUST stay; new art goes into new files.

#### Scenario: Re-running a batch
- **WHEN** a run targets a batch directory that already exists
- **THEN** it exits 1 before calling the backend

### Requirement: Clean provenance
Prompts SHALL describe objects in our own words, with no game, anime or vehicle names, no brand
marks and no readable text; reference images MUST come only from our own generated art. Qwen-Image-2.1,
non-commercial weights, Star-Office or LimeZu art and the unofficial Gemini web bridge MUST never be used.

#### Scenario: Writing a prompt
- **WHEN** someone adds a subject line to `scripts/art/prompts.json`
- **THEN** it names no game, franchise, brand or vehicle model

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

### Requirement: A house prompt draws one building and no ground
Every house prompt in `scripts/art/prompts.json` SHALL contain the sentence "Exactly one building
stands in the frame, with nothing on the ground around it." right after its subject line. A house
subject line MUST NOT ask for anything on the ground around the house: no yard, garden,
courtyard, patio, drive, fence, shed, plinth, lawn or palms, and nothing "outside", "beside" or
"around" it.

#### Scenario: Pricing a house
- **WHEN** someone runs `generate.py --backend gemini --kinds sandstone --batch x --dry-run`
- **THEN** the printed prompt contains "Exactly one building stands in the frame" and its subject
  line names no garden, yard or palms

### Requirement: Loops are made from one base picture
Every ambient loop in `scripts/art/loops.json` SHALL be generated by `generate.py --backend gemini`
as frames that each edit one base picture: the loop's `base`, a raw image of our own under
`assets/generated/`, sent as the reference with every frame prompt. Each frame MUST be cut and
scaled exactly like the sprite of the loop's furniture piece made from that base, with `headroom`
px of space above it, so the frames match each other and the piece they are drawn over.

#### Scenario: Pricing the loops
- **WHEN** someone runs `generate.py --backend gemini --kinds steam_pot,cat_basket_loop --batch x --dry-run`
- **THEN** it prints 4 prompts with the sizes 32x64 and 32x48 and the base of each loop, and an
  estimate of 0.27 USD, writes no file and makes no network call

#### Scenario: A frame lines up with its piece
- **WHEN** the backend returns a loop's base picture unchanged as a frame
- **THEN** the frame's bottom rows are pixel for pixel the piece's sprite made from that base
  and its headroom rows are empty

#### Scenario: A loop without a clean base
- **WHEN** a loop's base is missing or lies outside `assets/generated/`, or the backend is `flux`
- **THEN** the run exits 1 before a batch directory exists and before any backend call

### Requirement: Sprites keep flat faces flat
`postprocess` and `fit_loop_frame` in `scripts/art/postprocess.py` SHALL shrink the keyed picture
by majority: the picture is mapped to the set palette at full size, and each sprite pixel takes
the colour, or the transparency, that covers most of its block of source pixels. A lone source
pixel MUST NOT become a sprite pixel.

#### Scenario: Specks in a flat face
- **WHEN** a raw picture holds one flat square of a palette colour with single pixels of another
  palette colour scattered over it, and a 1 px pale grey ring around it
- **THEN** every opaque pixel of its sprite has the square's colour

#### Scenario: Outlines stay
- **WHEN** a block of source pixels is half transparent and half one opaque colour
- **THEN** the sprite pixel takes the opaque colour

### Requirement: A batch is re-made from its raws
`generate.py --reprocess <src> --batch <new>` SHALL rebuild every sprite of batch `<src>` from the
raw picture its manifest names, into the new batch `<new>`, with no backend call and no key. The
source batch MUST stay unchanged, and each new manifest names its source raw and `<src>`.

#### Scenario: Re-making a batch
- **WHEN** someone runs `generate.py --reprocess L1 --batch L2` on a batch with a house sprite and a
  loop frame
- **THEN** `L2` holds the same png and manifest names, each png is what `postprocess` or
  `fit_loop_frame` makes from its raw today, and `L1` is byte for byte as before

#### Scenario: A re-make that cannot be trusted
- **WHEN** `<new>` already holds files, `<src>` does not exist, or a loop frame's base picture no
  longer matches the `base_sha256` in its manifest
- **THEN** the run exits 1 and writes nothing
