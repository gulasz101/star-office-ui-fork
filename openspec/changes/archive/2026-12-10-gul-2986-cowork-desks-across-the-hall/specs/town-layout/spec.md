## MODIFIED Requirements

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
