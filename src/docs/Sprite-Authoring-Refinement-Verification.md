# Sprite authoring refinement and frame-layout detection

Implemented the October 29 authoring refinement and the frame-layout detection
addendum in the existing Assets workspace. No World-format or renderer change is
needed.

## Authoring behavior

- Navigation captures destinations before resolving drafts. Apply/Discard/Stay,
  Escape, tab/category changes, record selection, resource usage and workflow
  links are covered by browser acceptance; continuation never replays a DOM click.
- Identity exposes Name and ID; Rendering precedes variants. Frame settings use a
  header disclosure with persistent zoom, inspection row, focus and slot identity,
  including duplicate sheet references. Validation remains visible when collapsed.
- Adding animations creates valid IDs immediately. Renaming preserves order and
  default/next-animation references. Ordinary edits retain the renderer iframe.
- Sheet imports precede the library. Batch actions use a shared toolbar, reviewed
  thumbnails and initial resolution ordering. Manual order remains authoritative.
  Atomic creation reserves IDs, validates candidates and rolls back failed writes;
  only complete success clears selection. Resource navigation preserves context
  without a global Back button.
- Eight-column validation offers an explicit conversion only when the entire
  billboard Sprite supports it. Sheet assets never acquire directionality.

## Detection

`Editor.inferSpriteFrameLayout()` is a pure helper in `SpriteSheetRepository.js`.
Creation, assignment and explicit re-detection share it. It receives all images
and Sprite context as arguments and returns proposals, reasons, compatibility and
review warnings without mutating inputs.

| Directional source | Frame suggestion | Columns | Available rows |
| --- | --- | --- | --- |
| 320×640 | 40×40 | 8 | 16 |
| 160×320 | 20×20 | 8 | 16 |
| 80×160 | 10×10 | 8 | 16 |

Existing valid row counts take precedence over the square-frame suggestion.
Explicit eight-row context produces 40×80 / 20×40 / 10×20 instead. Invalid
divisibility never yields rounded or fractional dimensions. Differing row counts
require correction. Equal resolutions carry an ordering warning. A conservative
fallback is explained when no exact square layout fits.

The creation dialog displays detected dimensions, available rows, editable grid
inspection, overrides and their original suggestions. Direction toggles recalculate
only inferred fields. Authors may opt into all available rows for the default
animation and edit duration/loop. Separate Sprites infer independently and own
separate animation objects. The exact preflight candidates are committed.

Assignment preserves named animations and other variants. Explicit re-detection
uses the other valid variants as context, confirms a changed target layout and
leaves values intact on cancellation. Detection metadata remains editor-local.

## Verification on October 30, 2026

- Before integrating detection, both existing Firefox authoring suites passed.
- `node tests/suites/Editor/imageImports.cjs`: **24 passed, zero skipped**,
  including canonical inference, rectangular context, minimum animation ranges,
  incompatible layouts, overrides, independent creation and serialization parity.
- Focused Node run: image imports, definition creation, preview/source packaging,
  World-package and renderer Sprite suites all passed (**52 tests across 5 files**).
- Firefox: `assetsDefinitionsBrowser.cjs` and `spriteSheetsBrowser.cjs` passed
  (**6 checks, zero skipped**).
- Chromium: those suites plus `imageImportsBrowser.cjs` passed (**8 checks,
  zero skipped**).
- The new browser scenario creates the canonical Sprite, edits row counts and
  frame heights, rejects incompatible candidates, preserves overrides through
  direction toggles and manual ordering, exercises picker/select/native drop,
  cancels and accepts re-detection, and verifies export/open, editor reload, Test
  and standalone loading.
- Existing renderer acceptance still checks painted perspective size, LOD,
  direction, sight settings, lighting/fog, iframe continuity, Test and local-file
  preview. The source test builds a fresh archive and checks the actual preview
  host and its dependencies.
- Layout checks and screenshots cover 1440px and 390px creation review and
  1440px, 1024px and 390px authoring. Creation review has no horizontal overflow.

The complete regression run finished with **972 passed, 33 failed, zero skipped
out of 1005 checks** (including nested checks). It is not a green full suite.
Sprite authoring, frame detection, package and preview checks passed in this run.
The log is `/tmp/sprite-refinement-full-suite.log`.

Remaining failures are in ten browser suites outside the Sprite acceptance flow:

| Suite | Observed failure |
| --- | --- |
| `BAStard/codeEditorBrowserTests.cjs` | Thirteen nested checks operate on scripts inside collapsed disclosures. |
| `Editor/environmentPresentationBrowser.cjs` | Inventory breadcrumb differs from the expected Items path. |
| `Editor/learnedMoveBattleBrowser.cjs` | Move category choice is hidden when clicked. |
| `Editor/scriptBattleBrowser.cjs` | Battle Plan script is inside a collapsed disclosure. |
| `Editor/scriptEquipmentBrowser.cjs` | Common script is inside a collapsed disclosure. |
| `Editor/scriptItemsBrowser.cjs` | Item-menu probe reads `getOptions` from an undefined object. |
| `Editor/scriptMenuDialogueBrowser.cjs` | Expected Name menu button is absent. |
| `Editor/scriptMenusBrowser.cjs` | Cancellation flag is undefined where true is expected. |
| `Editor/scriptMovementBrowser.cjs` | Sight Enter script is inside a collapsed disclosure. |
| `Editor/scriptOverlaysBrowser.cjs` | Ten nested checks fail around overlay state, retired interactions and input/playback sequencing. |

Earlier verification documents record related full-suite failures. This pass did
not change those script/menu/battle features or their tests.

## Relative-facing rotation addendum

Implemented October 30, 2026 in `SpriteRendererPreview.js` with targeted CSS.
The existing Relative facing select shares a row with native left/right buttons
and a single update callback. Rotation follows the select's option order with
wraparound, and queues the existing preview configuration. Buttons hide and
disable for non-directional or surface Sprites. The group keeps its visible
Relative facing label, distinct accessible button names and keyboard focus.

The focused browser scenario verifies all eight renderer columns in both
directions, endpoint wrapping, manual-select synchronization, Enter/Space,
visible focus, paused row/time preservation and continued playback while playing.
Iframe/document/controller, map and target identities remain stable. World
serialization, dirty state and animation selection stay unchanged. Directionality
and type edits update availability immediately. Screenshots and overflow checks
cover 1440px, 1024px and 390px widths.

Addendum verification: **9 Node checks passed** (preview boot/source packaging and
renderer suites); **7 Firefox checks passed** (Assets and Sprite acceptance);
**9 Chromium checks passed** (the same plus image imports). No checks were skipped.
The full regression counts above are from the authoring refinement/detection run.

## Commands

Run from `src` with installed Playwright browsers:

```sh
node --test tests/suites/Editor/imageImports.cjs tests/suites/Editor/definitionCreation.cjs tests/suites/Editor/spritePreviewBoot.cjs tests/suites/BAStard/worldFileTests.cjs tests/suites/SceneRenderer/spriteSheets.cjs
BASTARD_BROWSER=firefox node --test --test-reporter=tap --test-concurrency=1 tests/suites/Editor/assetsDefinitionsBrowser.cjs tests/suites/Editor/spriteSheetsBrowser.cjs
BASTARD_BROWSER=chromium node --test --test-reporter=tap --test-concurrency=1 tests/suites/Editor/assetsDefinitionsBrowser.cjs tests/suites/Editor/spriteSheetsBrowser.cjs tests/suites/Editor/imageImportsBrowser.cjs
find tests/suites -type f -name '*.cjs' -print0 | xargs -0 node --test --test-reporter=tap --test-concurrency=2
```
