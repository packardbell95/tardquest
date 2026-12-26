# Shared Image Pool — Stage 2

## Scope

Backgrounds, Surface Textures, and Portraits now reference the same World
`imageDefinitions` collection introduced in Stage 1. Each consumer stores an
`imageId`, while the source URL, source-file information, and native dimensions
live on the Image record. Procedural solid-color and gradient backgrounds do
not require an Image.

This is a development-time schema change, **not a backwards-compatible format**.
Old consumer definitions that embed `src` are rejected by package validation.
All bundled example Worlds have been converted to the new representation.
Sprite Sheets are not migrated in Stage 2; individual Sprite frames and sheet
import/export are upcoming stages.

## Using the editor

1. Open **Visuals → Images** to import images. Newly imported Images start
   unassigned, regardless of their dimensions or intended use.
2. In **Surface Textures** or **Backgrounds**, create an asset from a pooled
   Image. The default picker shows **Unassigned** Images. Use **Assigned** or
   **All Images**, plus search, to reuse an image already referenced elsewhere.
3. In **Portraits**, create a blank Portrait and select its shared source Image.
   The same picker supports assigning and reassigning an existing Image.
4. An Image can be used by any number of Textures, Backgrounds, and Portraits
   without copying the binary asset. Assigned Images disappear from the default
   Unassigned filter, but remain available through other filters or search.
5. Renaming an Image ID updates consumer references. Deleting an Image while
   it is referenced is blocked. Clearing an assignment makes the Image eligible
   to appear in Unassigned again.

The picker has a dedicated **Use Selected Image** button so a single-image
search result can be assigned without changing the dropdown selection.

## Portrait sizing

Portrait source images are no longer required to be 220 × 168 pixels. The
portrait display remains 220 × 168, and can scale/crop its source according to
its authored **Fit** choice (`cover` or `contain`). Vertically stacked animated
portrait frames must divide evenly into the source image's height. Frame count
and timing remain Portrait-specific properties.

## World and runtime representation

Consumer definitions do not store source image bytes or URLs:

```json
{
    "imageDefinitions": {
        "mole-face": {
            "id": "mole-face",
            "name": "Mole Face",
            "src": "assets/images/mole-face.png",
            "width": 64,
            "height": 64
        }
    },
    "portraitDefinitions": {
        "mole-portrait": {
            "id": "mole-portrait",
            "name": "Mole Portrait",
            "imageId": "mole-face",
            "fit": "contain",
            "frameCount": 1
        }
    }
}
```

When the renderer/editor requests a consumer definition, `World` resolves its
`imageId` to source/dimension information in memory. Save/preview packages
serialize each pooled Image once into `assets/images/` and keep the consumer
references. Background animations still honor their projection, quantization,
frame count, and frame timing.

## Verification

Run:

```sh
node --test tests/suites/World/sharedImageConsumers.cjs \
    tests/suites/World/sharedImagePool.cjs \
    tests/suites/World/worldPackageAssetIntegrity.cjs \
    tests/suites/World/backgroundTypes.cjs
```

In the editor, import one Image and use it as a Texture, Background, and
Portrait. Confirm it disappears from Unassigned while appearing under Assigned
and All Images. Save/reopen the World, and test a Map using the Background and
Texture plus a party member using the Portrait. Also verify a non-220×168
portrait with both fit modes. Existing Battle Presentation previews and Sprite
Sheets are unaffected by this stage.

A migrated `mole-quest` World is provided separately as an optional manual
fixture. Worlds saved under the old schema must be converted rather than
loaded through a compatibility shim.
