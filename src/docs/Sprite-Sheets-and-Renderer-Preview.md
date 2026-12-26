# Sprite Sheets and Sprites

Import images under **Assets → Visuals → Sprite Sheets**. Folder scans retain their paths,
show failures individually, and leave successful imports available for reuse.
Reimporting the same source path updates its sheet ID. Identical filenames in
different folders receive different IDs. Replace File and Reload preserve the ID.

The Sprite Sheets collection owns one searchable folder/thumbnail browser. Its
active inspected row is independent of checked sheets. Checks survive filtering,
with a visible hidden-selection count. Use **Create Distance Variant Sprite…**
to review one Sprite's name and near-to-far order, or **Create One
Sprite Per Sheet…** to review separate Sprites. Import/reload never creates a
Sprite implicitly; reload reports added/updated/failed sources and retains IDs.

Edit renderable definitions under **Assets → Visuals → Sprites**. **New Sprite**
opens a local form and focuses Name. Choose a reusable sheet, configure a valid
candidate, then **Create Sprite**. Cancel commits nothing. New/invalid working
copies never enter World serialization, dirty state, Test, or package validation.
Valid edits to existing Sprites apply immediately. Invalid edits retain the last
committed definition and expose **Discard uncommitted changes**; navigation offers
Apply (when valid), Discard, or Stay. There is no version history or persistent
draft storage. An externally replaced sheet can still invalidate an actual World
reference; that is reported under **World Problems**, separate from local edits.

The compact sheet gallery owns no source-management controls. Choose a named slot
or Add distance variant before clicking an assignment. Cancel restores focus;
unrelated edits cancel the pending target. Drag references onto a specific slot
to replace it or onto Add distance variant to append. Move Up/Down provides a
keyboard alternative. Open sheet and Used by links preserve collection context.

Use Billboard or Surface as the type. Eight directional views are an independent
billboard option. Directions occupy eight columns; animation frames occupy rows.
Identity shows both Name and stable ID, followed by Rendering and Distance variants.
Each variant's **Show frame grid** button reveals its frame dimensions, inspection
controls and labeled zoom together. Errors remain visible while collapsed.
Disclosure, zoom and selected rows follow variants when reordered; ordinary edits
keep the renderer iframe alive. The default animation's rows are highlighted.
**Add Animation** immediately creates a valid generated ID and selects it for
renaming. Renaming keeps the card's position and updates animation references.
All variants need matching row counts and must
fit every shared animation. World width/height determine physical size in cells.
A single assignment covers all visible distances; the final assignment extends
to all farther visible cells. Cutoffs depend on the real viewer settings.

At laptop widths, **Edit / Preview** switches between the composer and real
renderer. Environment, sight traits, and camera settings are secondary viewer
controls; they do not change World data. Collection queries, folder disclosures,
and scroll positions are scoped independently of the reused Definitions DOM.

## Suggested frame layouts

The creation review offers **Directional — 8 views**, thumbnails, editable frame
dimensions and a shared animation-row count. Initial distance order uses per-frame
resolution; Move Up/Down overrides it without subsequent automatic reordering.
Selection clears after successful creation and survives cancellation or errors.

Detection first honors an existing Sprite's valid common row count and animation
ranges, then an explicit row-count choice. Otherwise it suggests square frames
when they divide the image exactly. For directional sheets of 320×640, 160×320
and 80×160, the suggestions are 40×40, 20×20 and 10×10: eight view columns and
16 available rows each. Dimensions alone do not identify animation boundaries or
timing. The default animation uses one row unless **Use all available rows for the
default animation** is selected; duration and looping are editable.

Use **Adjust frame layout** to override a sheet's dimensions or **Reset to suggested
layout** to clear only that sheet's overrides. Explicit dimensions survive direction
toggles and reordering. Incompatible grids show errors and prevent creation. When
square frames cannot be inferred, the review explains its conservative fallback.

Picker, select and drag/drop assignment share the detector. Existing rectangular
layouts take precedence: an eight-row 40×80 layout on a 320×640 source implies
20×40 frames on a 160×320 replacement. Other variants and named animations remain
as authored. **Auto-detect frame layout**, inside a variant's frame settings,
re-runs the suggestion for that variant and confirms changed dimensions before
applying them. All inference notes and overrides are local editor state; Sprite
Sheets remain reusable raw images with no layout metadata.

## Scene preview

For directional billboards, **Relative facing** has adjacent left/right rotation
buttons. They cycle through the dropdown's eight views with wraparound and work
with Enter/Space. Rotation only changes the preview: the selected animation,
playback and current animation time continue, and World data stays unchanged.
The arrows hide when directionality is unavailable.

The preview runs the production SceneRenderer inside `sprite-preview.html`, with
its own map snapshot, images, buffers and animation clock. It never runs gameplay
scripts, turns, AI or party/status updates. Distance, facing, animation and viewer
controls are temporary editor settings.

The preview works from local HTTP(S) and direct `file://` editor launches. Each
frame has a capability token and message-source validation; HTTP(S) messages also
require an exact origin. Local frames own their Blob URLs because opaque file
origins cannot reliably share the parent's URLs. Missing pages, scripts and scene
failures appear as concise errors; full exception stacks remain in the console.
The preview host and dependencies are checked in a freshly built source archive
even without browser tooling. Build a source/web handoff from `src` with
`node scripts/build/source-archive.cjs /tmp/tardquest-source.zip`; the command
includes all current application files and excludes historical ZIPs and `node_modules`.

The neutral chamber uses generated editor textures. World environment mode uses
the selected map's geometry, textures, background, ambient light, fog and passive
environmental emitters. Select a walkable camera cell and direction. Geometry can
hide the target; Reset to clear chamber returns to unobstructed space. Surface
Sprites use the same floor, ceiling or wall rendering as gameplay.

The scene projects near objects larger than far objects. Switching image
resolution at a fixed distance preserves their world footprint. Diagnostics use
the renderer's LOD, directional, animation, visibility and fog calculations. LOD
bands retain fractional sensitivity behavior; nonpositive sensitivity normalizes
to 1, as in gameplay. A zero sight range follows actual visibility rules.
Lighting can extend visibility beyond unassisted range.

Only the active, visible preview animates. Pause and Reset control its clock.
Selecting another Sprite, switching Worlds and closing the page dispose preview
work. Ordinary field edits update the same iframe and preserve focus, the selected
animation, playback and its clock. Expensive source updates are debounced; warm
image data stays cached when changing timing or physical size. Queued image loads
cannot replace newer changes.

## World contract

`spriteSheetDefinitions[id]` owns `src`, measured `width`/`height`, source path and
file metadata. `spriteDefinitions[id]` owns rendering settings, shared animations
and a required ordered `lods` array. Each LOD contains only `sheetId`, `frameWidth`
and `frameHeight`. Sprites have no embedded image source or root frame dimensions.
Portraits retain their own format.

Packages store one binary per sheet under `assets/sprite-sheets/`, including unused
imports. Sprite assignments contain sheet IDs. Preview bundles transfer sheet
Blobs to a preview-owned store. Reexport preserves IDs and resolves sources again.
Browser open/export and runtime loading check actual decoded image dimensions.
Node validation checks schema, grids and references; browser decoding additionally
rejects corrupt image bytes. Old embedded Sprite formats are intentionally
unsupported; shipped fixtures and Worlds use the canonical format.

## Verification

From `src`, run:

```sh
node --test tests/suites/Editor/imageImports.cjs tests/suites/BAStard/worldFileTests.cjs tests/suites/SceneRenderer/spriteSheets.cjs
```

Run `node tests/suites/Editor/spriteSheetsBrowser.cjs` for Firefox, or set
`BASTARD_BROWSER=chromium` for Chromium. Playwright and its browsers are optional
local test tooling. The browser acceptance checks folder fallback, partial
failures, composition, all eight directions, actual painted projection size,
low sensitivity, zero range, fog, map occlusion, package reexport, Test,
standalone rendering and teardown. It accesses the current preview iframe from
its parent to avoid stale Firefox frame handles.

See [verification results and remaining regression failures](Sprite-Sheets-Verification.md).

See [the corrective review verification](Sprite-Editor-Corrective-Verification.md) for launch-mode and persistence checks.

See [the authoring refinement and detection verification](Sprite-Authoring-Refinement-Verification.md) for the current UI and inferred-layout acceptance.
