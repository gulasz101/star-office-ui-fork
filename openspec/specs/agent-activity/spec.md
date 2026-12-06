# agent-activity Specification

## Purpose

How events turn into a character's place, pose and bubble. Code: `frontend/v3/activity.js`
(pure event mapping), `src/feed.js`, `src/town-life.js`, `src/homelife.js`. Serves lodge-vision
"Activity is visible".

## Requirements

### Requirement: Events map to a zone, an activity and a bubble
`mapEvent` SHALL turn any feed item into `{zone, activity, bubble}` and MUST never throw, so a junk
item still gives a valid answer. Zones are `work`, `ops`, `build`, `read`, `wait` (in the cowork)
and `rest`, `entry` (at home).

#### Scenario: A session starts
- **WHEN** the feed has a `session_start` event
- **THEN** the character is `arriving` at its door

#### Scenario: A junk event
- **WHEN** the feed has an item with no `event_type` and a string payload
- **THEN** `mapEvent` returns a valid triple instead of throwing

### Requirement: Work happens in the cowork, rest at home
The `work` zone SHALL be the agent's own desk seat, the other cowork zones its standing spot at the
shared places, and `rest` and `entry` its own house.

#### Scenario: A tool call
- **WHEN** an agent's newest event is a `tool_call` for `Edit`
- **THEN** the character walks to its desk in the cowork

### Requirement: Bubbles are short and private
A bubble SHALL be at most 28 characters. Shell bubbles MUST show only `$ <program>` and, for
well-behaved CLI families, one subcommand; file bubbles MUST show only the basename. Arguments,
URLs, patterns and output MUST never appear.

#### Scenario: Editing a deep file
- **WHEN** an agent edits `/home/x/project/src/very/deep/module.js`
- **THEN** the bubble names `module.js` and no directory

### Requirement: Idle agents drift home
With no new event for more than 60 seconds a working agent SHALL go for coffee; past 5 minutes it
MUST go home to rest. An agent already resting at home MUST stay home.

#### Scenario: Five minutes of silence
- **WHEN** an agent has posted nothing for 6 minutes
- **THEN** its character is at home

### Requirement: Home life is repeatable
At home an agent SHALL follow a day schedule decided by its name, house kind and the Warsaw clock
alone (8 shared activities plus 2 or 3 of its kind, 5 to 20 minute segments): no randomness at run
time, so every viewer sees the same thing.

#### Scenario: Two viewers at once
- **WHEN** two browsers show the same agent at home at the same instant
- **THEN** both show the same home activity

### Requirement: The house shows who is home
A house SHALL look `away` while its agent is out, `home` while it rests, and `asleep` at night
(22:00 to 06:59 Warsaw time) or after 2 hours without an event.

#### Scenario: Late at night
- **WHEN** an agent rests at home at 23:30 Warsaw time
- **THEN** its house looks asleep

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
