# Scripted sequences — Phase E

Sequences coordinate existing movement, player facing and viewport overlays. They
belong to a single BAStard invocation in the current map visit. Their timers and
input locks end when that invocation completes, fails or is cancelled. There is
no new World schema, pathfinder, logical-clock tick or saved cutscene state.

## Authoring a sequence

Map Entity Definitions and placements expose **Scripted sequence** (`sequence`)
alongside their existing event scripts. Start it from Map Load with the existing
event queue, because Map Load itself is synchronous:

```text
if visit variable started is false then
    set visit variable started to true
    trigger "sequence" on entity
end
```

The sequence event can suspend while movement and tracking run concurrently:

```text
lock sequence input
track player facing toward @courier every 80 milliseconds within 10 seconds into tracking
start moving @courier toward @player every 80 milliseconds within 10 seconds into walking
wait for task walking into approachOutcome
cancel sequence task tracking
if approachOutcome is "arrived" then
    play viewport overlay cue "signal" "impact" into cueOutcome
end
track player facing toward @courier every 80 milliseconds within 10 seconds into tracking
start moving @courier toward waypoint "courier-exit" every 80 milliseconds within 10 seconds into escaping
wait for task escaping into escapeOutcome
cancel sequence task tracking
remove @courier
```

This example explicitly removes the courier even when its exit is blocked. An
author can instead branch on `escapeOutcome` and choose a different fallback.
The input lock releases automatically when the invocation ends. To release it
earlier, use `release sequence input`. Starting a task without subsequently
suspending does not detach it: completion of the script cancels outstanding tasks.

Touch, Enter and other asynchronous event contexts can use the same commands.
Pure planning callbacks, status mechanics and synchronous callbacks cannot start
sequences, acquire locks or suspend, including through Common functions. Compiler
and runtime checks retain source locations. Registry metadata supplies helper
completion and waypoint ID suggestions in definition and placement editors.

## Commands and results

Arguments below are BAStard expressions, without parentheses or commas between
arguments. Cadence is required and is clamped to 16–60,000 milliseconds after conversion.
Movement and tracking accept an optional `within` timeout clamped to
16–120,000 milliseconds, defaulting to 10 seconds. Every duration requires an
explicit unit; out-of-range values warn instead of aborting. See
[duration units](BAStard-duration-units.md).

| Phrase and arguments | Result |
| --- | --- |
| `start moving actor toward waypoint waypointId every cadence <unit> within timeout <unit>` | Opaque task handle, or `false` if the actor is unavailable/already controlled. |
| `start moving actor toward location location every cadence <unit> within timeout <unit>` | Task handle; location is a coordinate string such as `"6,4"`. |
| `start moving actor toward target every cadence <unit> within timeout <unit>` | Task handle; approaches an adjacent reachable cell and samples the live target each step. |
| `start moving actor toward cell x y every cadence <unit> [within timeout <unit>]` | Task handle; integer coordinates use the same navigation and ownership rules as location strings. |
| `track player facing toward target every cadence <unit> within timeout <unit>` | Tracking task handle, or `false` if player facing is already owned. |
| `face player toward target` | Turns at most one cardinal step; returns success or `false` when unavailable/paused. |
| `wait for task handle` | Suspends for this invocation's task outcome. |
| `sequence task outcome handle` | `"running"`, a terminal outcome, or `false` for an unavailable handle. |
| `cancel sequence task handle` | Cancels only this invocation's running task; returns whether it was cancelled. |
| `wait for event eventName within timeout <unit>` | Waits for a future event on the invocation's entity; returns `"event"`, `"failed"` on timeout, or `"cancelled"`. |
| `lock sequence input` / `release sequence input` | Acquires/releases this invocation's user-input lock. |
| `set sequence movement allowance actor steps` | Temporarily overrides autonomous movement for this invocation; returns success. Zero freezes the actor without pausing scripted movement. |
| `remove actor after sequence` | Registers removal at invocation completion, failure or cancellation; returns success. The player is rejected. Early explicit removal is safe. |
| `cancel sequence` | Cancels this invocation and its resources; subsequent statements do not run. |

Task outcomes are `"arrived"`, `"blocked"`, `"target unavailable"`,
`"cancelled"` and `"failed"`. A missing waypoint, invalid coordinate or unavailable
route to a destination resolves `"blocked"`; a removed actor/target resolves
`"target unavailable"`. Invalid/foreign task handles cannot control another
invocation and waiting on one returns `"failed"`. Handles cannot alias a task in
a newly loaded service. For a route stop, resolve the existing spatial query:

```text
set destination to route waypoint "patrol" 0
start moving @courier toward location destination every 80 milliseconds within 10 seconds into walking
wait for task walking into outcome
```

Movement reuses `GameMap.moveScriptedEntity` and the shared one-step executor,
with ordinary knowledge-aware routing, occupancy, turning, per-step reactions,
and physical commit validation. Temporarily controlled actors receive no
competing autonomous movement. A task restores its previous goal when it releases
ownership, unless another script has explicitly replaced that goal. Waypoint
destinations stop on their exact cell; entity destinations stop adjacent.

## Simulation, facing and locks

Phase E uses **real-time presentation mode**. Each task attempts at most one
opportunity per cadence, with no catch-up burst after a delayed frame. A 16 ms
service timer runs at most 32 task operations per pass in stable round-robin
order. Ordinary turn-based NPCs do not gain turns from it. No sequence step,
camera turn or video frame advances the shared gameplay clock. Explicit gameplay
turns remain the responsibility of existing gameplay action APIs.

Facing uses the actual player entity's cardinal orientation and refreshes sight
and scene rendering without invoking keyboard handlers. Tracking reads the
target's current position at each cadence. Cancel its task to pause tracking for
an overlay, then start another task to resume it.

`GameControl.acquireInputLock(owner, {movement, actions})` returns an idempotent
release function. Sequence and overlay locks use independent tokens; legacy
`enableControls()` cannot release them. Movement/actions are user-input
categories, separate from scripted movement/facing and World simulation. Normal
combat, dialogue and menu gates remain effective. Input locks alone do not stop
the real-time NPC scheduler.

Use `set sequence movement allowance @guard 0` to suspend a particular patrol
while the visitor's scripted movement continues. Each invocation owns a separate
temporary layer; the most recently registered live layer takes precedence.
Cleanup removes only that layer, revealing another invocation's layer or the
actor's unchanged manual/authored allowance. Manual set/reset commands continue
to update the underlying override, including while a temporary layer is active.
These temporary layers are not saved. Ordinary `set entity movement allowance`
is persistent and does not automatically reset when a sequence is cancelled.

Immediately after spawning a temporary visitor, register
`remove visitor after sequence`. A blocked path or ordinary completion
can remove it earlier; cleanup is idempotent and also removes it on exceptional
cancellation. Allowance restoration, owned media/entity cleanup and final input
unlock run in one synchronous teardown stage; one failing release cannot skip
the others. Keep any explicit early `release sequence input` until after work
that must remain locked, or simply let invocation completion release it.

Open menus, dialogue/text prompts, hidden tabs, animation pauses and
`map.simulationPaused` pause presentation movement/facing. Battle cancels a
sequence. Deadlines use elapsed wall time and continue during pauses, so tasks
and their invocation still time out. Test stop cancels rather than pauses the
invocation. Each queued task and movement commit rechecks its owner and activity:
one task's callback cannot leave a later task executing against an expired visit
or a newly started battle. A modal pause during Before Move prevents the commit
and keeps the task pending until activity resumes.

## Media, cancellation and saves

Use the existing `play viewport overlay` and `play viewport overlay cue`
commands; their outcomes remain `"cue"`, `"completed"`, `"failed"`, `"replaced"`
or `"cancelled"`. Missing cues and decode failures return a fallback outcome and
diagnostic. Sequence-owned playback has a 30-second watchdog so a stalled video
cannot hang the scene. Cancellation stops owned playback, transient sprites,
effects and shakes, while preserving a newer interaction's resources and locks.
Persistent sprite commands retain their existing authored-state semantics.

An invocation has at most 64 tasks and 64 owned media/effect cleanup requests,
and a two-minute watchdog; at most 32 sequences may coexist. Budget and timeout
diagnostics identify the originating script. Cancelling the invocation, removing
its owner, ending a map visit, rebinding a map, restoring/loading a World,
restarting, leaving Test or encountering a script error releases its resources.
Callbacks check their original runtime, visit and task ownership before mutation.

Teardown continues through every owned resource even if a media/effect cleanup
or cancellation hook throws. `SEQUENCE_CLEANUP` identifies those failures;
another owner's locks and invocation are still cleaned up. Input-token
acquisition also rolls back if its UI refresh throws. Ordinary `Modal` dialogs
pause both sequence presentation and the real-time NPC scheduler, independently
of player-input-only locks.

Normal saves and direct gameplay-state capture reject an active sequence with
**“Finish the active scripted sequence before saving.”** Saves work again after
cleanup. Async tasks, handles and temporary locks are not serialized.

Inventory-access persistence and the authored Dog encounter are documented in
[Phase F](BAStard-dog-encounter-and-inventory-access.md).
Sequence cleanup changes no inventory contents or persistent access capability.

## Acceptance laboratory and verification

Open [scripted-sequences.tqworld](../examples/scripted-sequences.tqworld) in editor
Test, or load `game.html?world=examples/scripted-sequences.tqworld`. The courier
approaches, the camera tracks it, an actual video delivers its impact cue, and
the courier leaves through a named waypoint. A separate real-time marker moves
throughout. All behavior lives in editable definition scripts.

From `src`:

```sh
node tests/fixtures/createScriptedSequenceWorld.cjs
node tests/suites/BAStard/scriptedSequenceTests.cjs
node tests/suites/Editor/scriptedSequenceBrowser.cjs
```

The Node suite covers movement/facing, moving and missing targets, blocked paths,
goal restoration, independent owners, purity, clock independence, bounds,
timeouts, failures, media fallbacks and cancellation within scheduler callbacks.
The Firefox suite covers definition/placement authoring, keyboard/mouse blocking,
independent real-time movement, live facing, real media cues, save rejection and
capture after completion, stopping/resetting Test, and standalone execution.

Verification on November 1, 2026, including the [final audit](movement-final-implementation-audit.md): all 32 focused sequence cases, all 84
non-browser Node suite files, and all 16 Firefox cases pass with no failures or
skips. Firefox 157.0 covers the four sequence laboratory cases and 12 existing
movement-allowance, script-movement, waypoint, map-memory and spawned-lifecycle
cases. The Node regression command, from `src`, is:

```sh
rg --files tests/suites -g '*.cjs' -g '!*Browser*' -g '!*browser*' -g '!directMenus.cjs' -0 | xargs -0 node --test --test-reporter=tap --test-concurrency=2
```

`directMenus.cjs` uses Playwright despite its filename and is excluded from this
Node-only command. Browser checks require localhost and browser-process access.

Scope bindings, canonical removal and overlay result syntax are documented in the [version 33 migration table](BAStard-natural-syntax.md#scope-declarations-and-the-version-33-migration). Cleanup remains owned by the invocation and is idempotent even if the original actor is removed and its script ID is reused.
