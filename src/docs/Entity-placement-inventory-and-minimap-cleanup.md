# Entity placement inventory and minimap cleanup

This update is intended to be applied **after** the lighting/fog quantization
update. It does not modify those rendering changes.

## Editor changes

- The Entity Brush hides Shape and Brush Radius. The Eraser retains both controls.
  Shape and radius shortcuts do not modify Entity Brush settings.
- The Maps > Entities placement inspector now edits starting inventory.
  The editor displays effective inherited values when a category is not overridden.
- Inventory categories (Bitcoins, Items, Weapons, Armor, Rings) can be overridden
  independently. Enabling an override starts from the currently inherited values.
  Disabling it restores inheritance without overwriting the definition or variant.
- A category overridden with an empty object remains empty; it does *not* inherit
  the definition/variant category. A zero Bitcoins override also remains zero.
- Existing item and equipment definitions populate the category Add selectors.
  Overrides are saved in the existing `placement.properties.inventory` object.

## Inventory precedence

For each inventory category, the runtime now uses
`World.resolveEffectiveEntityInventory(placement)`:

1. The Entity Definition's inventory is the base.
2. A selected party variant with an inventory replaces the entire base.
3. Any keys explicitly present in `placement.properties.inventory` override
   that category, including empty objects and zero.

The editor uses the same resolver with
`{ includePlacementOverrides: false }` to show inherited contents. No migration
is necessary; saved placement data retains its existing shape.

## Minimap changes

- Only one entity glyph is drawn per cell.
- Player, then tangible entities (those with `onTouch`), then other entities.
- Within a priority tier, authored minimap layer, z-index, and the map's
  canonical ordering serve as tie-breakers.
- Entities disabled on the minimap are excluded from glyph selection, hover
  highlighting, and tooltip entity lists.
- A tooltip with exactly one visible entity uses that entity's name as the
  title without repeating it as a list entry. Multiple visible entities use
  an `Entities` heading and the ordered list of names.

## Checks

Node tests cover overlapping entities, hidden markers, player/tangible ordering,
hover glyph selection, tooltip composition, brush controls, inventory editing,
empty overrides, inheritance, variant changes, and world save/load.

Run from the project root:

```sh
node --test tests/suites/Minimap/*.cjs \
    tests/suites/Editor/mapPlacementInventoryTests.cjs \
    tests/suites/Party/partyConfigurations.cjs
```

Browser-dependent checks require an installed Playwright browser. Interactive
visual testing in the actual editor is still recommended.
