# House sprites on screen, the house front fades (W1)

## Why
The town is isometric (lodge-vision "One projection per town") and the B1 house art is in the
repo (GUL-2710, PR #30), but every house is still a plain coloured block. This change draws each
house from its generated sprite, so the town starts to look like the target picture.

## What Changes
- The 11 B1 house sprites are published into the served tree, `frontend/v3/assets/town/houses/`.
- Each house is drawn from its kind's sprite; a missing sprite falls back to `cottage`, and with
  art off the house stays the plain block.
- The whole house picture fades on focus or at interior zoom, not only a roof.

## Impact
- Capabilities: `town-art` (ADDED, MODIFIED), `house-interiors` (RENAMED, MODIFIED).
- Code: `frontend/v3/src/town-view.js`, `frontend/v3/src/main.js`, `scripts/v3/publish_town_art.py`.
