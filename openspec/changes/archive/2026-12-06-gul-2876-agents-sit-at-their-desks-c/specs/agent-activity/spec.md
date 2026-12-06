## ADDED Requirements

### Requirement: A working agent sits at its desk
A character SHALL sit once it arrives at its `work` zone, its own desk seat in the cowork: it
faces its desk, its sprite is drawn `SIT_POSE.dropPx` px lower and the bottom
`SIT_POSE.cropPx` px of its frame are hidden, and it plays its activity animation. It MUST
stand up, full frame back on its feet, before its first step to any other zone. Every other
zone keeps the standing pose.

#### Scenario: An agent edits a file
- **WHEN** an agent's newest event is a `tool_call` for `Edit` and its character has reached its desk seat
- **THEN** the character sits facing its desk and plays the typing animation

#### Scenario: Going for coffee
- **WHEN** a seated agent's next target is the `wait` zone
- **THEN** the character stands up before it takes its first step

#### Scenario: More work at the same desk
- **WHEN** a seated agent gets another event whose zone is `work`
- **THEN** the character stays seated
