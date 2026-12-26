# Shared Image Pool — Stage 1

## Direction

Individual images are the primary World-owned visual assets. Sprite sheets
will eventually be an import/export workflow: they will be sliced into selected
independent images on import, and the original sheet need not be kept. The
future animation schema will reference Image IDs directly, without supporting
both image regions and sheet coordinates.

**No backward-compatibility layer is planned.** All existing development
examples and rendering consumers will be updated to the new schema as the
migration proceeds.

## Implemented in this stage

- `World.imageDefinitions`: independent, uniquely identified image records.
  Images have `id`, `name`, `src`, `width`, `height`, plus optional source
  metadata. They do **not** have a hardcoded use/category field.
- `Graphics` (Visuals) → **Images**: import multiple images or an image folder,
  browse/preview, search, rename, and remove unused assets.
- Image pool visibility defaults to **Unassigned**. The selector also supports
  **Assigned** and **All Images**. Filtering is derived from `imageId`
  references in Sprites, Portraits, Backgrounds, and Surface Textures, including
  nested animation frames. Search applies within the selected filter.
- Stable `imageId` references are updated when their Image ID is renamed.
  Images with references cannot be deleted. The UI lists usages and disables
  Delete Image while the image is assigned.
- The World ZIP package stores the Image pool in `assets/images/` (one binary
  per Image definition). Test preview transfers these assets as well. Image
  metadata is validated on load/save; dangling references cause an error.
- File reimport by the same source path updates the existing image, preserving
  its ID and assignments. Invalid imports are discarded without replacing an
  existing image.

### Data shape

```json
{
    "imageDefinitions": {
        "mole-idle": {
            "id": "mole-idle",
            "name": "Mole Idle",
            "src": "assets/images/mole-idle.png",
            "width": 24,
            "height": 32
        }
    }
}
```

In editor memory, `src` is an object URL managed by `TardQuestAssetStore`.
The ZIP builder replaces it with the package-relative file path and rewrites
it to a new object URL when the World opens. Consumers will reference Images
by stable `imageId`, not duplicate the source URL.

## Deliberately not changed yet

Stage 1 creates and packages shared images but **does not yet wire the older
Backgrounds, Textures, Portraits, or Sprite Sheet editor controls to the pool**.
Those consumers continue operating as before so the battle renderer and
existing examples remain usable during the migration. The Assigned filter
will begin populating as those consumers adopt `imageId` in later stages.
This is an incremental development baseline, not a legacy compatibility path.

Next, migrate Backgrounds, Textures and Portraits to refer to shared Images;
allow selecting an image directly from the pool with Unassigned as the
initial picker filter, but let the author choose Assigned/All and search to
reuse an asset. Retain procedural backgrounds as non-image definitions.

Then migrate Sprites and their animations to independent Image IDs, add
sheet-slicing import and sheet/image export, and remove the retired sheet
schema and editor. A pixel editor can then work directly on shared Images.

## Verification

Run:

```sh
node --test tests/suites/World/sharedImagePool.cjs \
    tests/suites/Editor/imagePoolWorkspace.cjs \
    tests/suites/World/worldPackageAssetIntegrity.cjs
```

Try importing individual PNGs into Visuals → Images, switching filters,
renaming one, and saving/reopening the World. The binary asset must remain
available after Test-preview transfer. Assigned status is based on usages,
not on a manually maintained category flag.
