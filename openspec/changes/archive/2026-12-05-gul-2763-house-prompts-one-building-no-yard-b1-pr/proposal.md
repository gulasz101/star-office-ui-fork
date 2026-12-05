# House prompts: one building, no yard (B1 prompt fix)

## Why
Three B1 houses came out with a yard, a courtyard or a second tower, twice, with different seeds.
Their prompts ask for ground around the house and never say "one building", so the model draws it.
A house sprite stands on a town plot; anything on the ground around it breaks the set
(lodge-vision "Coherent pixel art").

## What Changes
- House subject lines no longer name a yard, garden, drive, fence or anything around the house.
- Every house prompt asks for exactly one building and nothing on the ground around it.

## Impact
- Capabilities: `art-pipeline` (ADDED).
- Code: `scripts/art/prompts.json` only. No sprite changes; shipped files stay.
