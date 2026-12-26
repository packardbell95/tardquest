# Shared Image Pool — Stage 7: Retire Sprite Sheet storage

Stage 7 completes the transition to **shared Images as the sole stored raster
source for Sprites**. Imported Sprite Sheets remain supported only as input to
the **Extract Sprite Sheet** tool; exported Sprite Sheets remain downloadable
derived files, not World assets.

## Removed

- World-level `spriteSheetDefinitions` and the methods for defining, renaming,
  and deleting stored sheets.
- ZIP handling for `assets/sprite-sheets/`, including sheet-specific validation.
- The old Sprite Sheet repository, sheet creation and assignment controls, and
  the **Extract World Sheet** action, which had no purpose after Stage 4.
- Obsolete tests asserting the retired authoring controls.

`World.fromData()` and Sprite schema validation now reject a legacy
`spriteSheetDefinitions` property, even when it is empty. This is intentional:
there is **no backward-compatibility layer**.

## Preserved and verified

- Imported sheets can still be cropped into individual, named PNG Image assets.
- Image-based Sprite animations, directional frames, and LODs still render via
  temporary in-memory atlases.
- Image-pool search, assignment filtering, and editor Sprite composition.
- Sprite Sheet PNG/ZIP export and individual-frame ZIP export.
- BAStard viewport `show sprite` and `flash sprite` now resolve an authored
  Sprite's first Image frame, rather than attempting to find a stored sheet.
- Every bundled example `.tqworld` package uses the shared Image format, with
  no obsolete collection or packaged Sprite Sheet assets.
- Development examples for movement, route patrol, and BOOSTA now regenerate
  using shared Image records. Test-only extracted PNG frames are kept under
  `tests/fixtures/sprite-art/` so rebuilding those examples does not depend on
  the obsolete sheet schema.

The repository's historical source artwork under `assets/sprite-sheets/` and
`data/sprites.js` is retained as standalone art/reference data, not as a World
asset format or active editor/renderer dependency.

## Recommended Firefox checks

1. Open the Editor and inspect **Visuals → Images** and **Visuals → Sprites**.
   There should be no World Sprite Sheet repository or World sheet picker.
2. Import a sheet through **Extract Sprite Sheet**. Only the chosen cropped
   Images should enter the World pool.
3. Test a Sprite with separate Idle/Hurt Image frames and another with LOD or
   eight-direction frames.
4. Export an animation as a Sprite Sheet and as individual PNGs. The exported
   files should not alter the World or create a stored Sprite Sheet definition.
5. Save, reopen, and Test-preview a bundled World, including battle reactions
   and BAStard viewport Sprite actions.

## Tests

Run focused checks using Node's built-in test runner, for example:

```sh
node --test tests/suites/World/sharedImageRetirementStage7.cjs
```

Other useful regression groups cover Sprite authoring/export, shared Image
imports, World ZIP round trips, battle presentation, and BAStard overlays.
