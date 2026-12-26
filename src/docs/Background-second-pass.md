# TardQuest: Background rendering and authoring, second pass

This update builds on the compact Maps sidebar and background gallery changes.

## Background types

Graphics → Backgrounds now supports four authored types:

- **Image**: the original panoramic image projection (default for existing
  background definitions), or a **Fixed** single-screen projection that remains
  stationary as the camera rotates. Existing vertically stacked animation
  frames continue to work with both projections.
- **Solid Color**: a single six-digit RGB color.
- **Linear Gradient**: a clockwise gradient direction in degrees, with 0°
  running from top to bottom, plus two to sixteen color stops.
- **Radial Gradient**: center X/Y percentages, a radius relative to the larger
  viewport dimension, and two to sixteen color stops.

Choose a new procedural type from the selector beside **+ Create Background**.
Edit the selected definition's Type, colors, positions, angle, and projection
in the Appearance fieldset. Imported image definitions can be converted to
procedural definitions with confirmation; conversion discards the image asset
from that definition. To preserve an imported image, create a separate
procedural background instead of converting it.

The background selector in Maps → Properties, its thumbnail, and the Choose
Background gallery all include procedural definitions. The editor-generated
thumbnails use the same Canvas gradient geometry as the renderer.

## Pixel-size quantization

Each background has a **Quantize** checkbox, enabled by default. When enabled,
background output uses screen-aligned square sampling blocks that follow the
map's **Render Pixel Size**. A map with Render Pixel Size 1 keeps continuous
background sampling. At 8, the background has 8×8 pixel color blocks. Disable
Quantize on a particular background to keep it smooth at other map pixel sizes.

Unlike floor and wall lighting, backgrounds have no fixed world position, so
screen-space sampling is intentional. The background still rotates with the
camera in Panorama mode and stays stationary in Fixed mode.

Procedural background pixels are generated only when the viewport or the
background definition changes, not on every frame. Existing animated image
backgrounds continue to update using their frame delay.

## Data and compatibility

Existing image backgrounds are normalized to `type: "image"` and
`projection: "panorama"`. Procedural definitions use `type: "solid"`,
`"linear"`, or `"radial"` and need no image source. The World serializer and
preview package retain the new fields without an additional asset file.

The normal rendering pipeline, including fog and other environment effects,
is unchanged after the background is drawn.

## Testing

Focused tests cover image projection, camera-relative panoramas, pixel-size
quantization, color-stop drawing, procedural rebuilds, world serialization,
invalid definitions, and preview bundling without embedded image assets.
The existing non-browser Editor, SceneRenderer, and World suites were also run.
Browser visual acceptance should include Firefox, animated panoramas, the
fixed-image mode, and the procedural picker at narrow editor widths.
