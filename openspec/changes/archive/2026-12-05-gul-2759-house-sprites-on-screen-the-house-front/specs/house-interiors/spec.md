## RENAMED Requirements

- FROM: `### Requirement: The roof opens on focus or at interior zoom`
- TO: `### Requirement: The house front opens on focus or at interior zoom`

## MODIFIED Requirements

### Requirement: The house front opens on focus or at interior zoom
A house picture SHALL be solid when the town is viewed from outside and SHALL fade out as a whole
while that house is focused, so its room shows on the house footprint; at the interior zoom
(`INTERIOR_ZOOM`) every house picture MUST be gone, so the town reads as a dollhouse.

#### Scenario: Clicking a house
- **WHEN** a person clicks a house at overview zoom
- **THEN** the camera flies to it and only that house's picture fades out, showing its room

#### Scenario: Zooming in on the town
- **WHEN** the camera zoom reaches `INTERIOR_ZOOM`
- **THEN** every house shows its room
