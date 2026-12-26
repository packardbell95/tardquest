# Shared Image Pool — Stage 7 UI follow-up

This update changes editor navigation and image discovery only. Sprite frames,
World serialization, rendering, and Sprite Sheet export are unchanged.

## Sprite Image pickers

Distance-variant frame pickers and the Sprite editor's Image library now
default to **Sprite Images**. This includes unassigned Images and Images
referenced by any Sprite. Images used only by Textures, Backgrounds, or
Portraits are hidden by that default but remain accessible through **Assigned**
or **All Images**. The currently selected Image is preserved while filtering.

The **Choose Image…** entry is a disabled placeholder, not a clear-image
command. Changing the assignment requires selecting an actual Image.

## Images navigation and counts

Visuals opens with **Images** selected on the first visit. The Images list's
**Show images** menu displays totals for Unassigned, Assigned, and All Images.
Counts are pool-wide, not reduced by the search query, and are recalculated
when the list refreshes or the Images workspace is opened again.

## Verification

The new `imagePoolPickerNavigationStage7.cjs` tests exercise already-assigned
Sprite frames, placeholder behavior, Image filtering, counts, and the default
Visuals subsection. The existing Sprite export, authoring, imports, and World
package suites were also run.

Directional Sprite layout helpers remain future work; this update does not
alter directional frame assignments.
