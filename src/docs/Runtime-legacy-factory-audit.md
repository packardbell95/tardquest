# Runtime legacy factory audit

The game now loads authored Worlds. `BAStardEventBridge` creates authored map
entities from World definitions through `MapEntityBuilder`; it does not call
the old TardQuest map population factories.

- `MapEntityEnemyFactory`, `MapEntityNpcFactory`, and
  `TardQuestMapGenerator` have been removed. Their last runtime callers were
  retired fixed cheat shortcuts. World entity definitions and map placements
  now supply NPCs, enemies, and layouts.
- `MapEntityFeatureFactory` has been removed. Current Worlds provide entity,
  sound, overlay, sprite, texture, and inventory definitions directly.
- `TardQuestPartyMemberFactory` has been removed. Worlds select a player with
  `playerPartyMemberDefinitionId`, and
  `PartyMemberDefinitionRepository` creates both the player and placed party
  members from serializable definitions. Save restoration uses a matching
  authored definition when one exists and a generic shell for older unknown
  member types before applying their complete saved state.
- Player entity bootstrap data is also World-owned. A World may select an
  entity definition with `playerEntityDefinitionId`; its inventory, currency,
  sprites, tags, name, and party capacity are applied on a fresh start through
  `MapEntityDefinitionRepository`. HUD and control callbacks remain host code.
- `World` normalizes entity and party-member definitions at both load and edit
  boundaries. Invalid runtime-consumed fields or mismatched definition IDs are
  rejected atomically, while unknown fields remain available for extensions.

The editor's `MapLayoutGenerator` is the only map generation tool. New Worlds
do not inherit any of the compatibility constructors by matching an item ID.

## World and save isolation

- Save records are keyed by the stable authored World ID, and gameplay state
  repeats that identity. Loading rejects state belonging to another World.
- Reapplying edits may preserve runtime state only while the World ID remains
  unchanged. Loading a different World resets player/runtime state, deferred
  autosaves, and the session play-time clock even when map IDs overlap.
- Quick and automatic saves retain the originating World ID across asynchronous
  slot selection. A save already in flight is rejected if the active World
  changes before its write begins.
- The development World schema is version 0. Older development snapshots are
  rejected rather than migrated, and definitions never inherit metadata or
  behavior merely because an ID matches retired content.
