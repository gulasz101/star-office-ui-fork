# Agents sit at their desks (C)

## Why
The cowork building and its desks are on screen (W2), but a working agent stands on its desk
seat, often with its back to its desk or facing sideways. The target picture shows agents
sitting at their desks, so a busy town should read as people at work.

## What Changes
- The `work` zone of every resident faces its own desk and is marked as a seated zone.
- A character that arrives at a seated zone sits: it faces the desk, is drawn a few pixels
  lower and the bottom of its frame (the legs) is hidden. It stands up before it walks away.
- Every other zone, the corridor rooms and the home life keep the standing pose.

## Impact
- Capabilities: `agent-activity` (ADDED).
- Code: `frontend/v3/src/town-life.js`, `frontend/v3/src/character.js`.
