# World-authored presentation

BAStard scripts can drive reusable viewport presentation without referring to
legacy item IDs or game-page elements.

## Persistent viewport sprites

Enable **Viewport presentation** on a sprite definition and configure its
anchor, offsets, display dimensions, layer, and pixel rendering. Scripts can
then show or hide that World asset:

```text
show viewport sprite "held_torch"
hide viewport sprite "held_torch"
```

Only sprites with valid viewport-presentation settings can be shown. Showing
the same ID replaces its previous element. Persistent sprites survive authored
map changes and gameplay save/restore. They clear on Reset, player defeat, or
when scripting is deactivated. Applying a World that removes the sprite,
changes its source, or disables viewport presentation removes the stale
element.

Short impact art can use the same layout without becoming saved state:

```text
flash viewport sprite "impact" 400 milliseconds
```

The duration is bounded to 60 seconds. Retriggering replaces the image and its
timer. Flashed sprites clear on map changes, Reset, player defeat, or scripting
deactivation and are deliberately excluded from gameplay saves.

The stored layout requires one of `bottomLeft`, `bottomRight`, `topLeft`,
`topRight`, or `center`; finite offsets; positive finite dimensions; an integer
layer from -1000 through 1000; and a boolean pixelated setting. Invalid layout
data rejects the World atomically.

## In-canvas environment dynamics

Scripts can attach identified light and fog layers to any active entity:

```text
apply entity light @player "torch.outer" 128 128 128 0.3 5 3 0.2 1 10
apply entity fog entity "poison" 0 142 3 0.5 2 1 0.7 0.05 true
remove entity environment dynamics @player "torch.outer"
```

The light arguments after the ID are RGB, intensity, radius, softness, pulse
amount, pulse speed, and visibility distance. Fog uses RGB, density, radius,
softness, pulse amount, pulse speed, and whether it is capped to the ceiling.
Values and identifiers are bounded and validated before application. Reusing an
ID atomically replaces that layer, and a successful change refreshes field of
view, the minimap, and the canvas scene through the normal appearance hook.

Environment dynamics are entity state. They are included in complete gameplay
saves and in authored/runtime entity bridge state, then validated again before
restore. Older saves without the field restore an empty list. Applying a new
World or Reset clears the player's old dynamics before new state is established;
loading a save subsequently restores its recorded layers. These visuals are
drawn by the canvas renderer and do not depend on scene CSS.

## Direct cell environment mutation

Scripts can also directly change the persistent runtime environment of one map
cell:

```text
set cell lighting 10 8 0.15 0.15 0.25
set cell fog 10 8 0.6 0.3 0.35 0.4
set cell particle density at 10 8 to 0.4
set cell particles color 10 8 0.3 0.65 0.9
set cell particles vertical speed 10 8 1.2
```

The first two arguments are integer `x y` map coordinates. Lighting takes red,
green, and blue channels from `0..1`. Fog takes density followed by red, green,
and blue; all four values are from `0..1`. Atmospheric particles use separate
commands for density, color, opacity, raster size, signed vertical speed,
map-relative horizontal velocity, and sway. `clear cell particles x y` sets
density to zero without discarding the cell's other particle styling.
In the editor, Horizontal Direction uses compass angles: `0°` is north,
`90°` east, `180°` south, and `270°` west. World data and BAStard commands
continue to use map-relative horizontal `x`/`y` velocity components.
Authored size is the approximate near-camera raster footprint (`1..16`) and
shrinks with perspective depth. Authored opacity is multiplied by normal world
visibility—including static and dynamic light—and then by fog transmittance;
it is not the final on-screen alpha.

These commands apply immediately when execution reaches them. Consecutive
non-suspending commands normally finish before the browser renders again, so
they do not need environment batching or transaction syntax. A deliberate
suspension can expose the intermediate state:

```text
set cell particle density at 10 8 to 1
set cell particles color 10 8 0.6 0.8 1
set cell particles vertical speed 10 8 3
wait 5000 milliseconds
clear cell particles 10 8
```

The particles remain active and can render during the wait. `apply entity light` and
`apply entity fog` create dynamic effects associated with an entity. By
contrast, `set cell lighting`, `set cell fog`, and particle property commands
directly mutate the runtime state of one map coordinate. See
[BAStard cell environment commands](BAStard-cell-environment.md) for the
focused command reference and persistence details.

## Cancellable sound performances

Long-running item presentation can bind a World sound to an optional transient
viewport sprite while temporarily suppressing map music:

```text
call play sound performance "trombone" with viewport sprite "playedTrombone" \
    into outcome
```

The command suspends the current handler until playback completes, fails, or is
cancelled. Volume defaults to one and music suppression defaults to true; both
have optional labeled arguments. `sound performance is active "trombone"`
supports Can Use gating without an item-specific global flag.

The audio adapter records whether music was actually playing and restores that
state on normal completion, playback failure, map change, Reset, scripting
deactivation, or runtime cancellation. A later explicit music command takes
precedence and is never overwritten by delayed cleanup. Performance sprites
are transient: they are removed on every exit path and deliberately excluded
from save presentation state, preventing a mid-performance save from restoring
an orphaned image.

## Renderer effects

```text
transition scene effect "drunkenness" 1 1000 milliseconds
transition scene effect "drunkenness" 0 4000 milliseconds
```

The intensity is from zero through one and the duration is nonnegative
milliseconds. The effect ID must be supported by the active renderer. The
command starts a transition and returns immediately; use a timed `wait` when a
script needs to sequence transitions. Effects started by scripts are reset on
map changes, Reset, player defeat, or scripting deactivation.

For a nonblocking rise/hold/fall timeline, use:

```text
pulse scene effect "drunkenness" 1 4800 milliseconds 20000 milliseconds 4000 milliseconds
```

The arguments are effect ID, peak intensity, rise duration, hold duration, and
fall duration. Each duration is bounded to ten minutes. A new transition or
pulse for the same effect cancels its pending fall. Lifecycle cleanup cancels
the timer and resets the effect immediately, so item completion and battle
advancement do not need to wait for a long visual effect.

## Viewport shake

```text
shake viewport 300 milliseconds 8
```

Duration is bounded to 60 seconds and intensity to 40 pixels. A new shake
cancels the previous one. Map changes, Reset, player defeat, and scripting
deactivation also cancel it.

## Cue fallback

An item can suspend only until a required gameplay cue:

```text
call play viewport overlay cue "lodeGun" "groundImpact" into outcome
if outcome is not "cue" then
    # Apply the same gameplay operation as a media-failure fallback.
end
```

The command returns `cue` when that named cue fires. An unknown overlay, an
unknown cue, or playback failure returns `failed`; interruption returns its
normal cancellation outcome. Cue dispatch retains the requesting actor, target,
entity, map, and script owner through the existing overlay request context.
Gameplay must be committed exactly once regardless of whether the cue or the
fallback path performs it.

## Current boundary

These helpers provide the generic phase-6 presentation foundation. Starter
Lean now plays a World-owned sound and starts a cancellable drunkenness pulse
only when `member is player character event target` is true. Starter torch
plays a World-owned sound, applies three identified in-canvas light layers to
the player, and shows a saved persistent viewport sprite after its authored
reveal succeeds.

Starter Trom-BONE now uses a World-owned sound and transient viewport sprite.
Its After Use handler suspends for playback, rejects concurrent performances,
and relies on the generic adapter for interruption-safe music restoration.

Starter C4, Lode Gun, and Ballzooka package their original WebM overlays and
cue data. Their scripts validate the intended operation before playback and
commit terrain damage, pit creation, or projectile spawning only at the named
cue. Missing/failed media resumes through the same gameplay continuation;
runtime cancellation never resumes it. Overlay cue scripts add bounded camera
shake without item-specific JavaScript.

Starter pits now select World-owned player/non-player fall sounds and camera
shake. Boulding Ball collisions and rebounds use World-owned strike audio;
player collisions also flash transient World-owned impact art and shake the
viewport. Ring of Stinky applies two identified in-canvas fog layers on Equip
and removes them only after the wearer's final copy is removed. These effects
use ordinary entity and equipment scripts rather than item- or ring-specific
JavaScript and CSS.

Representative authored content currently lives only in a development test
fixture. The canonical `worlds/tardquest.tqworld` package is intentionally
deferred until the World schema is stable. The special-equipment audit retains
the actual sight and persuasion modifiers, ports Ring of Stinky's real fog
presentation, and removes the unsupported claim that Ring of Amplified Audio
grants another persuasion attempt.
