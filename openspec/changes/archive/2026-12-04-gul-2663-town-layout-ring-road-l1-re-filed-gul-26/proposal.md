# Town layout ring road (L1)

## Why
GUL-2629 (PR #25) replaced the street grid with a plaza, a fountain, one dirt ring road, houses
outside the ring, tree clumps and a pond. It finished under a spec accepted before OpenSpec, so
`openspec/specs/town-layout` still describes the old grid (rings of 8/16/24). This change makes
the spec say what master does.

## What Changes
- Rings hold 18, 28 and 38 plots, outside the ring road; ring 1 is always laid out in full.
- The centre is a 54 x 26 plaza with the cowork on its top edge and a fountain below it.
- One 2-tile dirt ring road per ring plus the gate road; every door faces its ring road.
- New requirement: trees grow in clumps and the town has a pond.
- No code changes.
