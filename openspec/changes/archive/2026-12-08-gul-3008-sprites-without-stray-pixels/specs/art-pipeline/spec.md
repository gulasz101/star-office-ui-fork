## ADDED Requirements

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
