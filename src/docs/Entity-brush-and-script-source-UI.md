# Entity Brush and script source UI

This update builds on the ID-character update.

## Inventory inspector

The Add selector, amount input and Add button are absent if an override
category has no unassigned definitions. They return when an entry is removed.

## Entity Brush

The Map Edit pane uses the same placement inspector in Select and Entity Brush
modes. With the Entity Brush active, the inspector edits an independent draft
placement. Editing the draft does not alter an existing map placement. Painting
clones the draft, including its properties, inventory, party and scripts.

The brush ID field is optional. A blank ID uses the map's regular generated ID;
otherwise the entered ID is used as the first placement's preferred ID. Later
placements receive numeric suffixes (`guard`, `guard-2`, etc.) when needed.
The editor preserves the draft when switching tools and resets it when a
new entity definition is chosen. The Eyedropper can initialize the draft from an
existing placement.

## Script sources

BAStard script section selectors use the original filled bullet (`•`) for
instance source, an open bullet (`○`) for definition source, and `•○` when
both exist. Empty or comment-only source does not count as executable code.
Definition-source tabs appear when inherited source exists and display the
same code editor in read-only mode. The instance source remains independently
editable. The Map placement selector and definition lists also display script
presence indicators.

The placement inspector now exposes all of the Entity Definition event sections,
including collision, sight, hearing, explosion and defeat, so inherited source
in those sections can be viewed as well.

## Verification

The Node regression suite passed (42 tests) including brush template cloning,
unique IDs, script-presence detection, and exhausted inventory controls.
An interactive browser pass was not possible in the current environment:
Chromium could not finish loading the local editor page. Manually check
painting, tab switching, script inheritance, and inventory controls in Firefox.
