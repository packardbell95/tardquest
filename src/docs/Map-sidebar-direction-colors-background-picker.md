# Map sidebar controls: first-pass improvements

This update builds on the compact Maps sidebar update. It intentionally leaves
new background types (fixed images, solid colors, linear/radial gradients) and
background quantization for a separate renderer/data-model update.

## Included

- Atmospheric Particles uses the dependency-free `<direction-dial>` HTML
  custom element. It is compass-oriented (0° north, 90° east), draggable,
  keyboard-accessible, and synchronized with the numeric angle field.
  Directional labels are omitted to keep the control compact.
- Lighting, Fog, and Particles color controls pair native color swatches with
  editable, copyable hexadecimal inputs. `#RGB` and `#RRGGBB` are accepted;
  values are stored as normalized `#RRGGBB` strings. Invalid input is
  identified without modifying the current brush color.
- Paint Bucket and Magic Wand region controls use consistent label/control
  alignment. Stop at Walls is hidden outside Terrain.
- Region-selection outlines and selection-count status are hidden while the
  Waypoints layer is active. Selection data is preserved and reappears on
  returning to another layer.
- Route Stop Order buttons use ▴ / ▾ / ×, with a red remove button and
  descriptive title/accessible labels. Removing a stop asks for confirmation;
  cancelling leaves the route and edit history unchanged. Deleting a waypoint
  selects its predecessor, or successor when there is no predecessor.
- Minimap Overrides uses an explicit disclosure arrow in both states.
- Map Properties displays a background image thumbnail above the select box.
  Clicking it opens an image gallery modal. A single click selects a background
  and keeps the picker open; a double-click selects it and closes the picker,
  matching the terrain texture gallery. Both use the `mapBackground` change
  event, keeping the map and preview synchronized.

## Manual browser checks

1. On Particles, drag the dial across north and enter 270 manually, then paint.
2. Enter `#abc` in the Fog color hex input, sample a cell, and verify both
   color inputs reflect the sampled color.
3. On Terrain, use Paint Bucket or Magic Wand, then switch to Fog and verify
   Stop at Walls disappears while other relevant region fields remain.
4. Select a region, switch to Waypoints, and return to Terrain. The region
   should reappear without clearing it.
5. Reorder route stops, cancel and then confirm stop removal, and delete a
   waypoint from the waypoint list.
6. Expand/collapse Minimap Overrides. In the background gallery, single-click
   a thumbnail to preview/select it without closing; double-click a thumbnail
   to select it and dismiss the gallery. Use the native dropdown to change it
   back.

## Test status

Node-based editor tests passed. Browser interaction remains unverified in this
execution environment because headless Chromium did not complete its page load.
