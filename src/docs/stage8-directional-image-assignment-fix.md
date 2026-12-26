# Stage 8 follow-up: directional Sprite image assignment

This patch applies on top of `TardQuest-Shared-Image-Pool-Stage8.zip`.
It does not change World ZIP format, Sprite frame schema, rendering, or the
shared Image library.

## What was wrong

Stage 8 introduced directional thumbnail drop targets inside animation
fieldsets. On dropping an Image onto a direction, the event also bubbled into
the fieldset's older append-frame handler, resulting in an unintended new frame.
The older `SpriteFrameEditing.replace()` helper also replaced all eight
directional image references rather than just one.

Clicking a library Image always appended an animation frame. This was
particularly confusing when a directional frame and direction were selected.

## Updated interactions

- Select a directional thumbnail in the desired animation frame and distance
  variant; the compass and right-side preview follow that selection.
- Change the frame Image through the direction's dropdown to edit exactly that
  direction of exactly that frame and distance variant.
- Click an Image in the library to **assign it to the selected directional
  thumbnail**. It no longer creates a frame for directional Sprites.
- Drag an Image onto a directional thumbnail to assign just that direction.
  The drop does not bubble to the animation's append-frame target.
- Use the explicit **Add frame** button when a new animation frame is wanted.
- For non-directional Sprites, the earlier library click and drag-to-frame
  operations are unchanged.

A caption in the Image library now identifies the exact active destination:
distance variant, animation name, frame number, and direction. The active
frame's directional panel gets a subtle highlight.

`SpriteFrameEditing.replace()` now requires a valid `directionIndex` for a
directional Sprite. Missing/invalid indices fail instead of overwriting every
view. Non-directional Sprite replacement remains compatible.

## Testing

Run targeted Node regression tests:

```sh
node --test tests/suites/Editor/spriteDirectionalAssignmentStage8.cjs \
    tests/suites/Editor/spriteFrameAuthoringStage5.cjs
```

The source also contains a self-contained interactive browser regression page:

`tests/fixtures/sprite-directional-assignment-stage8.html`

Open it in a browser and check for `PASS: click, drop and picker are isolated`.
It tests the real editor event handlers and confirms that clicking and dropping
Images do not alter any other direction, frame, or LOD.

After updating, test a directional Sprite with at least two animation frames
and two distance variants. Change West in the second near frame, then South in
a far frame. The animation frame counts and unrelated directional thumbnails
should remain unchanged.
