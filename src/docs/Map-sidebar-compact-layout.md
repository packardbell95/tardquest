# Maps sidebar: compact editing controls

This incremental update builds on the previous disabled-Entities-tooltip update.
It does not change world data or serialization.

## Layout

- The map header now displays only the current region at left and the map
  switcher at right. The full map context remains available in the status bar.
- The Edit/Manage/Properties/Scripts tabs are unchanged.
- The redundant Editing fieldset and Keyboard Shortcuts disclosure are removed
  from the rendered Edit sidebar. Existing shortcut hints remain in the custom
  Layer, Tool, Shape, and Radius tooltips.
- Layer, Tool, Brush, Region, Terrain, Lighting, Fog, Particles, and Entities
  use reusable compact sections with vertical headings and shared spacing.
- Sections without controls relevant to the current layer/tool are hidden.
  The complex entity placement inspector is not redesigned in this update.
- Pane-relative container queries hide button text and retain icons for Layer
  and Tool controls when the sidebar is narrow. They also allow the rotation
  buttons to wrap at extremely small pane widths.

## Terrain controls

- Texture selection appears before Surface, Flip, and Rotation.
- Surface still selects exactly one editing target (Floor, Wall, Ceiling).
  This preserves the brush model; the buttons show the active target.
- Horizontal and Vertical remain independent flip toggles. Random is the
  existing randomize-flips setting.
- Rotation is a mutually exclusive selection: 90 degrees counterclockwise,
  90 degrees clockwise, 180 degrees, or Random. An unpressed selection means
  North/0 degrees. Clicking the active button returns to North/0 degrees.
- For wall textures, rotation maps to 270, 90, 180, and 0 degrees. For floor
  and ceiling textures, it maps to west, east, south, and north respectively.
- The old rotation select and random-rotation checkbox remain hidden in the
  DOM for internal state compatibility. No legacy controls appear visually.

## Verification

- `node --test tests/suites/Editor/*.cjs` can include browser-dependent suites;
  the non-browser editor tests may be run separately.
- 157 non-browser editor tests passed. New tests cover rotation toggle state,
  wall/floor/ceiling mappings, randomization independence, section visibility,
  and the simplified header.
- A Chromium DOM smoke test, constructed from the editor HTML without external
  page navigation, confirmed the nine sections are assembled correctly.
- Static render checks at 480, 340, and 240px sidebar widths confirmed the
  responsive layout and icon-only states. This does not substitute for a full
  interactive editor browser test, which was blocked by the test environment.

The `assets/editor/icons/waypoint.png` reference introduced previously is
unchanged. That icon is expected to be present in the user's own project.
