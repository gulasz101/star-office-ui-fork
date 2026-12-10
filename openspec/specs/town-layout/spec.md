# town-layout Specification

## Purpose

Where things are in the town: plots, houses, roads and the cowork, as data. Code:
`frontend/v3/src/town.js` (pure, no Phaser), drawn by `src/town-view.js`. Positions are tile
coordinates (`TILE = 32`, `src/config.js`); pixel maths stays inside the renderer.

The town is a plaza with the cowork and a fountain, one dirt ring road per ring, houses outside
the ring, tree clumps and a pond (GUL-2629, PR #25; spec caught up by GUL-2663).

## Requirements

### Requirement: Layout is pure data
The town layout SHALL be computed by pure functions (`layoutTown`, `buildTownGrid`, `townPath`)
from the list of agents alone: no Phaser, no DOM, no clock and no randomness, so the renderer and
the Node tests get the same answer.

#### Scenario: Same agents, same town
- **WHEN** `layoutTown` runs twice with the same agents
- **THEN** both results are identical

### Requirement: One plot per agent, stable for life
Each agent SHALL get one plot with one house whose kind comes from its room. A plot MUST be
decided by the agent's index alone, so adding agents never moves an existing house. Plots sit in
bands outside the ring road, one band per ring: ring 1 holds 18 plots, ring 2 holds 28 and ring 3
holds 38. Ring 1 is always laid out in full; its empty plots hold trees.

#### Scenario: A new agent arrives
- **WHEN** a nineteenth agent joins a town of eighteen
- **THEN** the first eighteen houses keep their tiles and the new house is the first plot of ring 2

#### Scenario: A small town
- **WHEN** the town has six agents
- **THEN** the town bounds are those of the full ring 1 band, and the twelve empty plots hold trees

### Requirement: One cowork at the centre with a desk per agent
The centre of the town SHALL be a stone plaza of 54 x 26 tiles. The one cowork building MUST
fill the plaza's top edge, with one desk and seat per agent in rows across the whole hall, each
seat on the tile below its desk, and four shared spots (coffee bar, server rack, build bay,
bookshelf) on the hall's right side, clear of every desk. A fountain MUST stand in the plaza's
open part below the cowork. A desk MUST never move once it exists.

#### Scenario: Desks for residents
- **WHEN** the town has five agents
- **THEN** the cowork has a desk with a seat for each of them

#### Scenario: A small team fills the hall
- **WHEN** the town has thirteen agents
- **THEN** their desks stand in four rows on both sides of the cowork's middle aisle, each seat on the tile below its desk

#### Scenario: Room to walk
- **WHEN** the town has fifty agents
- **THEN** `townPath` finds a path from every door to its desk seat and to each shared spot

#### Scenario: The fountain
- **WHEN** the town is laid out for any number of agents
- **THEN** the fountain stands on the plaza below the cowork, in the same tile every time

### Requirement: Walkable roads and doors
Each ring in use SHALL have one 2-tile dirt ring road just inside its band of plots, and one gate road
MUST run from the plaza's bottom edge to the town's bottom edge. Every house door MUST face its
ring road, and `townPath` MUST find a walkable path from any door to any cowork seat or shared
spot.

#### Scenario: Walking to work
- **WHEN** a character needs to go from its door to its desk
- **THEN** `townPath` returns a path of walkable tiles from the door to the seat

#### Scenario: Doors face the road
- **WHEN** a plot sits on the north side of its ring
- **THEN** its door is on the plot's south wall, towards the ring road

### Requirement: Trees in clumps and a pond
Trees SHALL stand in clumps of 3 to 6, on empty plots and in the corners of each band, never
alone in a field. The town MUST have one pond in the bottom-left corner of the ring 1 band, and
neither the pond nor a tree MAY sit on a road, a plot's house or the plaza.

#### Scenario: An empty plot
- **WHEN** a ring 1 plot has no agent
- **THEN** it holds one clump of 3 to 6 trees

#### Scenario: The pond
- **WHEN** the town is laid out for any number of agents
- **THEN** the pond lies in the bottom-left corner of the ring 1 band and no path crosses it
