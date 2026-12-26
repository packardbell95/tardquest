# Overlay playback, outcomes, and input locking

Every `play viewport overlay` statement now suspends its script invocation until
that specific playback ends. Other invocations, rendering, and overlay cue
handlers continue running. This changes the earlier immediate-return behavior.

## Syntax

```text
play viewport overlay "healing"
print "Playback has ended."
```

Capture the playback outcome with `into`:

```text
play viewport overlay "healing" into myOutcome
if myOutcome is "completed" then
    print "The animation finished."
else
    print "Playback ended: {{ myOutcome }}."
end
```

Optionally lock player gameplay input with `and wait`:

```text
play viewport overlay "healing" into myOutcome and wait
print "Playback ended: {{ myOutcome }}."
```

Or omit outcome capture:

```text
play viewport overlay "healing" and wait
```

The clause order is fixed: overlay ID, optional `into` destination, optional
`and wait`. The destination follows normal assignment rules, including isolated
function parameters and scoped variables such as `world variable lastPlayback`.

`and wait` adds a player input lock; the script always waits, even without that
suffix. Locks cover gameplay keyboard/controller actions and pointer controls,
including movement, party/inventory actions, and gameplay menu choices. Audio
setting toggle buttons and editor navigation remain available. Locks do not
modify the game's existing enable/disable-controls state or freeze rendering.

## Outcomes

| Outcome | Cause |
| --- | --- |
| `"completed"` | The media's ended event, including an audio tail |
| `"cancelled"` | Explicit Stop, or asset removal/replacement while the invocation remains valid |
| `"replaced"` | A new valid playback request replaces this request |
| `"failed"` | Unknown asset, synchronous playback error, decoding error, or rejected browser playback |

The outcome is assigned before the following statement. Resumption runs through
a Promise microtask rather than inside the video or cue callback. Each playback
owns its completion and input lock. Late callbacks or cancellation handles from
an old playback cannot unlock or stop a newer playback.

Map transitions, Reset, leaving Test, scope unload/destruction, and an invalidated
requesting owner terminate affected invocations. Their post-playback statements
and outcome assignments do not run. Pending playback locks are released. Returning
to Test does not resume those invocations. A paused video remains pending until
it ends, is stopped/replaced, or is otherwise cancelled.

A rejected request does not replace an already playing valid overlay. Ordinary
source edits on the same map preserve playback and suspended invocation state;
the old invocation resumes its compiled program, while future invocations use
newly compiled source.

## Cue handlers and shared state

Cue handlers still run while the requesting invocation is suspended. A handler
may start another overlay; this resolves the old request as `"replaced"`. Its
continuation runs after the cue handler has yielded or returned. The cue handler
itself waits for the new overlay. Stopping or replacing playback prevents further
cues from the old playback from running.

Event scopes and item/equipment member-fact scopes remain available throughout
an invocation's suspension and are released when it completes or terminates.
Function parameters, loop counters, return destinations, trace history, and the
operation budget survive suspension. Suspending does not replenish execution
limits. Ordinary owner variables remain shared between simultaneous invocations;
function parameters remain isolated per call.

Decision handlers cannot play overlays, including through Common functions.
Suspending command calls remain statements; they cannot be used in expressions.
No separate wait statement, completion/cancellation event scripts, or sound/music
waiting syntax is added by this milestone. Engine-owned effects and battle turns
retain their existing ordering.

## Repeated interactions

Touch and Enter each allow one suspended invocation per placed entity. A new
valid dispatch of that same event retires the previous invocation before starting
the new one. Its pending playback is cancelled and its remaining statements do
not execute, so two copies of a playback sequence cannot repeatedly replace
each other's next clips. Persistent owner variables remain available to the new
invocation. Completed invocations are removed from this tracking immediately.

This retirement is distinct from ordinary overlay replacement: when a different
still-valid invocation replaces playback, its outcome remains `"replaced"` and
its continuation follows the existing contract. Separate entities and event
types retain independent invocations. Cleanup from a retired invocation cannot
remove tracking or unlock playback owned by the new invocation.

## Host interface

`Runtime.run()` returns its normal execution result. A paused invocation additionally
has `suspended: true` and a `completion` Promise. That Promise resolves with the
same result when the invocation finishes or is cancelled, and rejects with a
source-located ScriptError on a resumed execution failure. Aborted invocations
set `cancelled: true`. Synchronous invocations retain their existing return shape.

`Runtime.cancelAll()` aborts suspended invocations. Unloading/destroying a bound
scope also aborts affected invocations. The live bridge keeps temporary scopes
until completion and reports asynchronous errors with the original owner/event.

The overlay service exposes `playRequest(id, context)` as a Promise of the four
outcomes, with an idempotent `.cancel()` handle for its own request.
`context.lockInput` requests input locking. The adapter's low-level `play()`
continues returning a startup boolean for engine callers; BAStard uses
`playRequest()`. `stop()` cancels playback. `inputLocked` reports the current
request's lock. Custom hosts may provide `overlays.play()` returning an outcome
Promise instead, as the live bridge does.

## Validation

199 regression checks pass, including all four outcomes, nested function/loop
suspension, isolated parameters, retained operation budgets, cancellation on
scope lifetime changes, replacement-safe locks, and Chromium checks for actual
editing/playback, keyboard/pointer blocking, outcome capture, and map cancellation.

The same suspension mechanism now supports
[timed script waits](BAStard-timed-waits.md), without player input locking.

Version 33 rejects the former viewport-overlay `ending in` clause with an `into` migration hint. Portrait playback retains its separate `ending in` grammar. The name `and wait` still means an additional input lock; its wording is unchanged.
