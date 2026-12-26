# Stage 9C — RGBA painting and gesture refinements

This update builds on Stage 9B's UI refinement. No World asset or layer
serialization change is required. Saved Images continue to use composited PNGs
plus individually saved editable layer PNGs.

## Colors and painting

- Foreground and background colors each have **RGB and alpha (0–255)**. The
  overlap swatches show semi-transparency over a checkerboard. The α menu
  controls each color's opacity. An alpha of 0 is fully transparent.
- The Eyedropper samples the entire composed Image, including its alpha.
  Dragging previews the RGBA value; releasing commits it to the chosen swatch.
- Painting uses **source-over alpha compositing**. Semi-transparent blue over
  opaque red produces an opaque purplish result, rather than punching a hole
  or replacing red with an unblended blue.
- Fully transparent *paint* has no visible effect. Eraser exclusively reduces
  alpha. Brush and Eraser both use Size, Hardness, and Force. Eraser supports a
  square or circular footprint. A hard circular footprint remains hard-edged.
- Pencil and Line toolbar entries are retired. **Brush (B or P)** covers hard
  pixels, soft brushwork, and straight lines with Shift-click. **Ctrl+Shift**
  constrains the straight-line endpoint to 45-degree increments.
- **Shift while dragging Rectangle or Ellipse** constrains the shape to a
  square / circle; release Shift to restore independent width and height.
- The continuous, translucent Lasso path is visible **during** pointer dragging,
  rather than only after completing a selection.

## Validation

Run the focused suite:

```bash
node --test tests/suites/Editor/pixelImageEditorStage9.cjs
```

The standalone interactive smoke fixture is at
`tests/fixtures/pixel-image-editor-stage9a-ui.html` and uses the same modal
markup as the main editor.
