# Entity editor workflow refinements

This update builds on the Entity interface refinements, script-source tabs,
map placement inventory, and definition ID improvements.

## Definition selection and inventories

- Definitions → Map Entities shows only the illustrated, keyboard-accessible
  list (rather than showing the old `<select>` alongside it).
- Starting Inventory and placement inventory overrides use content-width Add
  selectors and accessible `+` (green) / `×` (red) action buttons.
- Item quantity validation and the rule that exhausted categories have no
  Add controls remain unchanged.

## Entity tools and clipboard

- The Entity layer no longer offers Eyedropper. Select → **Use as Brush**
  copies the selected placement into the editable brush draft, including
  properties, party options, inventory overrides, scripts, and sprites.
- When Select is active on the Entity layer, Ctrl+C (or Copy in the selection
  menu) copies an individually selected entity if no region is selected.
  Other entities sharing its cell are not included in the clipboard snapshot.
- Ctrl+V pastes the copied entity at the selected map cell, preserving scripts
  and overrides, assigning a unique ID, selecting the new placement, and using
  the existing undo/redo history system.
- Region copy/paste remains unchanged when a region selection exists.
- Newly copied placement and party-assignment IDs use numeric hyphen suffixes.
  Duplicate definition/variant IDs also use hyphen suffixes. Existing saved
  IDs are not renamed.
- A brush with an explicit ID shows the next available ID immediately after
  painting. Use as Brush derives the next ID from the selected placement and
  avoids repeating existing numeric suffixes where the base exists.

## Entity inspector

- Identity, definition, tags, sprite, and direction controls share the same
  aligned label/value grid as the Cell inspector.
- Tags appear as individually removable chips, with a New tag field and
  suggestions from existing entity tags. The placement's inherited vs.
  overridden tag-array semantics are preserved.
- Movement settings sit in an expandable **Movement** section with an
  inherited timing label, explicit Turn-based override, and Real-time
  override with a configurable interval (50–60,000 ms). Steps per turn
  continues to support blank = inherit, and the BAStard Movement Allowance
  script can still override movement allowance dynamically.
- An explicit Turn-based placement override is represented by
  `properties.movementTiming = "turn"`; the BAStard runtime's movement
  scheduler honors that choice even when the definition is Real-time.
  Removing the override restores definition timing.

## Checks

- Node source syntax checks for changed JavaScript and browser test files.
- Focused new tests for next IDs, one-entity copy with stacked occupants,
  Use as Brush cloning, and movement inheritance/overrides.
- Complete non-browser Editor regression suite.
- Browser automation remains unavailable in this environment. Chromium's
  headless local-page attempt did not finish, so visual interaction requires
  verification in the user's browser.
