# Sprite Sheets implementation verification

The subsequent authoring/preview correction is recorded in
[Sprite Editor Corrective Verification](Sprite-Editor-Corrective-Verification.md).
Its current navigation is **Images → Sprites**.

The implementation follows the canonical `spriteSheetDefinitions` / `lods[].sheetId`
contract. No legacy embedded-image importer is provided. The historical catalogue,
development fixture and packaged laboratory World have been converted. An optional
[sprite example World](../examples/sprite-sheets-and-lods.tqworld) contains four
sheets, a directional three-LOD Sprite and two Sprites reusing the Merchant sheet.

## Passing checks

- Firefox and Chromium: folder-picker fallback; nested near/mid/far resources;
  corrupt-file isolation; reviewed suggestions; independent directional settings;
  shared animation validation; keyboard and native-drop LOD reordering.
- Both browsers: actual painted sprite projection shrinks with camera distance;
  all eight directional columns; animation playback/pause/reset; fractional sight
  sensitivity; zero sight range; map fog and occlusion; floor/ceiling/wall previews.
- Both browsers: animated map backgrounds use the preview controller's clock;
  loading a background cannot start a second renderer loop while paused.
- Both browsers: sheet replacement preserves IDs and users, releases the retired
  asset URL, disposes the old preview, and blocks referenced-sheet deletion.
- Both browsers: package create/open/reexport; one binary per sheet; standalone
  rendering and editor Test; shared decoded data with different frame layouts;
  hidden-preview teardown; viewer controls leave authored World data unchanged.
- Both browsers: invalid drafts fail before opening the save picker. Changes made
  during asynchronous export remain dirty after the exported snapshot is saved.
- World-file and save-state editor browser suites pass after the save guard changes.
- The non-browser test run passed all 76 selected test files. Subsequent targeted
  import, package, renderer and resource-accounting checks also pass, including
  literal script-reference rename, invalid drafts, shared LOD resources, viewport
  validation and prevention of a second renderer animation loop.
- All eight `.tqworld` files in the repository were opened, reexported and reopened.
  Sheet counts matched sprite-sheet binary counts, including the four-sheet example
  and the 27-sheet laboratory World.

Browser tooling is optional Playwright. Tests access the current iframe from the
parent editor instead of retaining stale Firefox frame handles. Test-browser
launch settings permit the game's media autoplay; the Sprite preview itself
creates no audio or gameplay activity.

## Remaining full-suite failures

The complete regression run recorded **974 passed / 16 failed / 990 checks**.
Six existing browser suites account for those failures. That run is not green;
the passing focused checks above do not imply otherwise.

| Suite | Failing scenario |
| --- | --- |
| `environmentPresentationBrowser.cjs` | Inventory breadcrumb is `Stat Allocation > INVENTORY` rather than `INVENTORY > ITEMS`. |
| `scriptItemsBrowser.cjs` | The test attempts to click the hidden Item definition choice. |
| `scriptMenuDialogueBrowser.cjs` | The expected Name menu button is absent. |
| `scriptMenusBrowser.cjs` | The invocation's cancellation flag is undefined where the test expects true. |
| `scriptMovementBrowser.cjs` | A later transfer scenario reads the coordinates of a null target. The canonical billboard/surface loading assertions earlier in this suite pass. |
| `scriptOverlaysBrowser.cjs` | Ten nested interaction assertions fail, including retired scope state, retriggered video completion, text input and dialogue state. |

These failures are reported separately from the Sprite acceptance workflow. No
claim is made that they were already failing before this implementation.

## Commands

From `src`, run:

```sh
node --test tests/suites/Editor/imageImports.cjs tests/suites/BAStard/worldFileTests.cjs tests/suites/SceneRenderer/spriteSheets.cjs tests/suites/Resources/runtimeResourceTests.cjs
node tests/suites/Editor/spriteSheetsBrowser.cjs
BASTARD_BROWSER=chromium node tests/suites/Editor/spriteSheetsBrowser.cjs
```

The browser test writes its preview screenshot to
`/tmp/tardquest-sprite-preview.png`. Full-run and targeted logs from this session
are in `/tmp/sprite-final-full-suite.log`, `/tmp/sprite-final-browser-guards.log`,
`/tmp/sprite-acceptance-firefox.log`, and `/tmp/sprite-acceptance-chromium.log`.
