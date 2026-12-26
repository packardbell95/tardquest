# Explicit battle starts

Authored entities no longer start fights just because they have party members.
A party also no longer registers Touch by itself. As with Enter and other
optional events, absent, empty, or comment-only effective Touch source registers
no callback. Instance fields still inherit definition defaults according to the
existing rules.

To start a fight when the player bumps an entity, put this in its definition's
Touch field or its instance's Touch override:

```text
start battle
```

Give that entity the boss and minion party assignments. Their Battle plan and
response scripts run through the existing battle system after the explicit start.
A Touch script that only prints, sets variables, or performs another interaction
will not start a fight. An explicit `return` can override an inherited Touch
behavior to do nothing.

The command also works in Enter for a walk-through encounter, provided there is
no blocking Touch behavior. It is restricted to Touch and Enter, including calls
through Common functions. This initial command always fights the current event's
entity using the player who triggered it; it does not accept another target ID.

## Sequencing and validation

The script yields briefly while the engine initializes the encounter, then
continues. It does not wait for the entire fight to end. Use Battle end responses
for post-battle behavior. Starting is deferred until the script's current runtime
segment has returned, allowing enemy Battle plan handlers to run without nested
interpreter calls.

Only the player can trigger a battle start. Both entities must have living party
members, the event's entity must still be active on the current map, and no battle
or battle-end response may already be active. An invalid start does nothing.
Retiring the invocation before its deferred start prevents the fight from starting.

When needed, the existing explicit-call result syntax captures success:

```text
call start battle into started
if not started then
    print "The battle could not start."
end
```

The result is boolean true if initialization succeeds, otherwise boolean false.
The usual bare command does not require `call` or a destination.

## Host service

The helper registry descriptor is `startBattle`, phrase `start battle`, with an
`encounters` capability. The host implements `encounters.start()`, returning a
boolean or a cancellable promise resolving to a boolean. The live preview installs
this service with the current event's participants. Invalid asynchronous result
types produce `HELPER_RESULT` diagnostics.

This update changes encounter triggering only. Battle dialogue presentation and
its current behavior are preserved for the later Menu/dialogue rework.

## Verification

```sh
node --test tests/suites/BAStard/battleStartTests.cjs
```

Browser checks cover party-bearing entities with no callbacks, peaceful Touch
scripts, explicit starts that queue authored plans, rejected starts, and cancellation
before initialization. Overlay/timer suspension regressions retain their own
completion-outcome validation.
