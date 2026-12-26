# Stage 8 follow-up: current Image Library assignment

The Sprite editor now marks the currently assigned Image in the Image Library
when a direction is selected in an expanded directional frame.

- The **Current** label and outlined tile are derived from the exact active
  Sprite, LOD, animation, frame, and direction's `imageId`.
- Switching directions or frames updates the marked library entry without
  assigning anything or changing World data.
- Clearing the active direction (including collapsing its frame) removes the
  library highlight and disables library replacement until another direction
  is selected.
- Multiple views can reference the same Image. The same library tile is marked
  whenever one of those views is active.
- A currently assigned Image remains visible when an assignment filter would
  otherwise exclude it, provided it matches the text search. A search may
  intentionally hide the assigned Image.
- The library's scroll offset is preserved when entries are refreshed. The
  library is only reconstructed if its visible Image IDs change.
- Non-directional Image Library insertion and the World package format are
  unchanged.

## Test coverage

`tests/suites/Editor/spriteImageLibraryHighlightStage8.cjs` covers the
selection and highlight state; the interactive fixture at
`tests/fixtures/sprite-directional-assignment-stage8.html` additionally checks
that the selected thumbnail is marked and that clearing the target removes it.
