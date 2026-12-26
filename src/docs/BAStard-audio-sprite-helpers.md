# BAStard audio and sprite helpers

Extract this update over the project root after BAStard-helper-registry.zip.
The default registry now includes audio and sprite command phrases. They appear
in completion and compile in both editor and game. They execute through services
provided by the live entity event bridge, without a call prefix.

## Commands

| Phrase | Arguments | Behavior |
| --- | --- | --- |
| play music | music ID | Select and loop game music |
| pause music | none | Retain the selected track and position |
| resume music | none | Continue the selected track, or start map music if no override exists |
| stop music | none | Pause and reset position to the beginning; retain the selection |
| play sound | sound ID; optional at volume 0..1 | Play a one-shot sound; default volume 1 |
| set sprite | entity reference, sprite ID | Replace that entity's entire sprite list |
| add sprite | entity reference, sprite ID | Attach a sprite while retaining other layers |
| remove sprite | entity reference, sprite ID | Detach only the named sprite |

All commands return boolean request acceptance. Use explicit call ... into NAME
when a script needs that result; bare statements ignore it. Acceptance does not
mean completed playback. Missing assets or unavailable sprite targets return
false and produce a diagnostic. Argument types/ranges remain runtime errors.
Commands are prohibited in movePlan and battlePlan, including via Common.

Touch/Enter example:

```text
play music "boss_theme"
play sound "door_open" at volume 0.5
add sprite @guard_2 "floor_shadow"
```

Actor example:

```text
set actorReference to actor
if actorReference exists then
    add sprite actorReference "floor_shadow"
end
```

The player binding is now recognized by helper queries on the active map. This
also allows sprite commands targeting `actor` when the actor is the player.

## Audio lifecycle

Sound IDs resolve only against Sounds → Sound Effects; music IDs resolve only
against Sounds → Music. Helpers take IDs, not paths. Replaying the currently
selected music ID with an unchanged source preserves its position.

Pause/resume never switches a music override back to the map default. Stop resets
position but remembers which track was selected. With no map music and no override,
resume succeeds without playing anything. Resume of default map music does not
create an override, so later edits to that map's music assignment still apply.

A music override and explicit transport state survive Apply on the same map.
Switching maps clears the override and applies the destination map's music. If the
selected playing ID and source remain identical, the same audio object continues
without restarting. Reset restores default map music and a fresh playback position.

The preview uses one shared game music player for map music and helper music.
Editor music and Sounds previews remain separate. Leaving Test suspends game
music and stops active one-shot sounds; returning to Test continues game music
only if it was not explicitly paused/stopped by a script. Map changes and Reset
also cancel one-shot sounds. Inactive game audio rejects sound requests. Selecting
music while inactive remembers it and waits for game audio activation.

Async loading/playback failures include the initiating owner, event, helper,
source range, and audio request ID in preview output. Canceled sound requests do
not report late failures. Playback retry follows existing browser user-gesture
handling. Successful game effects are not replayed to retry audio.

## Sprite lifecycle

Assignments are runtime changes to the active entity, not edits to definitions or
placement data. Adding an already attached sprite or removing a known but absent
sprite succeeds without changing the list. Sprite IDs resolve against the current
world's imported definitions, supporting billboard/directional and surface layers.
The existing renderer applies their own animation and projection settings.

The event bridge retains instance appearance overrides across Apply, including
an intentionally empty list. Reset restores authored assignments. Overrides for
deleted placements are discarded; missing sprite assets are omitted when
reapplying an override. Changes to definition defaults do not replace a retained
runtime override until Reset. Player sprite changes also survive Apply and reset
to the initial player assignment. This is preview runtime state; save-game
serialization is not added in this release.

Sprite changes schedule a viewport render after the invocation completes.

## Host integration

BAStardAudioAdapter owns game transport and one-shot sound lifecycle, sharing
MapMusicPlayer with normal preview map music. The event bridge supplies audio
and sprite capabilities and captures invocation metadata. Engine mutation uses
validated active references and asset IDs. Existing registry context, type,
capability, and native-result checks remain in force.

The game loads BAStardAudioAdapter after MapMusicPlayer. Standalone test/workbench
runtimes can compile these commands, but need helperContext audio/sprites adapters
to execute them. No new third-party runtime dependency is introduced.

## Validation

The targeted language, registry, storage, highlighting, audio-adapter, and browser
suites pass. Browser checks cover live script media commands, retained music
position, editor/Test ownership, layered sprite changes, player targeting,
Apply/Reset, and existing map-music preview behavior.

The older eventTests.cjs fixture suite has 11 pre-existing failures, reproduced
against the unmodified baseline. Its obsolete checkbox/log and DOM stubs remain
outside this update; its dependency list now includes the audio adapter. The live
browser checks pass for the integration paths changed here.
