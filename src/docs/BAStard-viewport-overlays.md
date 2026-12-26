# Scripted viewport overlays

**Visuals → Viewport Overlays** has a panel with **Open file** and **Open folder**.
Import WebM, MP4, or Ogg video files. Folder imports include nested files and
match `.txt`/`.vtt` timing sidecars and ignore other extensions. Browser codec support determines which videos can play.
Imported files derive editable names and IDs; generated suffixes use underscores.
Reimporting the same source path replaces its bytes while preserving its ID/name.

Videos are embedded as data URLs in `viewportOverlayDefinitions`, so playback
uses world asset IDs rather than relative file paths. Sources survive world
serialization. Removing or renaming an asset requires updating scripts that use
its ID. The panel includes an audible video preview and a Delete button.

## Commands

```text
play viewport overlay "healing"
stop viewport overlay
```

Both commands can be written directly, without `call`. Registry metadata drives
parsing, highlighting, completion, capability checks, and command documentation.
They are available in ordinary events, including Touch, Enter, item Use, equipment
Equip/Remove, and World/Map lifecycle events. Decision handlers (`movePlan` and
`battlePlan`) cannot call them, including through Common functions.

## Playback policy

Only one scripted overlay plays at a time. A new request replaces it. Videos play
once above the viewport without intercepting pointer input. Embedded audio
follows the game SFX setting. `play sound` can provide additional audio. Completion hides and releases
the video. Stop cancels it immediately and is safe when none is playing.

Playback suspends the requesting invocation until it ends. Optional
`into outcome` captures the result, and optional `and wait` locks player
gameplay input. See [Overlay playback waits](BAStard-overlay-playback-waits.md)
for syntax, outcomes, cancellation, and host contracts.

Scripted overlays use a separate video element. They do not replace the existing
combat animation element or its callbacks. A scripted overlay can visually cover
an engine animation while both run; authors control when to play/stop it.

Map changes, Reset, and leaving Test cancel scripted playback. Returning to Test
does not resume a canceled overlay. Applying edits to the same map preserves
playback when the asset source is unchanged. Removing or replacing that source
cancels playback on the next Apply.

Unknown IDs warn without replacing current playback. Browser playback failures
hide the failed overlay and report the original owner, event, and source location.
Late callbacks from a replaced request cannot hide or report against the new one.

## Example

Import `heal.webm`, rename its ID to `healing`, and enter this in an item's Use:

```text
play viewport overlay "healing"
play sound "heal" at volume 0.7
print "{{ member name event target }} feels better."
```

Replace the sound ID with an imported sound. The engine still applies healing
and consumption before running Use; the overlay does not advance a battle turn.

## Stored shape

```js
{
    viewportOverlayDefinitions: {
        healing: {
            id: "healing",
            name: "Healing effect",
            src: "data:video/webm;base64,...",
            sourcePath: "heal.webm",
        },
    },
}
```

Old worlds upgrade to an empty collection. Malformed collections, mismatched
IDs, invalid media data URLs, and external/relative overlay sources are rejected
before the active world changes. Source-format validation does not prove codec
support: undecodable videos report errors in the asset preview and game preview.
World packaging and complete gameplay-save assembly remain separate work.
BAStard persistent variables can already be exported by the save foundation.

## Validation

187 regression checks pass. Coverage includes replacement/completion, cancellation,
source updates, stale playback failures, source-located warnings, planning context
restrictions, and atomic world loading. Chromium imports a real video file and a
folder with nested video/non-video entries, edits its ID/name, completes the helper
phrase, and verifies actual playback and SFX muting from lifecycle/Touch events, Stop, and
cancellation on leaving Test. The combat video element remains unchanged.

Event timing authoring and engine callbacks are documented in
[Viewport-overlay-timing.md](Viewport-overlay-timing.md).

Named cues now support optional BAStard handlers; see
[BAStard overlay cue events](BAStard-overlay-cue-events.md).
