# Assets and Definitions implementation and verification

Implemented October 29, 2026 against the current working tree. See the
[implementation plan](../TardQuest-Assets-and-Definitions-UI-Implementation-Plan.md).

## Implementation by phase

| Phase | Result and principal source areas |
| --- | --- |
| 0: baseline | Current tree contained SpriteSheetRepository, SpriteCompositionEditor, SpriteRendererPreview, EditorInformationArchitecture and EditorWorldFiles. Baseline definition creation, image imports and renderer Node checks passed; baseline Firefox Sprite acceptance passed, including local-file and missing-preview diagnostics. Existing empty startup World and `examples/sprite-sheets-and-lods.tqworld` supply deterministic fixtures, with directional variants and shared sheet reuse. |
| 1: state and actions | `EditorAssetWorkspace.js` owns collection queries, folder expansion, browser scroll and resource return contexts. Newly created/linked records are revealed with filter feedback. Picker targets name their Sprite/variant, cancel on unrelated edits, and offer Cancel with focus restoration. Shared controls have collection-specific names. Hidden duplicate category controls leave keyboard navigation. Empty image slots retain their grid geometry. |
| 2: library and local creation | Sprite Sheets has one folder/thumbnail management browser, an independent active row, retained batch checks and hidden-selection counts. Source inspection, reload, replacement and protected deletion remain in its inspector. The composer gallery assigns references; only a new form with an empty library offers an import entry point. New Sprites remain local until Create; Cancel changes no World data. Invalid edits never replace the last committed Sprite. Explicit Apply/Discard/Stay navigation handles local copies. |
| 3: layout and preview | Sprites use thumbnail/name/metadata rows. The composer places identity and assignments first. At laptop widths Edit/Preview controls select the workspace; the primary page scroll replaces competing full-height inspector/preview scrolls. Viewer/environment settings are a secondary disclosure. The production renderer remains responsible for projection, LOD, animation, visibility and fog. |
| 4: links and updates | Sprite slots link to sheets; sheet usage links return to Sprites; Sprite usage links reach definitions and resolvable script references. Appearance assignments expose Edit Sprite. Return navigation restores collection context and page scroll. Reloads retain IDs, report added/updated/failed counts and never offer automatic Sprite creation. Sprites count under Assets. World Problems supports Sprite versus script/gameplay filters. |
| 5: Definitions | Entities & Parties and Abilities & Effects are independent categories, alongside Inventory and Vocabulary. Descriptions explain definitions/instances and noncombat effects. Name precedes ID, while quality names remain identities. Long script forms use remembered disclosures with live problem counts. Party configuration/capacity controls share the form layout. |
| 6: authoring aids | Distance-variant frame grids show source pixels, row/column labels, directional columns, default animation range and an inspectable frame highlight. Controls provide zoom, frame row and facing column. Animation creation/rename is inline, updates default/transition references, and provides preview actions. Assignment dimensions remain on the Sprite. |

## Working-copy contract

- New Sprite: local form → valid candidate → **Create Sprite**. The candidate can
  preview before insertion. Cancel inserts nothing.
- Existing Sprite: valid field changes apply immediately, preserving the current
  preview iframe and field focus. Invalid changes remain local. Discard returns
  to the current committed definition; there is no version history.
- Save, Test, dirty signatures and packaging use committed World data. Local
  edits are explicitly labeled as excluded. Navigation offers Apply (when valid),
  Discard or Stay. Source replacement that invalidates an actual committed
  reference remains a World problem and receives normal package validation.
- Batch creation has two explicit operations. Each reviews names/generated IDs
  and source dimensions. Distance variants review author-controlled order.
  Every candidate is validated before insertion starts. No import or filename
  heuristic creates a Sprite automatically.

## Verification

Commands below are run from the repository root unless stated otherwise. Browser
runs require permission to launch their process and bind the local test server.
Playwright and installed Chromium/Firefox were available; core browser checks
were executed rather than skipped.

### Node regression

All **78 `.cjs` files whose names do not contain `browser`**, from `src/tests/suites`,
passed with `node --test --test-concurrency=2`. The Menu suite in that set launches
a browser, so the successful full run used execution outside the sandbox.
The log is `/tmp/assets-node-final.log`.

Focused tests additionally cover exclusion of local copies from serialized data,
invalid existing changes preserving committed data, explicit Create/Discard, shared
sheet identity, schema/grid validation, package round-trips and source-bundle
currency. `spritePreviewBoot.cjs` checks the new workspace module in `src.zip`.

```bash
node --test src/tests/suites/Editor/definitionCreation.cjs \
  src/tests/suites/Editor/imageImports.cjs \
  src/tests/suites/Editor/spritePreviewBoot.cjs \
  src/tests/suites/SceneRenderer/spriteSheets.cjs \
  src/tests/suites/BAStard/worldFileTests.cjs
```

### Browser coverage

`assetsDefinitionsBrowser.cjs` exercises one owning library browser, disabled
zero-selection actions, hidden batch selections, independent queries, visible
new entities, separate batch creation modes and reorder review, cancelable local
creation, valid-only World data, stale-target cancellation, resource Back, frame
grids, keyboard Enter creation/Cancel focus, and all three target viewport sizes.

`spriteSheetsBrowser.cjs` preserves production-renderer acceptance: actual painted
projection, eight views, animation/clock stability, low sensitivity, zero sight,
fog, map occlusion, source reuse, package reexport, editor Test, standalone,
local-file rendering, error reporting and teardown. Expectations were updated
for valid-only serialization and explicit creation.

Core authoring and renderer checks passed in **Chromium and Firefox**. Image
imports/portrait replacement and exact World problem navigation also passed.

```bash
BASTARD_BROWSER=firefox node --test --test-concurrency=1 \
  src/tests/suites/Editor/assetsDefinitionsBrowser.cjs \
  src/tests/suites/Editor/spriteSheetsBrowser.cjs

BASTARD_BROWSER=chromium \
BASTARD_BROWSER_EXECUTABLE=/home/nandren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome \
node --test --test-concurrency=1 \
  src/tests/suites/Editor/assetsDefinitionsBrowser.cjs \
  src/tests/suites/Editor/spriteSheetsBrowser.cjs \
  src/tests/suites/Editor/imageImportsBrowser.cjs \
  src/tests/suites/Editor/worldProblemNavigationBrowser.cjs
```

Cross-feature browser checks passed for information architecture, inline definition
creation, vocabulary identity, World/Maps navigation, party property completion,
authored Moves and PP, authored Status Effects and off-map progression, package
round-trips, Test and standalone. Tests now navigate the appropriate category,
select ID by label instead of positional index, and reveal script disclosures
before typing. Some established suites explicitly launch Firefox regardless of
the `BASTARD_BROWSER` environment variable.

### Layout observations

- **1440 × 1000:** meaningful Sprite rows, composition and actual preview can sit
  alongside one another; sheet inspection contains no second management tree.
- **1024 × 768:** name, local-state explanation and first assignment are visible
  in Edit mode; Preview has its own deliberate switch. Editing is no longer
  pushed below the full preview and all viewer settings.
- **390 × 844:** navigation wraps, collection rows retain usable height, and the
  document fits the viewport in Chromium and Firefox. Firefox required explicitly
  allowing the body flex item to shrink. Full phone-first editing is outside scope.

Screenshots were inspected during implementation and captured under
`/tmp/assets-definitions-{firefox,chromium}-{1440,1024,390}.png`.

## Remaining verification limitation

`scriptItemsBrowser.cjs` reaches its runtime commerce sequence but fails at
`menu.getActiveMenu().getOptions(...)` because there is no active menu at that
point. Its older fixture first needed a player definition and current category/
script-disclosure navigation to reach that step. No gameplay/commerce modules
were changed. The failure remains visible; it is not counted as passing or
silently skipped. Related Node item/menu checks and the separate party/move/status
Test and standalone checks pass.

No cross-session draft persistence, Sprite version history, virtual folder manager
or runtime rendering formula change was introduced. Large-library virtualization
and deeper thumbnail-memory profiling remain optional future work; this change
uses lazy thumbnails and a capped grid-preview backing store. Screen-reader
conformance has not been certified.
