# Steam and bubbles as particles

## Why
Generated steam and cauldron loops change the base piece from frame to frame: the cauldron
jumps in colour and size, and the steam looks like a balloon or a pole. Three paid batches did
not fix it (GUL-2998, GUL-3010, GUL-3015).

## What Changes
- The steam over the stove and the bubbles over the cauldron are drawn by the renderer as small
  particles rising from the still furniture sprite.
- The stove and cauldron pictures never change while the particles move.

## Impact
- Capabilities: `house-interiors` (ADDED).
- Code: `frontend/v3/src/town-view.js`.
