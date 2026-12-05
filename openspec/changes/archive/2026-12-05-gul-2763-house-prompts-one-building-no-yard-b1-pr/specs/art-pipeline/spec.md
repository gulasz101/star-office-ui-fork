## ADDED Requirements

### Requirement: A house prompt draws one building and no ground
Every house prompt in `scripts/art/prompts.json` SHALL contain the sentence "Exactly one building
stands in the frame, with nothing on the ground around it." right after its subject line. A house
subject line MUST NOT ask for anything on the ground around the house: no yard, garden,
courtyard, patio, drive, fence, shed, plinth, lawn or palms, and nothing "outside", "beside" or
"around" it.

#### Scenario: Pricing a house
- **WHEN** someone runs `generate.py --backend gemini --kinds sandstone --batch x --dry-run`
- **THEN** the printed prompt contains "Exactly one building stands in the frame" and its subject
  line names no garden, yard or palms
