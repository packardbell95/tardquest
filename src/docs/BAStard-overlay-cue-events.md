# BAStard overlay events — transition to caller-side subscriptions

The Viewport Overlay asset editor now defines **named frame events**, not cue
windows. An event is `{ event: "flashed", startMs: 320 }`. The time is one of
the imported WebM's detected frame timestamps. There is no `endMs` field.

The playback adapter dispatches each event once when the video reaches its
`startMs`, including if playback advances over that point between callbacks.
It also emits `tardquest:viewport-overlay-event` with the overlay ID, event
name, frame time, observed playback position, and lateness.

BAStard's `play viewport overlay` and `play viewport overlay cue` playback
commands remain available. Existing overlay-owned script event dispatch still
exists internally, but the asset editor no longer offers a Cue Scripts panel:
new overlay assets are just videos with frame markers.

**Stage 2:** Implement subscriptions from the BAStard script that starts the
overlay. Once caller-side handling is in place, remove the remaining
asset-owned event-script runtime and its associated scope/lifecycle code.
