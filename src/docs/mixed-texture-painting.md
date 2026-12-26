# Mixed terrain textures

In the visual Texture picker, click a texture to select it alone. Ctrl+Click
(Cmd+Click on macOS) adds or removes a texture. Shift+Click selects the inclusive
visible range from the last clicked texture; Ctrl/Cmd+Shift+Click adds that range
to the palette. Ranges skip filtered textures and collapsed groups. If the
anchor is hidden or missing, Shift+Click selects only the clicked texture.
Enter or Space selects a focused tile; Ctrl/Cmd+Space toggles it, and
Shift+Space selects a range. Double-click selects one texture and closes the
picker. The picker and swatch show the selected count.
Floor, Ceiling, and Wall each retain their own palette. The ordinary texture
dropdown and Eyedropper select a single texture; **No texture** clears the
palette and still requires a valid texture before painting.

Brush and Paint Bucket use the same deterministic planner. Two textures form a
map-coordinate checkerboard. Larger palettes favor varied choices without
matching orthogonal neighbors. Existing neighbors influence those choices,
but only cells inside the operation are written. Repeated samples within a
stroke keep their first choice.

New worlds include White and three seeded versions each of Dirt, Stone, and
Moss, numbered 1–3 (10 textures). Names and IDs include the number, such as
**Moss 1** (`moss-1`). **Add Starter Textures** installs only missing starter IDs
in an existing world, keeping any customized definitions and assets. Default
choices are Dirt 1 for Floor, Stone 1 for Wall, and White for Ceiling; new maps
start without ceilings. Variants are available to select or mix without
changing an existing map.

In Terrain → Surface, **Randomize rotation** and **Randomize flips** are
independent options for Brush and Paint Bucket, with one texture or a palette.
Both start off. Each target (Floor, Ceiling, Wall) keeps its own settings.
Rotation chooses among four directions/quarter turns and disables the manual
Direction/Rotation control. Flips chooses each flip independently and disables
the manual flip controls. Turning either option off restores its manual values.

Orientations are resolved when painting using the map ID, tile coordinates,
surface target, wall face, and chosen texture ID, with separate hash salts for
rotation and each flip. Painting the same surfaces with the same texture and
settings produces the same result across Brush and Bucket operations. Redrawing
or loading a world never rerolls them. All wall faces receive the chosen texture
but get independent orientations; painting one face randomizes only that face.
Randomization leaves texture mixing and boundary discovery rules unchanged.

Each seeded starter tiles against copies of itself. Different seeds and
rotated/flipped copies are not guaranteed to match at their edges; mixed areas
can show seams.

For walls, neighbor comparisons use the selected face of adjacent wall cells.
With **All faces**, each distinct texture on any face of an adjacent wall counts
as a neighbor, and the chosen texture is applied to every affected face of the
painted wall. Open cells have no wall texture for neighbor comparison. Wall
creation and entrance protection follow the existing terrain rules.

The Terrain Paint Bucket has two boundary choices:

- **Matching Texture** keeps the existing Mode, Match by, Neighbors, and wall
  rules. The destination may contain one or several textures.
- **Until Selected Textures** fills connected cells until any selected
  destination texture is encountered. It crosses different source textures;
  clicking a destination texture does nothing. Mode and Match by are disabled.
  Neighbors and the applicable wall rules still govern traversal. Right-click
  uses the same discovered region and the usual erase/reset behavior.

For example, paint a closed two-texture carpet outline over a mixed stone floor,
then fill inside it using **Until Selected Textures** with the carpet textures
still selected. An open outline can let the fill reach the map edge. With
8-way neighbors, diagonally connected cells can also connect the interior to
the exterior. Select a region to impose an explicit limit.

An active selection takes precedence over Bucket boundary discovery and can
replace an existing mixture with any new palette. Each stroke or fill remains
one Undo/Redo action, restoring texture IDs and transforms together. Saved worlds
contain ordinary texture assets, per-cell texture IDs, and surface transforms;
palettes and randomization settings belong only to the editor session.
