# Stage 9C — Image Editor UI and new-image save follow-up

This release builds on Stage 9C Alpha Painting and Gestures without altering
World files, layer metadata, or the rendering format.

## Options and layers

- New Images default to **Untitled Image** with a first layer called
  **New layer**. Existing layer names are preserved.
- Dimensions and the Hardness/Force settings stack vertically. The
  transformation controls occupy space between Grid and Zoom, and the
  Image Editor help text always reserves at least two lines of height.
- Both the color-swap button and the opacity-menu toggle have square corners.
- The opacity popover dismisses when clicking outside it; its listener is
  removed when the Image Editor closes.
- Locked layers have disabled opacity sliders. Double-click a layer name to
  edit it inline, press Enter to accept, Escape to cancel, or click outside
  to accept. Selecting a layer does not replace its row before double-click
  can be processed.

## Saving new Images

- Save Image is re-enabled when a modal session opens and after a successful
  session closes, allowing consecutive new Images.
- After creating an Image, the Images workspace switches to **All Images**,
  clears the search query, selects the new Image, and scrolls the new list
  entry into view so it is not hidden by the previous filter or search.
- Existing image editing and the World save format are unchanged.

## Tests

```bash
node --test tests/suites/Editor/pixelImageEditorStage9.cjs \
    tests/suites/Editor/pixelImageEditorStage9CFollowup.cjs
```

The standalone browser fixture remains at
`tests/fixtures/pixel-image-editor-stage9a-ui.html`.
