# BAStard timed waits

`wait` pauses the current invocation for a duration in milliseconds:

```text
print "First message."
wait 500 milliseconds
print "Second message."
```

Rendering, player input, and other invocations continue while this script is
suspended. Timed waits never acquire an input lock. Overlay `and wait` still
locks input only for that playback; a subsequent timed wait does not extend it.

Use a literal or a simple argument value, including an owner variable:

```text
set delayMs to 250 * 2
wait delayMs milliseconds
```

Durations are finite numbers from 0 through 2,147,483,647 milliseconds. Fractions
are accepted, but browser timers do not guarantee fractional-millisecond
precision. `milliseconds` is mandatory; other units, a separate overlay wait,
and timed input-lock clauses are not introduced. Calculate compound duration
expressions beforehand, as with other punctuation-free helper arguments.

Zero milliseconds still yields to a future timer turn. Waits use elapsed runtime
time, independently of game turns and pause menus. Inactive-tab throttling or a
busy event loop may delay resumption; this is not frame-accurate scheduling.

## Functions, cancellation, and limits

Place a helper in Common functions:

```text
function announce message
    wait 250 milliseconds
    print "{{ message }}"
end
```

Call it from Touch or another event:

```text
call announce "Hello!"
```

Function parameters, loop position, trace history, and the operation budget
survive suspension. Suspending does not replenish execution limits. The normal
shared-owner variable rules still apply between simultaneous invocations.

Retriggering Touch/Enter retires that entity event's old invocation and cancels
its timer. Map unload, Reset, leaving Test, owner invalidation, and scope
unload/destruction also retire affected invocations. Late timer callbacks cannot
run their remaining statements. Movement and battle planning handlers cannot
wait, directly or through Common functions. Suspending functions are called as
statements, never used in expressions.

## Editor and host integration

The existing script editors recognize `wait` and highlight/complete
`milliseconds`. Timed waits are ordinary commands available in Common, Touch,
Enter, cue handlers, item/equipment events, and world/map lifecycle handlers.

The helper registry now exposes `suspends` metadata for commands. Overlay and
timed-wait commands use it; queries cannot declare suspension. The compiler
version and cache identity change with this metadata, so compiled callers are
rebuilt. No timer dependency is required for ordinary browser or Node runtimes.

Custom hosts can supply `new BAStard.Runtime({ timers })` or override
`helperContext.timers`. The service implements `wait(durationMs)`, returning a
Promise resolving to `"completed"` and an idempotent `.cancel()` handle that
clears its scheduled work. The built-in timer clears its timeout and resolves
`"cancelled"` when cancelled. Invocation retirement prevents continuation; hosts
should cancel physical scheduled work rather than leaving it pending.

`Runtime.run()` retains the suspension/completion interface described in
[Overlay playback waits](BAStard-overlay-playback-waits.md). Dialogue and choices now use the same mechanism; see
[Dialogue and choices](BAStard-dialogue-and-choices.md).

## Validation

199 regression checks pass, including real default timers, zero-duration yielding,
nested calls/loops, duration bounds, planning restrictions, cancellable timers,
and Chromium checks for unit completion in a script editor, live timed dispatch,
and retirement of an older Touch invocation.

