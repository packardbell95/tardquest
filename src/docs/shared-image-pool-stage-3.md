# Shared Image Pool — Stage 3: Image Inspector and Sprite Sheet Extraction

Stage 3 extends the unified Image library without changing the active Sprite
Definition format or the rendering engine. This is an intentional intermediate
step: extracted images are World assets immediately, but Sprites will reference
them directly only after the Sprite Definition/renderer migration in Stage 4.
No backwards-compatibility layer is planned or required for that migration.

## Images workspace

Navigate to **Visuals → Images**. The image list shows a thumbnail, title,
and summary of assignments. It still defaults to **Unassigned**; **Assigned**
and **All Images** expose images used elsewhere, and the search field finds
images by ID, name, or source path. Selecting an image opens a two-column
inspector with editable ID, name, and a detailed list of usages at left.
The sticky preview appears at right and includes:

- **Fit** — show the entire source image inside the preview window.
- **100%** — one source pixel per display pixel, with scrolling as needed.
- **− / +** — halve or double the magnification (12.5–1600%).

Nearest-neighbor rendering is retained at every preview size. Read-only
source and dimensions are displayed in the preview footer, rather than
non-editable input fields. For narrow editor widths the preview stacks above
the inspector instead of taking too much horizontal space.

## Extract a Sprite Sheet into individual Image assets

There are two entry points in the Images sidebar:

1. **Extract Sprite Sheet…** reads a new local image. It does *not* add the
   original sheet to the World.
2. **Extract World Sheet…** reads an existing Sprite Sheet asset. It
   initially suggests the frame dimensions from the Sprite's assigned LOD
   and selects rows used by existing animations. This lets authors extract
   only frames that are in use, without first locating the original file.

In either mode, configure frame width/height, optional symmetric margins,
and horizontal/vertical cell spacing. The extraction grid previews every
cell using nearest-neighbor rendering; click cells to select/deselect them,
or use **Select All** / **Select None**. Import writes exactly the selected
cells as independent PNG Image assets with stable Image IDs. The complete
source cell (including its transparent padding) is preserved so frame
alignment is not inadvertently changed.

Sheet uploads remain ephemeral; only the extracted PNGs are registered in
the World asset store. The importer limits a batch to 512 visible frames to
avoid excessive allocation. Invalid geometry is rejected before import, and
partially created images are removed if an import batch fails.

**Important:** When extracting an *existing World Sprite Sheet*, the original
sheet still belongs to any Sprite Definitions referencing it. It is not
removed automatically in Stage 3 because the renderer still needs it.
The upcoming Stage 4 migration will change those Sprite references to Image
IDs and remove the sheet dependencies entirely. An extracted image is
currently shown as unassigned until a consumer actually references its ID.

## Verification

- `node --test tests/suites/Editor/spriteSheetExtraction.cjs`
- `node --test tests/suites/Editor/imagePoolWorkspace.cjs`
- `node --test tests/suites/World/worldPackageAssetIntegrity.cjs`
- Isolated Chromium smoke test: two-color Sprite Sheet -> two distinct PNG
  assets, correct source pixels and dimensions, no stored sheet, zoom,
  thumbnails, and assignment filtering.

Suggested Firefox checks: import a 2×2 sheet, deselect one cell, import
three images, then save and reopen the World. Inspect one image at Fit,
100%, and 400%. If an existing World Sprite Sheet is present, use **Extract
World Sheet…**, check the suggested frame dimensions, and verify that the
resulting images appear in the pool.
