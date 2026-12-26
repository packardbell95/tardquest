# Editor minor UI maintenance (November 2026)

This incremental update builds on `TardQuest-entity-workflow-polish-update.zip`.
It fixes five editor interactions and makes Settings labels line up.

## Changes

- **Inherited inventory:** Saving an authored definition refreshes the visible
  map placement inventory. Returning to the Maps tab also re-resolves the
  inventory using the latest definitions, including per-category overrides.
- **Inventory buttons:** Both starting-inventory and placement-override add
  and remove controls have descriptive `title` text (for example,
  `Add Weapon` / `Remove Item`) and singular accessible labels.
- **Entity Brush:** The first Map Entity definition becomes the default brush
  selection. The Entities layer is disabled, with a tooltip, if there are no
  Map Entity definitions. An Entity brush always previews one cell even if no
  draft exists yet or another layer's radius is greater than zero.
- **Tooltip lifecycle:** Open tooltips are dismissed on window blur or when a
  tab becomes hidden. Focus restoration does not reopen them without a fresh
  action, and displaying a tooltip closes one from another group.
- **Waypoints icon:** The Waypoints tool references
  `assets/editor/icons/waypoint.png`. This file is not in the original source
  archive provided here and is expected to be present in the consumer's
  project as described by the author. It is not included in this ZIP.
- **Settings layout:** Labels for map music, speech synthesis, BAStard output,
  autocomplete, syntax theme, and font use a consistent label column on
  desktop, with the existing stacked layout on narrow viewports.

## Verification

Run the non-browser Editor tests:

```sh
find tests/suites/Editor -maxdepth 1 -name '*.cjs' \
    ! -iname '*browser*' ! -name 'directMenus.cjs' -print0 | \
    xargs -0 node --test --test-concurrency=2
```

An interactive browser smoke test was attempted in Chromium but the local page
load did not complete in this environment. The changes therefore still merit
visual verification in Firefox, particularly tooltip focus and Settings layout.
