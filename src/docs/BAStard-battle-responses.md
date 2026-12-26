# Battle response events

Party-member definitions and assignment overrides now expose three optional
response handlers, alongside Common functions and Battle plan:

| Editor field | Stored event | When it runs |
| --- | --- | --- |
| Action resolved | `actionResolved` | After an Attack, learned Move, persuasion, run attempt, or item use has committed its effects |
| Member death | `memberDeath` | Once for each newly dead member discovered after that action |
| Battle end | `battleEnd` | After the outcome is known, before encounter cleanup purges members or distributes rewards |

These events are dispatched to every authored participant, in player-roster
order followed by enemy-roster order. The listener may itself be dead. Missing
handlers do nothing. Definition defaults and per-assignment overrides follow the
existing script inheritance rules.

Battle plan and the responses share that member's persistent variables. Each
member still has separate state. Common functions are available in every handler.
Response handlers can log, play audio or overlays, show dialogue and choices,
request text, and use timed waits. Their return value is ignored.

## Ordering and suspension

The engine commits resources and effects, freezes the immediate outcome, and
records new deaths before dispatching responses. It runs Action resolved for all
participants, then Member death once per newly defeated member. It then awaits
Move/item After Use or the standard action's presentation callback. The central
action loop alone advances the queue or awaits Battle end before cleanup.

A lethal final action still completes required presentation before Battle end.
If a response explicitly ends or cancels the encounter, remaining presentation
and queued actions are skipped. Already committed HP, PP, and item consumption
remain committed. Item After Use remains success-only; a committed Move attempt
can report a false return or error in After Use.

The battle holds gameplay input and will not advance to another action while
responses are pending. Rendering, music, and script interaction controls continue.
Handlers run sequentially: dialogue from one member finishes before the next
member's response starts. A script failure is reported without stopping battle
mechanics.

Leaving Test, Reset, or changing maps retires suspended responses and invalidates
their delayed presentation/cleanup callbacks. Player dismissal of dialogue or
input follows the normal interaction rules and continues the response.

## Event facts

Use ordinary `event property` access:

| Property | Value |
| --- | --- |
| `name` | `"actionResolved"`, `"memberDeath"`, or `"battleEnd"` |
| `actionType` | `"attack"`, `"learned move"`, `"persuade"`, `"run"`, or `"use item"` |
| `actor` | The acting member reference |
| `target` | The targeted member reference, or `false` |
| `deceased` | The newly dead member for Member death; otherwise `false` |
| `successful` | Whether the engine accepted/succeeded at the attempted action |
| `damage` | Applied attack damage, or `false` when unavailable |
| `itemId` | The used item ID, or `false` |
| `moveId`, `initialTarget` | Move ID and originally selected member, or `false` |
| `committed` | Whether the action committed resources/effects |
| `powerPointsSpent` | PP charged for a learned Move, otherwise `0` |
| `requestedAmount`, `calculatedDamage` | Move/resolver amounts, otherwise `0` |
| `actualHpLost`, `actualHpGained` | Clamped HP changes recorded at settlement, otherwise `0` |
| `hitChance` | Snapshotted hit chance as a percentage, including 0, or false |
| `accuracyChecked` | True when a committed action resolved accuracy |
| `attackConnected` | True when the attack made contact |
| `hitResult` | "hit", "miss", "blocked", "prevented", or false |
| `criticalHit` | The basic attack's Luck-based critical flag |
| `targetWasDefeated` | Whether this action defeated its target |
| `executionError`, `cancelled` | Move failure/cancellation facts; otherwise `false` |
| `outcome` | On Battle end: `"player won"`, `"enemy won"`, `"player ran"`, `"enemy ran"`, or `"scripted"` |
| `entity` | The listener's map entity reference |
| `targetEntity` | The target's map entity reference, or `false` |

On Battle end, unavailable references read as `false`, numeric amounts as `0`,
and flags as `false`. The member
returned by `battle actor` is the **listener**, which can differ from `event actor`.

For example, put this in Member death:

```text
set fallenMember to event deceased
print "{{ member name fallenMember }} has fallen."
```

## Read-only roster helpers

The existing member inspection and roster-selection helpers are available in
responses. `"allies"` and `"opponents"` are relative to the listening member.
Responses use the encounter's original roster, including dead or persuaded
members. Facts are snapshotted when each listener's handler begins and remain
stable during its suspension. Planning continues to use the current active
party rosters. Persuasion does not generate a death event.

`battle member count` includes dead members. The type count and HP-selection
helpers select living members. Attack/item/Move action constructors remain restricted
to Battle plan; responses do not return another engine action. Responses cannot
change battle HP/PP, run Move effect helpers, or mutate the map. Future reactions
must settle through engine boundaries before the final action outcome is frozen.

## Boss reaction example

Put `start battle` in the parent entity's Touch script to trigger the encounter;
a party does not start a fight by itself.

Give a boss two allies whose party-member definition ID is `minion`. Place this
in the boss's Action resolved handler:

```text
if not minionLineShown then
    if battle member count "allies" is 3 then
        if battle member count of type "allies" "minion" is 0 then
            set bossMember to battle actor
            if member alive bossMember then
                set minionLineShown to true
                dialog "You killed both of my minions?"
            end
        end
    end
end
```

The original roster count verifies the expected three-member encounter, while
the type count checks for remaining living minions. The persistent flag prevents
repeated dialogue; it also survives later encounters with the same boss instance.
If that is not desired, reset the flag explicitly in Battle end.

## Engine integration

`BattleSystem.onBattleResponse(name, detail, battle)` may return a promise. The
editor preview routes it to `BAStardEventBridge.dispatchBattleResponse()`.
`performAttack`, `performMove`, `performUseItem`, `performPersuade`, `performRun`, and `endEncounter` return
promises, like item use. Await them when calling these engine methods directly.
The central battle loop awaits effects, responses, and presentation before advancing.

`responseRoster` captures the original participants at encounter start.
`responsePending` reports pending response dispatches. `invalidateResponses()`
retires delayed callbacks when the preview replaces the encounter context.
Battle animation skipping and unavailable media bypass media waits while keeping
logical results and mandatory response/dialogue work.

## Verification

```sh
node --test tests/suites/BAStard/battleResponseTests.cjs
```

The actual editor browser suite also checks response editors, dialogue suspension,
and leaving Test while an action response is pending.

See [Battle accuracy and outcome presentation](Battle-accuracy-and-outcome-presentation.md) for the World rules, Move accuracy and demonstration package.
