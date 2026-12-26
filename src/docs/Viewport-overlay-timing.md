# Viewport Overlay timing and editor (Stage 1)

Viewport Overlays are WebM video assets with named, point-in-time frame events.
They do not import subtitle/timing sidecars and do not support MP4 or Ogg.

In Assets → Viewport Overlays, the left sidebar imports WebM files, searches
by name/ID/source, selects a video, and deletes selected videos. Identity and
Event Timings are edited in the middle column; the video preview appears on
the right.

The frame navigator uses the WebM file's actual video frame timestamps.
Previous/Next and the frame slider step between recorded frames, not arbitrary
millisecond values. The preview seeks to the selected timestamp. Pressing Add
Event creates a named event at that frame. Each event has only:

```js
{
    event: "explosion",
    startMs: 375
}
```

Event IDs use BAStard event-identifier syntax. Change an event's frame with its
previous/next buttons, or select its timestamp to seek to that frame. Remove
with the red × button. End times, snapping, and arbitrary numeric entry are no
longer part of the authoring model.

Imported WebM files must have frame timestamps that the editor can extract.
Unsupported WebM layouts are rejected rather than silently falling back to
manual timing. When reimporting a video, events whose timestamps aren't present
in the new video are dropped.

At runtime, each event is emitted when playback reaches the recorded `startMs`.
The existing playback adapter delivers named cue notifications. The next stage
will add caller-side BAStard event subscription/handling and remove the
remaining overlay-owned scripting behavior.
