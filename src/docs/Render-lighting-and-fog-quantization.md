# Render Pixel Size: lighting and fog quantization

TardQuest uses the map's existing **Render Pixel Size** setting for both
rasterization and the visual resolution of lighting and fog. There is no
separate setting or world-file field.

## Behavior

- **1:** Preserve the existing smooth sampling for floor, ceiling, wall, and
  fog shading. This is the reference appearance.
- **2 through 20:** Sample floor and ceiling illumination at the center of a
  world-anchored **N × N grid per map cell**, where N is Render Pixel Size.
  Texture UV coordinates, projected geometry, and surface-sprite coordinates
  remain continuous and are **not** snapped to the lighting grid.
- **Walls:** Quantize the dynamic light position along the *tangent* to the
  wall face, into N horizontal regions per wall cell. The wall's normal is
  never moved. At sizes above 1, wall ambient lighting is interpolated along
  its visible neighboring cell, retaining the existing wall-blocking stencil.
  Wall textures and decals keep their original UV coordinates.
- **Surface fog:** Choose the fog profile sample at the projected distance of
  the same world-space grid-center used for floor/ceiling lighting. On walls,
  use the quantized position along the wall face.
- **Dynamic volumetric fog:** Quantize field lookups along a ray, but leave
  the ray's physical integration steps, densities, transmittance, cap handling,
  and occlusion logic unchanged. The result is a stepped fog *appearance*, not
  a quantized fog simulation.
- **Ceiling-capped fog against the background:** Use square screen-space
  blocks matching Render Pixel Size vertically and horizontally. Backgrounds
  have no world-space surface to anchor such blocks to.

The map's existing `renderPixelSize` save/load behavior and the game/preview
calls to `SceneRenderer.setStripSquare()` activate the feature automatically.
No migration or new editor control is necessary.

## Limitations and visual considerations

- World-space cells are projected with perspective, so their lighting blocks
  won't necessarily align perfectly to the screen's pixel strips. That's
  intentional: lighting stays attached to the dungeon as the player moves.
- Fog integration is still continuous. Large volumes of static fog will not
  suddenly turn into hard-edged cubes; their *surface shading* and dynamic
  field evaluation are quantized. This keeps physical fog accumulation and
  capped fog functioning as before.
- Render Pixel Size 2 is very coarse (2 × 2 lighting samples per cell); larger
  values have more samples per cell but wider on-screen rendering strips.
  The subjective visual balance may need tuning after previewing different
  maps and lighting scenarios.
- Quantization is only applied to the scene's environmental lighting and fog,
  not to UI, minimap, sprites' internal shading, or authored texture pixels.

## Verification

From the project root:

```sh
node --test tests/suites/SceneRenderer/*.cjs
```

The `lightingQuantizationTests.cjs` suite checks the smooth setting, world
anchoring, texture independence, wall face sampling, fog integration, capped
background fog, and the optimized symmetric floor/ceiling rendering path.

For manual visual review, switch a map's Render Pixel Size between **1**, **4**,
**8**, and **16** on the Map settings panel, then use **Test** to enter the
preview. Compare static light gradients, a moving dynamic light, fog near a
floor or wall, and ceiling-capped fog against the panorama. No other setting
needs to be changed.
