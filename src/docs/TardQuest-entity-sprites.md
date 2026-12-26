# Entity sprites

The renderer now uses the sprite definitions loaded from the current world
for both map and battle drawing. Previously it loaded imported images but
continued looking up definitions in the original built-in sprite collection,
so imported sprite IDs could never be drawn.

Entity definitions and placed instances can select multiple sprites. Use
Ctrl (Command on macOS) to select several entries in Default Sprites or the
instance Sprites list. A typical entity combines a billboard sprite with a
surface sprite configured for the floor. Each sprite retains its own animation,
directional layout, dimensions, and surface plane.

Images → Sprites includes Rendering controls for billboard, directional, and
surface types; surface planes include floor, ceiling, and wall. Directional
frames remain a separate flag, which also supports directional surface sprites.

Instance selections replace the definition's whole sprite list. Select Use
definition sprites alone to inherit, or No sprite alone to suppress all sprites.
Use Definition Details also clears the sprite override. Existing single
spriteId values still load; edited assignments use spriteIds arrays.

Sprite renames update array assignments. Deletion is blocked while a sprite is
assigned to an entity definition or placed instance.

Validation: the browser integration test loads embedded sprite images and
checks that a billboard and floor surface on one entity enter their respective
renderer collections. It also checks inherited multi-sprite definitions and
scripted movement. Storage and image-import regression checks pass.
